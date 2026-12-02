import { fetchAllPages } from "@/lib/fetch-all-pages";
import { buildInventoryListPath } from "@/lib/list-query";
import {
  filterSaleStoreLocations,
  isSaleStock,
  isExportSaleStock,
  productItemId,
} from "@/lib/inventory-items";
import type { Item, Location, SaleChannel, StockRecord } from "@/lib/types";

/** Load all stock rows at a location (paginated API). Optional `search` uses backend filter. */
export async function fetchInventoryForLocation(
  locationId: string,
  search?: string,
  options?: {
    forSale?: boolean;
    forExportSale?: boolean;
    stockGroup?: "process" | "sales" | "reject";
  }
): Promise<StockRecord[]> {
  if (!locationId) return [];
  const term = search?.trim();
  return fetchAllPages<StockRecord>((page, limit) =>
    buildInventoryListPath(
      {
        locationId,
        search: term || undefined,
        forSale: options?.forExportSale
          ? undefined
          : options?.forSale || undefined,
        forExportSale: options?.forExportSale || undefined,
        stockGroup: options?.stockGroup,
      },
      page,
      limit
    )
  );
}

/**
 * Load sellable coffee from Sales Store / Export-Ready / Rejected Store.
 * Packaged products at the showroom are included even when the sale form
 * previously pointed at a warehouse.
 */
export async function fetchSaleStoreInventory(
  locations: Location[],
  channel: SaleChannel,
  search?: string
): Promise<StockRecord[]> {
  const stores = filterSaleStoreLocations(locations);
  if (stores.length === 0) return [];

  const term = search?.trim();
  const chunks = await Promise.all(
    stores.map(async (store) => {
      if (channel === "EXPORT") {
        if (store.type !== "EXPORT_STAGING") return [] as StockRecord[];
        return fetchInventoryForLocation(store.id, term, {
          forExportSale: true,
        });
      }
      if (store.type === "EXPORT_STAGING") return [] as StockRecord[];
      if (store.type === "SHOWROOM") {
        return fetchInventoryForLocation(store.id, term, { forSale: true });
      }
      // Warehouse / rejected store: reject coffee only.
      return fetchInventoryForLocation(store.id, term, {
        stockGroup: "reject",
      });
    })
  );

  const seen = new Set<string>();
  const merged: StockRecord[] = [];
  for (const row of chunks.flat()) {
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    if (channel === "EXPORT") {
      if (!isExportSaleStock(row)) continue;
    } else if (!isSaleStock(row)) {
      continue;
    }
    merged.push(row);
  }
  return merged;
}

/** Load inventory across locations (optionally filtered by search). */
export async function fetchAllInventory(
  search?: string
): Promise<StockRecord[]> {
  const term = search?.trim();
  return fetchAllPages<StockRecord>((page, limit) =>
    buildInventoryListPath(
      { search: term || undefined },
      page,
      limit
    )
  );
}

/** Unique catalog items from stock rows (for BOM / FG pickers). */
export function uniqueItemsFromStock(stock: StockRecord[]): Item[] {
  const map = new Map<string, Item>();
  for (const row of stock) {
    const itemId = productItemId(row);
    if (!itemId || map.has(itemId)) continue;
    map.set(itemId, {
      id: itemId,
      description: row.item?.description ?? itemId,
      sku: row.item?.sku,
      unit: row.item?.unit,
      itemType: row.item?.itemType,
    });
  }
  return [...map.values()].sort((a, b) =>
    a.description.localeCompare(b.description)
  );
}

