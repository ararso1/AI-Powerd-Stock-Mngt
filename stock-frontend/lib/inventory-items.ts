import {
  packagedCoffeeMeta,
  packagedCoffeeSaleLabel,
  packsToKg,
  stockAvailablePacks,
  type PackagedCoffeeKind,
} from "@/lib/coffee-pack";
import { formatQty } from "@/lib/format";
import type { Item, Location, LocationType, StockRecord } from "@/lib/types";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Locations that feed the New Sale product picker. */
export const SALE_STORE_LOCATION_TYPES: LocationType[] = [
  "SHOWROOM",
  "EXPORT_STAGING",
  "WAREHOUSE",
];

export function saleStoreLabel(location: {
  name: string;
  type: LocationType;
}): string {
  if (location.type === "SHOWROOM") return `Sales Store · ${location.name}`;
  if (location.type === "EXPORT_STAGING") {
    return `Export-Ready Store · ${location.name}`;
  }
  if (location.type === "WAREHOUSE") {
    return `Rejected Store · ${location.name}`;
  }
  return location.name;
}

export function isSaleStoreLocation(location: {
  type: LocationType;
  name?: string | null;
  isActive?: boolean;
}): boolean {
  if (location.isActive === false) return false;
  if (location.type === "SHOWROOM" || location.type === "EXPORT_STAGING") {
    return true;
  }
  // Reject lots remain at the process warehouse ("Rejected Store").
  if (location.type === "WAREHOUSE") return true;
  return /reject/i.test(location.name ?? "");
}

export function filterSaleStoreLocations(locations: Location[]): Location[] {
  return locations
    .filter(isSaleStoreLocation)
    .sort((a, b) => {
      const rank = (type: LocationType) =>
        type === "SHOWROOM" ? 0 : type === "EXPORT_STAGING" ? 1 : 2;
      return rank(a.type) - rank(b.type) || a.name.localeCompare(b.name);
    });
}

export function defaultSaleStoreLocationId(
  locations: Location[],
  channel: "LOCAL" | "EXPORT"
): string {
  const eligible = filterSaleStoreLocations(locations);
  if (channel === "EXPORT") {
    return (
      eligible.find((l) => l.type === "EXPORT_STAGING")?.id ??
      eligible[0]?.id ??
      ""
    );
  }
  return (
    eligible.find((l) => l.type === "SHOWROOM")?.id ?? eligible[0]?.id ?? ""
  );
}

export function salePackGroupKey(
  kind: PackagedCoffeeKind,
  packSizeKg: number,
  locationId: string
) {
  return `pack:${kind}:${packSizeKg}:${locationId}`;
}

export function saleGroupKey(itemId: string) {
  return `item:${itemId}`;
}

export function isSaleGroupKey(value: string | null | undefined) {
  return Boolean(value?.startsWith("item:") || value?.startsWith("pack:"));
}

export type SaleStockOption = {
  /** Stock row id, or consolidated `pack:` / `item:` group key. */
  id: string;
  itemId: string;
  lotId: string | null;
  locationId: string;
  label: string;
  packSizeKg: number | null;
  availablePacks: number;
  availableKg: number;
  isGrouped: boolean;
  /** FIFO-ordered stock rows behind this option. */
  stockRows: StockRecord[];
};

function lotCreatedAt(row: StockRecord) {
  const raw = row.lot?.createdAt ?? "";
  const time = new Date(raw).getTime();
  return Number.isFinite(time) ? time : Number.MAX_SAFE_INTEGER;
}

function formatLooseSaleLabel(name: string, packs: number, kg: number) {
  return `${name} · ${formatQty(kg)} kg`;
}

function preferredPackItemId(rows: StockRecord[]): string {
  const catalogOrder = [
    "COF-ROAST-1KG",
    "COF-ROAST-500",
    "COF-GROUND-1KG",
    "COF-GROUND-500",
  ];
  for (const sku of catalogOrder) {
    const match = rows.find(
      (row) => row.item?.sku?.trim().toUpperCase() === sku
    );
    if (match?.itemId) return match.itemId;
  }
  return rows[0]?.itemId ?? "";
}

/**
 * Sales picker options: packaged coffee is aggregated by coffee type + pack
 * size (+ store). Newly processed packs add into the same sales item.
 * Reject / bulk coffee stays one row per lot.
 */
export function saleStockOptions(stock: StockRecord[]): SaleStockOption[] {
  const available = stock.filter((row) => stockAvailablePacks(row) > 0.0005);
  const packagedGroups = new Map<string, StockRecord[]>();
  const singles: StockRecord[] = [];

  for (const row of available) {
    const meta = packagedCoffeeMeta({
      sku: row.item?.sku,
      unit: row.item?.unit,
      form: row.lot?.form,
      processMethod: row.lot?.processMethod,
    });
    if (meta && row.itemId && row.locationId) {
      const key = salePackGroupKey(meta.kind, meta.packSizeKg, row.locationId);
      const list = packagedGroups.get(key) ?? [];
      list.push(row);
      packagedGroups.set(key, list);
    } else {
      singles.push(row);
    }
  }

  const options: SaleStockOption[] = [];

  for (const [groupKey, rows] of packagedGroups) {
    const sorted = [...rows].sort((a, b) => lotCreatedAt(a) - lotCreatedAt(b));
    const sample = sorted[0]!;
    const meta = packagedCoffeeMeta({
      sku: sample.item?.sku,
      unit: sample.item?.unit,
      form: sample.lot?.form,
      processMethod: sample.lot?.processMethod,
    })!;
    const packs = sorted.reduce((sum, row) => sum + stockAvailablePacks(row), 0);
    const kg = packsToKg(packs, meta.packSizeKg);
    const itemId = preferredPackItemId(sorted);
    options.push({
      id: groupKey,
      itemId,
      lotId: null,
      locationId: sample.locationId,
      label: packagedCoffeeSaleLabel(meta.kind, meta.packSizeKg, packs),
      packSizeKg: meta.packSizeKg,
      availablePacks: packs,
      availableKg: kg,
      isGrouped: true,
      stockRows: sorted,
    });
  }

  for (const row of singles) {
    const packs = stockAvailablePacks(row);
    const kg = coffeeLineKg({
      ...row,
      quantity: String(packs),
    });
    const name =
      packagedCoffeeMeta({
        sku: row.item?.sku,
        unit: row.item?.unit,
        form: row.lot?.form,
        processMethod: row.lot?.processMethod,
      })?.displayName ??
      row.item?.description ??
      "Item";
    options.push({
      id: row.id,
      itemId: row.itemId,
      lotId: row.lotId ?? null,
      locationId: row.locationId,
      label: formatLooseSaleLabel(name, packs, kg),
      packSizeKg: null,
      availablePacks: packs,
      availableKg: kg,
      isGrouped: false,
      stockRows: [row],
    });
  }

  return options.sort((a, b) => a.label.localeCompare(b.label));
}

/** Split a pack quantity across grouped stock rows (oldest lot first). */
export function allocateSaleQuantity(
  rows: StockRecord[],
  quantity: number
):
  | {
      lines: Array<{
        stockId: string;
        itemId: string;
        lotId: string | null;
        quantity: number;
        purchasePrice?: string;
        item?: Item;
      }>;
    }
  | { error: string } {
  if (!(quantity > 0)) {
    return { error: "Enter a quantity greater than zero" };
  }
  const sorted = [...rows].sort((a, b) => lotCreatedAt(a) - lotCreatedAt(b));
  let remaining = Math.round((quantity + Number.EPSILON) * 1000) / 1000;
  const lines: Array<{
    stockId: string;
    itemId: string;
    lotId: string | null;
    quantity: number;
    purchasePrice?: string;
    item?: Item;
  }> = [];

  for (const row of sorted) {
    if (remaining <= 0.0005) break;
    const available = stockAvailablePacks(row);
    if (available <= 0.0005) continue;
    const take = Math.min(available, remaining);
    const qty = Math.round((take + Number.EPSILON) * 1000) / 1000;
    lines.push({
      stockId: row.id,
      itemId: row.itemId,
      lotId: row.lotId ?? null,
      quantity: qty,
      purchasePrice: row.purchasePrice,
      item: row.item ? resolveItem(row.itemId, row.item) : undefined,
    });
    remaining = Math.round((remaining - qty + Number.EPSILON) * 1000) / 1000;
  }

  if (remaining > 0.0005) {
    return {
      error: `Only ${formatQty(quantity - remaining)} available for this product`,
    };
  }
  if (lines.length === 0) {
    return { error: "No stock available for this product" };
  }
  return { lines };
}

/** Product UUID from stock or line payload — never the stock row id unless it equals itemId. */
export function productItemId(source: {
  id?: string;
  itemId?: string;
  item?: Partial<Item> | null;
}): string {
  const nested = source.item?.id?.trim();
  const flat = source.itemId?.trim();
  if (nested && flat && nested !== flat && flat === source.id) {
    return nested;
  }
  return flat || nested || "";
}

export function isProductItemId(value: string | undefined | null): boolean {
  if (!value?.trim()) return false;
  return UUID_RE.test(value.trim());
}

/** Normalize item from stock/line payloads when nested `item` is partial or missing. */
export function resolveItem(itemId: string, item?: Partial<Item> | null): Item {
  const id = productItemId({ itemId, item }) || itemId;
  return {
    id,
    description: item?.description ?? id,
    sku: item?.sku,
    unit: item?.unit,
    itemType: item?.itemType,
  };
}

/** Build productId → Item map for line-item selects (stock + existing lines). */
export function buildItemOptionMap(
  stock: { id?: string; itemId: string; item?: Item | null }[],
  lines: { itemId: string; item?: Item | null }[]
): Map<string, Item> {
  const map = new Map<string, Item>();
  for (const source of [...stock, ...lines]) {
    const itemId = productItemId(source);
    if (!isProductItemId(itemId)) continue;
    map.set(itemId, resolveItem(itemId, source.item));
  }
  return map;
}

export function itemOptionsFromMap(map: Map<string, Item>) {
  return Array.from(map.entries()).map(([itemId, item]) => ({
    itemId,
    item,
    label: item.sku ? `${item.description} (${item.sku})` : item.description,
  }));
}

export function itemOptionsFromStock(stock: StockRecord[]) {
  return itemOptionsFromMap(buildItemOptionMap(stock, []));
}

export interface DocumentLineInput {
  itemId: string;
  lotId?: string | null;
  quantity: string | number;
  unitPrice?: string | number;
}

export interface DocumentLineBody {
  itemId: string;
  quantity: number;
  unitPrice: number;
  lotId?: string;
}

export function parseDocumentLines(
  lines: DocumentLineInput[]
): { lines: DocumentLineBody[] } | { error: string } {
  const parsed: DocumentLineBody[] = [];

  for (const line of lines) {
    const itemId = productItemId(line);
    if (!itemId) continue;
    if (!isProductItemId(itemId)) {
      return {
        error:
          "Each line must use a product from stock (select from the list — not SKU or stock row id).",
      };
    }
    const quantity =
      typeof line.quantity === "number"
        ? line.quantity
        : parseFloat(line.quantity);
    if (Number.isNaN(quantity) || quantity <= 0) {
      return { error: "Enter a valid quantity for each line." };
    }
    const unitPriceRaw = line.unitPrice ?? "";
    const unitPrice =
      typeof unitPriceRaw === "number"
        ? unitPriceRaw
        : parseFloat(String(unitPriceRaw));
    if (Number.isNaN(unitPrice) || unitPrice < 0) {
      return { error: "Enter a valid unit price for each line." };
    }
    parsed.push({
      itemId,
      quantity,
      unitPrice,
      ...(line.lotId ? { lotId: line.lotId } : {}),
    });
  }

  if (parsed.length === 0) {
    return { error: "Add at least one line item." };
  }

  return { lines: parsed };
}

export interface TransferLineInput {
  itemId: string;
  lotId?: string | null;
  quantity: string | number;
}

export function parseTransferLines(
  lines: TransferLineInput[]
):
  | { lines: { itemId: string; quantity: number; lotId?: string }[] }
  | { error: string } {
  const parsed: { itemId: string; quantity: number; lotId?: string }[] = [];

  for (const line of lines) {
    const itemId = productItemId(line);
    if (!itemId) continue;
    if (!isProductItemId(itemId)) {
      return {
        error:
          "Each line must use a product from stock (select from the list — not SKU or stock row id).",
      };
    }
    const quantity =
      typeof line.quantity === "number"
        ? line.quantity
        : parseFloat(line.quantity);
    if (Number.isNaN(quantity) || quantity <= 0) {
      return { error: "Enter a valid quantity for each line." };
    }
    parsed.push({
      itemId,
      quantity,
      ...(line.lotId ? { lotId: line.lotId } : {}),
    });
  }

  if (parsed.length === 0) {
    return { error: "Add at least one line item." };
  }

  return { lines: parsed };
}

/** Options for transfer lines: one entry per stock row (lot-aware). */
export function stockTransferOptions(stock: StockRecord[]) {
  return stock
    .filter((s) => parseFloat(s.quantity) > 0)
    .map((s) => ({
      id: s.id,
      itemId: s.itemId,
      lotId: s.lotId ?? null,
      label: [
        s.item?.description ?? "Item",
        s.lot?.code,
        s.item?.sku ? `SKU ${s.item.sku}` : null,
        `avail ${s.quantity}`,
      ]
        .filter(Boolean)
        .join(" · "),
    }));
}

const SALE_COFFEE_FORMS = new Set(["ROASTED", "FLOUR", "PACKAGED", "REJECT"]);
const SALE_PROCESS_METHODS = new Set([
  "Roast & Ground",
  "Roast coffee",
  "Ground coffee",
  "Reject",
]);

export function isExportStoreStock(row: {
  lot?: { processMethod?: string | null } | null;
  processMethod?: string | null;
}): boolean {
  const method = row.lot?.processMethod ?? row.processMethod ?? "";
  return method.trim() === "Export store";
}

/** Processed or finished coffee, and reject stock. Raw purchased coffee stays out of sales. */
export function isSaleStock(row: {
  lot?: { form?: string | null; processMethod?: string | null; code?: string | null } | null;
  item?: { sku?: string | null; itemType?: string | null } | null;
}): boolean {
  if (isExportStoreStock(row)) return false;
  const sku = row.item?.sku?.trim().toUpperCase() ?? "";
  const form = row.lot?.form ?? null;
  const coffee =
    isCoffeeSku(sku) || isCoffeeSku(row.lot?.code) || !!form;
  if (!coffee) return false;
  if (form && SALE_COFFEE_FORMS.has(form)) return true;
  if (row.item?.itemType === "FINISHED") return true;
  if (
    sku.startsWith("COF-ROAST") ||
    sku.startsWith("COF-GROUND") ||
    sku === "COF-REJECT"
  ) {
    return true;
  }
  const method = row.lot?.processMethod ?? "";
  return SALE_PROCESS_METHODS.has(method);
}

/** Export-channel sales: coffee already in the export store. */
export function isExportSaleStock(row: {
  lot?: { processMethod?: string | null } | null;
}): boolean {
  return isExportStoreStock(row);
}

export function isCoffeeSku(sku: string | null | undefined): boolean {
  const value = sku?.trim().toUpperCase();
  return !!value && (value.startsWith("COF-") || value.startsWith("LOT-"));
}

const PROCESSED_COFFEE_FORMS = new Set(["ROASTED", "FLOUR", "PACKAGED"]);

/** Roast, ground, packaged, and reject coffee. Purchases and warehouse intake stay on raw lots. */
export function isProcessedCoffeeProduct(source: {
  form?: string | null;
  processMethod?: string | null;
  sku?: string | null;
  itemType?: string | null;
}): boolean {
  const sku = source.sku?.trim().toUpperCase() ?? "";
  if (
    sku.startsWith("COF-ROAST") ||
    sku.startsWith("COF-GROUND") ||
    sku === "COF-REJECT"
  ) {
    return true;
  }
  if (source.itemType === "FINISHED") return true;
  if (source.form && PROCESSED_COFFEE_FORMS.has(source.form)) return true;
  const method = source.processMethod ?? "";
  return (
    method === "Roast & Ground" ||
    method === "Roast coffee" ||
    method === "Ground coffee"
  );
}

/** Warehouse lots that can start a process run. Roast & ground and other finished coffee stay out. */
export function isWarehouseProcessStock(row: {
  lot?: { form?: string | null; processMethod?: string | null } | null;
  item?: { sku?: string | null; itemType?: string | null } | null;
}): boolean {
  const form = row.lot?.form;
  if (!form || PROCESSED_COFFEE_FORMS.has(form)) return false;
  if (
    row.lot?.processMethod === "Roast & Ground" ||
    row.lot?.processMethod === "Roast coffee" ||
    row.lot?.processMethod === "Ground coffee" ||
    row.lot?.processMethod === "Packaging"
  ) {
    return false;
  }
  const sku = row.item?.sku?.trim().toUpperCase() ?? "";
  if (
    sku.startsWith("COF-ROAST") ||
    sku.startsWith("COF-GROUND") ||
    sku === "COF-REJECT"
  ) {
    return false;
  }
  if (row.item?.itemType === "FINISHED") return false;
  return true;
}

export type CoffeePosition = "available" | "sales" | "reject";

/** Kilograms on a stock line. Packaged coffee is stored as a pack count. */
export function coffeeLineKg(row: {
  quantity: string;
  item?: { sku?: string | null; unit?: string | null } | null;
  lot?: { form?: string | null; processMethod?: string | null } | null;
}): number {
  const qty = parseFloat(row.quantity);
  if (!Number.isFinite(qty) || qty <= 0) return 0;
  const sku = row.item?.sku?.trim().toUpperCase() ?? "";
  const method = row.lot?.processMethod ?? "";
  const packaged =
    row.lot?.form === "PACKAGED" ||
    row.item?.unit?.toLowerCase() === "pcs" ||
    sku.endsWith("-1KG") ||
    sku.endsWith("-500");
  if (!packaged) return qty;
  let size = 1;
  if (sku.endsWith("-500") || /^0\.5/.test(method)) size = 0.5;
  else if (sku.endsWith("-250") || /250\s*g/i.test(method)) size = 0.25;
  else {
    const match = method.match(/([\d.]+)\s*kg/i);
    if (match) {
      const parsed = parseFloat(match[1]);
      if (parsed > 0) size = parsed;
    }
  }
  return Math.round((qty * size + Number.EPSILON) * 1000) / 1000;
}

/** Each coffee kilogram is counted once: raw stock, sales store, or reject. */
export function coffeePosition(row: {
  lot?: {
    form?: string | null;
    processMethod?: string | null;
    code?: string | null;
  } | null;
  item?: { sku?: string | null; itemType?: string | null } | null;
}): CoffeePosition | null {
  const form = row.lot?.form ?? "";
  const sku = row.item?.sku?.trim().toUpperCase() ?? "";
  const method = row.lot?.processMethod ?? "";
  const coffee = isCoffeeSku(sku) || isCoffeeSku(row.lot?.code) || !!form;
  if (!coffee) return null;
  if (form === "REJECT" || sku === "COF-REJECT" || method === "Reject") {
    return "reject";
  }
  if (isWarehouseProcessStock(row)) return "available";
  if (isSaleStock(row)) return "sales";
  return null;
}
