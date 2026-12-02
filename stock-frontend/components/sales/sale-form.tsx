"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { QuickCustomerDialog } from "@/components/customers/quick-customer-dialog";
import { EntitySelectField } from "@/components/shared/entity-select-field";
import { ItemSearchSelect } from "@/components/shared/item-search-select";
import { PaymentFields } from "@/components/shared/payment-fields";
import { SearchSelect } from "@/components/shared/search-select";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import {
  FrappeDocument,
  FrappeField,
  FrappeFormGrid,
  FrappeGridCell,
  FrappeGridRow,
  FrappeGridTable,
  FrappeSection,
  FrappeButtonPrimary,
  FrappeButtonLink,
} from "@/components/frappe";
import { api } from "@/lib/api";
import { apiList } from "@/lib/list-response";
import { creditHasPayments, needsBankAccount } from "@/lib/document-utils";
import {
  bankAccountsUrl,
  bankAccountTypeForPayment,
  resolveBankAccountId,
} from "@/lib/bank-accounts";
import {
  bankAccountValidationError,
  useAutoPaymentAccount,
} from "@/hooks/use-payment-bank-account";
import { fetchSaleStoreInventory } from "@/lib/inventory-fetch";
import { packagedCoffeeMeta } from "@/lib/coffee-pack";
import {
  allocateSaleQuantity,
  defaultSaleStoreLocationId,
  filterSaleStoreLocations,
  isCoffeeSku,
  isSaleGroupKey,
  parseDocumentLines,
  productItemId,
  resolveItem,
  saleGroupKey,
  saleStoreLabel,
  saleStockOptions,
  type DocumentLineBody,
  type SaleStockOption,
} from "@/lib/inventory-items";
import {
  composePaymentMethod,
  splitPaymentMethod,
  type PaymentMode,
  type PaymentTender,
} from "@/lib/payment-fields";
import { saleRepUser } from "@/lib/sale-utils";
import { errorMessage, formatMoney, formatQty } from "@/lib/format";
import type { CustomerCreditProfile } from "@/lib/types";
import { agingRiskBadgeVariant } from "@/lib/customers";
import { Badge } from "@/components/ui/badge";
import { COMMISSION_BASIS_OPTIONS } from "@/lib/form-select-options";
import { fetchCustomers, partySelectOptions } from "@/lib/party-fetch";
import { requestNotificationsRefresh } from "@/lib/notification-events";
import type {
  BankAccount,
  CommissionBasis,
  Customer,
  ExportStoreLot,
  Item,
  Sale,
  SaleChannel,
  UserAdmin,
} from "@/lib/types";
import { useFetch } from "@/hooks/use-fetch";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useLocations } from "@/hooks/use-locations";
import { toast } from "sonner";
import { Spinner } from "@/components/ui/spinner";
import { useAuth } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";

interface LineRow {
  stockId?: string;
  itemId: string;
  lotId?: string | null;
  quantity: string;
  unitPrice: string;
  item?: Item;
  /** Set for packaged coffee. Quantity is then a pack count. */
  packSizeKg?: number | null;
  purchasePrice?: string;
  /** When set, this line is a consolidated packaged product (FIFO-allocated on submit). */
  groupKey?: string | null;
}

function packSizeKgOf(
  item?: Item | null,
  lot?: { form?: string | null; processMethod?: string | null } | null
) {
  return (
    packagedCoffeeMeta({
      sku: item?.sku,
      unit: item?.unit,
      form: lot?.form,
      processMethod: lot?.processMethod,
    })?.packSizeKg ?? null
  );
}

function shortProductName(
  item?: Item | null,
  lot?: { form?: string | null; processMethod?: string | null } | null
) {
  return (
    packagedCoffeeMeta({
      sku: item?.sku,
      unit: item?.unit,
      form: lot?.form,
      processMethod: lot?.processMethod,
    })?.displayName ??
    item?.description ??
    "Item"
  );
}

function lineMeasures(line: LineRow) {
  const qty = parseFloat(line.quantity);
  const count = Number.isFinite(qty) && qty > 0 ? qty : 0;
  const packSize = line.packSizeKg ?? null;
  if (packSize && packSize > 0) {
    return {
      packs: count,
      kg: Math.round((count * packSize + Number.EPSILON) * 1000) / 1000,
    };
  }
  return { packs: null as number | null, kg: count };
}

function lineCaption(line: LineRow) {
  const name = shortProductName(line.item, null);
  const measure = lineMeasures(line);
  if (measure.packs != null) {
    const packs = formatQty(measure.packs);
    const unit = measure.packs === 1 ? "pack" : "packs";
    return `${name} · ${packs} ${unit} · ${formatQty(measure.kg)} kg`;
  }
  return `${name} · ${formatQty(measure.kg)} kg`;
}

function linesFromSale(sale: Sale): LineRow[] {
  const rows = (sale.lines ?? []).map((l) => {
    const itemId = productItemId({ itemId: l.itemId, item: l.item });
    const packSizeKg = packSizeKgOf(l.item, l.lot);
    const item = l.item ? resolveItem(itemId, l.item) : undefined;
    const shortName = shortProductName(item, l.lot);
    return {
      itemId,
      lotId: l.lotId ?? null,
      quantity: l.quantity,
      unitPrice: l.unitPrice,
      item: item ? { ...item, description: shortName } : undefined,
      packSizeKg,
      groupKey: null,
    };
  });
  return rows.length > 0
    ? rows
    : [{ itemId: "", quantity: "1", unitPrice: "" }];
}

export function SaleForm({ sale }: { sale?: Sale }) {
  const router = useRouter();
  const { user } = useAuth();
  const isEdit = !!sale?.id;
  const notesOnly = isEdit && saleNotesOnly(sale);

  const [customerId, setCustomerId] = useState(sale?.customerId ?? "");
  const [locationId, setLocationId] = useState(sale?.locationId ?? "");
  const [channel, setChannel] = useState<SaleChannel>(
    sale?.channel ?? "LOCAL"
  );
  const [currencyCode, setCurrencyCode] = useState(
    sale?.currencyCode ?? (sale?.channel === "EXPORT" ? "USD" : "ETB")
  );
  const [fxRate, setFxRate] = useState(
    sale?.fxRate != null && sale.fxRate !== "" ? String(sale.fxRate) : ""
  );
  const [exportContractId, setExportContractId] = useState(
    sale?.exportContractId ?? ""
  );
  const [itemQuery, setItemQuery] = useState("");
  const debouncedItemQuery = useDebouncedValue(itemQuery, 300);
  const initialPayment = splitPaymentMethod(
    sale?.paymentMethod,
    sale?.bankAccount?.accountType
  );
  const [paymentTender, setPaymentTender] = useState<PaymentTender>(
    initialPayment.tender
  );
  const [paymentMode, setPaymentMode] = useState<PaymentMode>(
    initialPayment.mode
  );
  const paymentMethod = composePaymentMethod(paymentTender, paymentMode);
  const [bankAccountId, setBankAccountId] = useState(sale?.bankAccountId ?? "");
  const [creditDueDate, setCreditDueDate] = useState(
    sale?.creditDueDate?.slice(0, 10) ??
      sale?.credit?.dueDate?.slice(0, 10) ??
      sale?.customerCredit?.dueDate?.slice(0, 10) ??
      ""
  );
  const [amountPaid, setAmountPaid] = useState(() =>
    sale?.paymentMethod === "PARTIAL" && sale.paidAmount
      ? String(sale.paidAmount)
      : ""
  );
  const [creditStanding, setCreditStanding] =
    useState<CustomerCreditProfile | null>(null);
  const [creditStandingLoading, setCreditStandingLoading] = useState(false);

  useEffect(() => {
    if (
      (paymentMethod !== "CREDIT" && paymentMethod !== "PARTIAL") ||
      !customerId
    ) {
      setCreditStanding(null);
      setCreditStandingLoading(false);
      return;
    }
    let cancelled = false;
    setCreditStandingLoading(true);
    api<CustomerCreditProfile>(`/credits/customers/accounts/${customerId}`)
      .then((data) => {
        if (!cancelled) setCreditStanding(data);
      })
      .catch(() => {
        if (!cancelled) setCreditStanding(null);
      })
      .finally(() => {
        if (!cancelled) setCreditStandingLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [paymentMethod, customerId]);
  const [allowNegativeStock, setAllowNegativeStock] = useState(false);
  const [soldByUserId, setSoldByUserId] = useState(
    () =>
      sale?.soldByUserId ??
      saleRepUser(sale ?? {})?.id ??
      ""
  );
  const [commissionEnabled, setCommissionEnabled] = useState(() => {
    const pct = parseFloat(String(sale?.commissionPercent ?? ""));
    return Number.isFinite(pct) && pct > 0;
  });
  const [commissionPercent, setCommissionPercent] = useState(() => {
    if (
      sale?.commissionPercent != null &&
      sale.commissionPercent !== ""
    ) {
      return String(sale.commissionPercent);
    }
    return "10";
  });
  const [commissionBasis, setCommissionBasis] = useState<CommissionBasis>(
    () => sale?.commissionBasis ?? "PROFIT"
  );
  const [notes, setNotes] = useState(sale?.notes ?? "");
  const canOnBehalf = hasPermission(user, "sales.on_behalf");

  /** Rep for API/UI: explicit pick, or logged-in user on new sales once auth loads. */
  const effectiveSoldByUserId =
    soldByUserId ||
    (!isEdit && !notesOnly && user?.id ? user.id : "");

  const [lines, setLines] = useState<LineRow[]>(() =>
    sale ? linesFromSale(sale) : [{ itemId: "", quantity: "1", unitPrice: "" }]
  );
  const [saving, setSaving] = useState(false);

  const {
    data: customers,
    loading: customersLoading,
    reload: reloadCustomers,
    setData: setCustomers,
  } = useFetch(
    () =>
      fetchCustomers(
        undefined,
        channel === "EXPORT" ? "INTERNATIONAL" : undefined
      ),
    [channel]
  );
  const { data: salesReps } = useFetch(
    () =>
      canOnBehalf && !notesOnly
        ? apiList<UserAdmin>("/users")
        : Promise.resolve([]),
    [canOnBehalf, notesOnly]
  );
  const activeSalesReps = (salesReps ?? []).filter(
    (u) => u.isActive !== false
  );
  const { data: locations, loading: locationsLoading } = useLocations();
  const saleLocations = useMemo(
    () => filterSaleStoreLocations(locations ?? []),
    [locations]
  );
  const paymentAccountType = bankAccountTypeForPayment(
    paymentMethod,
    paymentTender
  );
  const { data: banks, loading: banksLoading } = useFetch(
    () =>
      paymentAccountType
        ? apiList<BankAccount>(bankAccountsUrl(paymentAccountType))
        : Promise.resolve([]),
    [paymentAccountType]
  );

  useAutoPaymentAccount(
    paymentMethod,
    banks,
    bankAccountId,
    setBankAccountId,
    paymentTender
  );

  function onPaymentTenderChange(next: PaymentTender) {
    setPaymentTender(next);
    setBankAccountId("");
  }

  function onPaymentModeChange(next: PaymentMode) {
    setPaymentMode(next);
    setBankAccountId("");
    if (next !== "PARTIAL") setAmountPaid("");
  }

  const isExport = channel === "EXPORT";

  useEffect(() => {
    if (isEdit || !saleLocations.length) return;
    const stillValid = saleLocations.some((l) => l.id === locationId);
    if (locationId && stillValid) return;
    const next = defaultSaleStoreLocationId(saleLocations, channel);
    if (next) setLocationId(next);
  }, [saleLocations, channel, isEdit, locationId]);

  const { data: stock, loading: stockLoading } = useFetch(
    () =>
      saleLocations.length
        ? fetchSaleStoreInventory(
            saleLocations,
            channel,
            debouncedItemQuery || undefined
          )
        : Promise.resolve([]),
    [saleLocations, debouncedItemQuery, channel]
  );

  const {
    data: exportStore,
    loading: exportStoreLoading,
  } = useFetch(
    () =>
      isExport && !notesOnly
        ? api<ExportStoreLot[]>("/exports/store")
        : Promise.resolve([] as ExportStoreLot[]),
    [isExport, notesOnly]
  );

  const exportReadyLots = useMemo(() => {
    const rows = exportStore ?? [];
    const term = debouncedItemQuery.trim().toLowerCase();
    return rows
      .filter((lot) => {
        const qty = parseFloat(lot.quantityKg);
        if (!(qty > 0.0005)) return false;
        if (lot.status === "SHIPPED") return false;
        if (!lot.itemId || !lot.locationId) return false;
        const readiness = lot.readiness ?? "";
        const shipReady =
          readiness === "SHIP_READY" || readiness === "LOADED";
        const spotAvailable =
          lot.status === "IN_STORE" &&
          parseFloat(lot.availableKg ?? lot.quantityKg) > 0.0005;
        if (!shipReady && !spotAvailable) return false;
        if (locationId && lot.locationId !== locationId) return false;
        if (!term) return true;
        const hay = [
          lot.lotCode,
          lot.grade,
          lot.itemDescription,
          lot.itemSku,
          lot.locationName,
          ...(lot.contracts ?? []).map((c) => c.contractNumber),
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        return hay.includes(term);
      })
      .sort((a, b) => {
        const rank = (r?: string | null) =>
          r === "SHIP_READY" || r === "LOADED" ? 0 : 1;
        return rank(a.readiness) - rank(b.readiness);
      });
  }, [exportStore, debouncedItemQuery, locationId]);

  const stockItems = stock ?? [];
  /** All packs from Sales / Export-Ready / Rejected stores; selecting a product locks the sale location. */
  const localStockOptions = saleStockOptions(stockItems);
  const exportStockOptions = exportReadyLots.map((lot) => {
    const contract = (lot.contracts ?? []).find((c) =>
      ["DRAFT", "ALLOCATED", "STAGED"].includes(String(c.status ?? ""))
    );
    const readiness = lot.readiness ?? "READY";
    const avail =
      readiness === "SHIP_READY" || readiness === "LOADED"
        ? lot.quantityKg
        : (lot.availableKg ?? lot.quantityKg);
    return {
      id: lot.lotId,
      itemId: lot.itemId!,
      lotId: lot.lotId,
      label: [
        lot.lotCode,
        lot.grade ? `G${lot.grade}` : null,
        lot.itemDescription,
        `${formatQty(avail)} kg`,
        readiness.replace(/_/g, " "),
        contract?.contractNumber
          ? `contract ${contract.contractNumber}`
          : lot.status === "IN_STORE"
            ? "unreserved"
            : null,
        lot.locationName,
      ]
        .filter(Boolean)
        .join(" · "),
      lot,
      contractId: contract?.id ?? lot.contracts?.[0]?.id ?? null,
    };
  });
  const stockOptions = isExport ? exportStockOptions : localStockOptions;
  const itemsLoading = isExport ? exportStoreLoading : stockLoading;
  const summary = useMemo(() => {
    const rows = lines
      .filter((line) => line.itemId)
      .map((line) => {
        const measure = lineMeasures(line);
        const qty = parseFloat(line.quantity);
        const rate = parseFloat(line.unitPrice);
        const amount =
          Number.isFinite(qty) && Number.isFinite(rate) ? qty * rate : 0;
        const cost = parseFloat(line.purchasePrice ?? "");
        const profit =
          Number.isFinite(qty) && Number.isFinite(rate) && Number.isFinite(cost)
            ? amount - qty * cost
            : null;
        return {
          name: line.item?.description ?? "Item",
          packs: measure.packs,
          kg: measure.kg,
          amount,
          profit,
        };
      });
    const subtotal = rows.reduce((sum, row) => sum + row.amount, 0);
    const packs = rows.reduce((sum, row) => sum + (row.packs ?? 0), 0);
    const kg = rows.reduce((sum, row) => sum + row.kg, 0);
    const pct = parseFloat(commissionPercent);
    let commission: number | null = null;
    if (commissionEnabled && Number.isFinite(pct) && pct > 0) {
      if (commissionBasis === "SALES") {
        commission = (subtotal * pct) / 100;
      } else if (rows.every((row) => row.profit != null)) {
        const profit = rows.reduce((sum, row) => sum + (row.profit ?? 0), 0);
        commission = (profit * pct) / 100;
      }
    }
    return { rows, subtotal, packs, kg, commission };
  }, [lines, commissionEnabled, commissionPercent, commissionBasis]);

  const customerOptions = partySelectOptions(
    customers ?? [],
    customerId,
    sale?.customer
  );
  const salesRepOptions = (() => {
    const options = activeSalesReps.map((u) => ({
      value: u.id,
      label: u.fullName,
    }));
    if (
      effectiveSoldByUserId &&
      !options.some((option) => option.value === effectiveSoldByUserId)
    ) {
      const rep = saleRepUser(sale ?? {});
      options.unshift({
        value: effectiveSoldByUserId,
        label: rep?.fullName ?? user?.fullName ?? "Selected rep",
      });
    }
    return options;
  })();

  const dataLoading =
    (customers === null && customersLoading) ||
    (locations === null && locationsLoading) ||
    (banks === null && banksLoading);
  const canNegativeStock = hasPermission(user, "sales.negative_stock");

  function onCustomerCreated(customer: Customer) {
    setCustomers((prev) => [...(prev ?? []), customer]);
    setCustomerId(customer.id);
    reloadCustomers();
  }

  function onLocationChange(id: string) {
    setLocationId(id);
    setItemQuery("");
    setLines([{ itemId: "", quantity: "1", unitPrice: "" }]);
  }

  function onChannelChange(next: SaleChannel) {
    setChannel(next);
    setItemQuery("");
    setLines([{ itemId: "", quantity: "1", unitPrice: "" }]);
    setExportContractId("");
    const nextLocation = defaultSaleStoreLocationId(saleLocations, next);
    if (nextLocation) setLocationId(nextLocation);
    if (next === "EXPORT") {
      setCurrencyCode((prev) => (prev === "ETB" ? "USD" : prev));
    } else {
      setCurrencyCode((prev) => (prev === "USD" ? "ETB" : prev));
      setFxRate("");
    }
  }

  function applyExportLot(i: number, lot: ExportStoreLot, contractId?: string | null) {
    if (lot.locationId && lot.locationId !== locationId) {
      setLocationId(lot.locationId);
    }
    const stockRow = (stock ?? []).find((s) => s.lotId === lot.lotId);
    const openContractId =
      contractId ??
      (lot.contracts ?? []).find((c) =>
        ["DRAFT", "ALLOCATED", "STAGED"].includes(String(c.status ?? ""))
      )?.id ??
      lot.contracts?.[0]?.id ??
      "";
    if (openContractId) setExportContractId(openContractId);
    const shipQty =
      lot.readiness === "SHIP_READY" || lot.readiness === "LOADED"
        ? lot.quantityKg
        : (lot.availableKg ?? lot.quantityKg);
    updateLine(i, {
      stockId: stockRow?.id ?? lot.lotId,
      itemId: lot.itemId!,
      lotId: lot.lotId,
      quantity: shipQty,
      unitPrice: lines[i]?.unitPrice || stockRow?.purchasePrice || "",
      purchasePrice: stockRow?.purchasePrice,
      item: resolveItem(lot.itemId!, {
        id: lot.itemId!,
        description: lot.itemDescription ?? lot.lotCode,
        sku: lot.itemSku ?? undefined,
        unit: lot.itemUnit ?? "kg",
        itemType: "FINISHED",
      }),
      packSizeKg: null,
    });
  }

  function lineSelectOptions(line: LineRow) {
    const options = stockOptions.map((o) => ({
      itemId: o.id,
      label: o.label,
    }));
    const current =
      line.groupKey ||
      (line.packSizeKg && line.itemId ? saleGroupKey(line.itemId) : "") ||
      line.stockId ||
      line.lotId ||
      "";
    if (
      current &&
      line.itemId &&
      !options.some((o) => o.itemId === current)
    ) {
      const name = shortProductName(line.item, null);
      const measure = lineMeasures(line);
      const avail =
        measure.packs != null
          ? `${formatQty(measure.packs)} ${measure.packs === 1 ? "pack" : "packs"} · ${formatQty(measure.kg)} kg`
          : `${formatQty(measure.kg)} kg`;
      options.unshift({
        itemId: current,
        label: `${name} · ${avail}`,
      });
    }
    return options;
  }

  function applyLocalStockOption(i: number, option: SaleStockOption) {
    const sample = option.stockRows[0];
    const item = resolveItem(
      option.itemId,
      sample?.item ?? lines[i]?.item
    );
    const shortName =
      packagedCoffeeMeta({
        sku: item.sku,
        unit: item.unit,
        form: sample?.lot?.form,
        processMethod: sample?.lot?.processMethod,
      })?.displayName ?? item.description;
    const next: LineRow = {
      ...lines[i],
      stockId: option.id,
      itemId: option.itemId,
      lotId: option.isGrouped ? null : option.lotId,
      groupKey: option.isGrouped ? option.id : null,
      unitPrice: lines[i]?.unitPrice || sample?.purchasePrice || "",
      purchasePrice: sample?.purchasePrice,
      item: { ...item, description: shortName },
      packSizeKg: option.packSizeKg,
    };
    const locationChanged =
      Boolean(option.locationId) && option.locationId !== locationId;
    if (locationChanged) setLocationId(option.locationId);
    setLines((prev) =>
      prev.map((line, idx) => {
        if (idx === i) return next;
        // One sale posts to a single store — clear lines from another store.
        if (locationChanged) {
          return { itemId: "", quantity: "1", unitPrice: "" };
        }
        return line;
      })
    );
  }

  /** Expand consolidated packaged lines into lot-linked API lines (FIFO). */
  function expandLinesForSubmit(
    documentLines: LineRow[]
  ): { lines: DocumentLineBody[] } | { error: string } {
    const expanded: DocumentLineBody[] = [];
    for (const line of documentLines) {
      if (!line.itemId) continue;
      const qty = parseFloat(line.quantity);
      const price = parseFloat(line.unitPrice);
      if (!Number.isFinite(qty) || qty <= 0) {
        return { error: "Each line needs a quantity greater than zero" };
      }
      if (!Number.isFinite(price) || price < 0) {
        return { error: "Enter a valid unit price for each line" };
      }

      const grouped =
        Boolean(line.groupKey) ||
        (Boolean(line.packSizeKg) &&
          !line.lotId &&
          isSaleGroupKey(line.stockId));

      if (grouped) {
        const option = localStockOptions.find(
          (o) =>
            o.id === line.groupKey ||
            o.id === line.stockId ||
            (o.itemId === line.itemId &&
              o.packSizeKg === line.packSizeKg &&
              (!locationId || o.locationId === locationId)) ||
            o.id === saleGroupKey(line.itemId)
        );
        const rows =
          option?.stockRows ??
          stockItems
            .filter(
              (s) =>
                s.itemId === line.itemId &&
                (!locationId || s.locationId === locationId)
            )
            .sort(
              (a, b) =>
                new Date(a.lot?.createdAt ?? 0).getTime() -
                new Date(b.lot?.createdAt ?? 0).getTime()
            );
        const allocated = allocateSaleQuantity(rows, qty);
        if ("error" in allocated) return allocated;
        for (const part of allocated.lines) {
          if (!part.lotId && isCoffeeSku(line.item?.sku)) {
            return {
              error: `${shortProductName(line.item, null)} requires lot-linked stock`,
            };
          }
          expanded.push({
            itemId: part.itemId,
            quantity: part.quantity,
            unitPrice: price,
            ...(part.lotId ? { lotId: part.lotId } : {}),
          });
        }
        continue;
      }

      if ((isExport || isCoffeeSku(line.item?.sku)) && !line.lotId) {
        return {
          error: isExport
            ? "Export sales must pick a lot from the Export store"
            : `${shortProductName(line.item, null)} requires a lot-linked stock line`,
        };
      }
      expanded.push({
        itemId: line.itemId,
        quantity: qty,
        unitPrice: price,
        ...(line.lotId ? { lotId: line.lotId } : {}),
      });
    }
    if (expanded.length === 0) {
      return { error: "Add at least one line item." };
    }
    return { lines: expanded };
  }

  function updateLine(i: number, patch: Partial<LineRow>) {
    setLines((prev) =>
      prev.map((row, idx) => (idx === i ? { ...row, ...patch } : row))
    );
  }

  function buildBody(
    documentLines: DocumentLineBody[]
  ): Record<string, unknown> | { error: string } {
    const body: Record<string, unknown> = {
      locationId,
      channel,
      currencyCode: currencyCode || undefined,
      paymentMethod,
      notes: notes || undefined,
      lines: documentLines,
    };
    if (customerId) body.customerId = customerId;
    if (isExport && exportContractId) {
      body.exportContractId = exportContractId;
    }
    if (isExport && fxRate.trim()) {
      const rate = parseFloat(fxRate);
      if (!Number.isFinite(rate) || rate <= 0) {
        return { error: "Enter a valid FX rate (ETB per 1 foreign unit)." };
      }
      body.fxRate = rate;
    }
    if (needsBankAccount(paymentMethod)) {
      body.bankAccountId = resolveBankAccountId(
        paymentMethod,
        banks,
        bankAccountId,
        paymentTender
      );
    }
    if (paymentMethod === "PARTIAL") {
      body.amountPaid = parseFloat(amountPaid);
    }
    if (
      (paymentMethod === "CREDIT" || paymentMethod === "PARTIAL") &&
      creditDueDate
    ) {
      body.creditDueDate = creditDueDate;
    }
    if (allowNegativeStock) body.allowNegativeStock = true;
    if (canOnBehalf && effectiveSoldByUserId) {
      body.soldByUserId = effectiveSoldByUserId;
    }
    if (commissionEnabled) {
      const pct = parseFloat(commissionPercent);
      if (!Number.isFinite(pct) || pct <= 0 || pct > 100) {
        return { error: "Enter a commission percentage from 0.01 to 100." };
      }
      body.commissionPercent = pct;
      body.commissionBasis = commissionBasis;
    } else {
      body.commissionPercent = 0;
    }
    return body;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (
      (paymentMethod === "CREDIT" || paymentMethod === "PARTIAL") &&
      !customerId
    ) {
      toast.error(
        paymentMethod === "PARTIAL"
          ? "Customer is required when part of the sale stays on credit"
          : "Customer is required for credit sales"
      );
      return;
    }
    if (paymentMethod === "PARTIAL" && !notesOnly) {
      const paid = parseFloat(amountPaid);
      if (Number.isNaN(paid) || paid <= 0) {
        toast.error("Enter the amount paid");
        return;
      }
      if (!(paid < summary.subtotal)) {
        toast.error("Amount paid must be less than the sale total");
        return;
      }
      if (!creditDueDate) {
        toast.error("Enter the due date for the remaining credit");
        return;
      }
    }
    const creditCharge =
      paymentMethod === "PARTIAL"
        ? Math.max(0, summary.subtotal - (parseFloat(amountPaid) || 0))
        : summary.subtotal;
    if (
      (paymentMethod === "CREDIT" || paymentMethod === "PARTIAL") &&
      customerId &&
      !notesOnly
    ) {
      if (creditStandingLoading) {
        toast.error("Customer credit is still loading");
        return;
      }
      const standing = creditStanding;
      const saleCredit = creditCharge;
      let available =
        standing?.availableCredit != null
          ? parseFloat(standing.availableCredit)
          : null;
      const sameCustomer = sale?.customerId === customerId;
      const existingBalance = parseFloat(sale?.customerCredit?.balance ?? "");
      if (
        sameCustomer &&
        Number.isFinite(existingBalance) &&
        available != null
      ) {
        available += existingBalance;
      }
      if (standing && standing.creditLimit == null) {
        toast.error("Set a credit limit on this customer before a credit sale");
        return;
      }
      if (available != null && saleCredit > available + 0.009) {
        toast.error(
          `This credit sale is ${formatMoney(saleCredit)} and available credit is ${formatMoney(available)}`
        );
        return;
      }
    }
    const resolvedBankId = resolveBankAccountId(
      paymentMethod,
      banks,
      bankAccountId,
      paymentTender
    );
    const bankError = bankAccountValidationError(
      paymentMethod,
      banks,
      resolvedBankId,
      paymentTender
    );
    if (bankError) {
      toast.error(bankError);
      return;
    }
    if (canOnBehalf && !notesOnly && !effectiveSoldByUserId) {
      toast.error("Select a sales rep");
      return;
    }
    let body: Record<string, unknown>;
    if (notesOnly) {
      body = { notes: notes || undefined };
    } else {
      if (!locationId) {
        toast.error(
          isExport
            ? "Select an export lot (or export staging location) first"
            : "Select a selling location"
        );
        return;
      }
      const parsedLines = isExport
        ? parseDocumentLines(lines)
        : expandLinesForSubmit(lines);
      if ("error" in parsedLines) {
        toast.error(parsedLines.error);
        return;
      }
      const built = buildBody(parsedLines.lines);
      if ("error" in built && typeof built.error === "string") {
        toast.error(built.error);
        return;
      }
      body = built;
    }
    setSaving(true);
    try {
      if (isEdit && sale) {
        const updated = await api<Sale & { stockWarnings?: string[] }>(
          `/sales/${sale.id}`,
          { method: "PATCH", body }
        );
        if (updated.stockWarnings?.length) {
          toast.warning(updated.stockWarnings.join("; "));
        } else {
          toast.success("Sale updated");
        }
        router.push(`/sales/${sale.id}`);
      } else {
        const res = await api<Sale & { stockWarnings?: string[] }>("/sales", {
          method: "POST",
          body,
        });
        if (res.stockWarnings?.length) {
          toast.warning(res.stockWarnings.join("; "));
        } else {
          toast.success("Sale recorded");
        }
        requestNotificationsRefresh();
        router.push(`/sales/${res.id}`);
      }
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  if (dataLoading) {
    return (
      <div className="flex justify-center py-16">
        <Spinner className="size-8" />
      </div>
    );
  }

  const cancelHref = isEdit && sale ? `/sales/${sale.id}` : "/sales";

  const showCreditPanel =
    (paymentMethod === "CREDIT" || paymentMethod === "PARTIAL") &&
    Boolean(customerId);

  const readyForSaleDescription = isExport
    ? itemsLoading
      ? "Loading export-ready store…"
      : stockOptions.length > 0
        ? `${stockOptions.length} lot${stockOptions.length === 1 ? "" : "s"} ready to sell`
        : "No export lots ready — finish docs or check Export-Ready Store"
    : stockLoading
      ? "Loading Sales / Rejected store stock…"
      : stockOptions.length > 0
        ? `${stockOptions.length} product${stockOptions.length === 1 ? "" : "s"} (same coffee type and pack size are combined)`
        : "No coffee ready in Sales Store or Rejected Store";

  return (
    <form onSubmit={handleSubmit} className="mx-auto max-w-6xl space-y-1">
      {notesOnly ? (
        <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Customer credit has payments — only notes can be changed.
        </div>
      ) : null}

      <FrappeDocument>
        <div className="grid gap-0 lg:grid-cols-[minmax(280px,0.9fr)_minmax(0,1.4fr)]">
          <FrappeSection
            title="Payment"
            description="Mode, method, and settlement"
            className="lg:border-r lg:border-b-0"
          >
            <FrappeFormGrid columns={1}>
              <EntitySelectField
                label="Customer"
                required={
                  (paymentMethod === "CREDIT" ||
                    paymentMethod === "PARTIAL") &&
                  !notesOnly
                }
                value={customerId}
                onValueChange={setCustomerId}
                options={customerOptions}
                searchPlaceholder="Search by name, phone, or email…"
                listHref="/customers"
                listLabel="All customers"
                emptyMessage="Create a customer for credit sales."
                quickCreate={
                  notesOnly ? undefined : (
                    <QuickCustomerDialog onCreated={onCustomerCreated} />
                  )
                }
                disabled={notesOnly}
                stackedActions
              />
              <EntitySelectField
                label="Store"
                required={!notesOnly}
                value={locationId}
                onValueChange={onLocationChange}
                options={saleLocations.map((l) => ({
                  id: l.id,
                  label: saleStoreLabel(l),
                }))}
                listHref="/locations"
                listLabel="All locations"
                emptyMessage="Add a Sales Store (showroom), Export-Ready Store, or warehouse for rejected stock."
                disabled={notesOnly}
                stackedActions
              />
              <FrappeField label="Channel" required={!notesOnly}>
                <SearchSelect
                  value={channel}
                  onValueChange={(v) => onChannelChange(v as SaleChannel)}
                  options={[
                    { value: "LOCAL", label: "Local market" },
                    { value: "EXPORT", label: "Export" },
                  ]}
                  searchPlaceholder="Channel…"
                  disabled={notesOnly}
                />
              </FrappeField>
              <PaymentFields
                tender={paymentTender}
                mode={paymentMode}
                onTenderChange={onPaymentTenderChange}
                onModeChange={onPaymentModeChange}
                bankAccountId={bankAccountId}
                onBankAccountChange={setBankAccountId}
                banks={banks}
                banksLoading={banksLoading}
                creditDueDate={creditDueDate}
                onCreditDueDateChange={setCreditDueDate}
                amountPaid={amountPaid}
                onAmountPaidChange={setAmountPaid}
                amountPaidHint="The rest stays on customer credit"
                creditDueRequired={!notesOnly && paymentMode === "PARTIAL"}
                amountPaidRequired={!notesOnly && paymentMode === "PARTIAL"}
                disabled={notesOnly}
                party="customer"
              />
            </FrappeFormGrid>
          </FrappeSection>

          <div className="min-w-0">
            {showCreditPanel ? (
              <CustomerCreditStanding
                standing={creditStanding}
                loading={creditStandingLoading}
                saleTotal={
                  paymentMethod === "PARTIAL"
                    ? Math.max(
                        0,
                        summary.subtotal - (parseFloat(amountPaid) || 0)
                      )
                    : summary.subtotal
                }
                chargeLabel={
                  paymentMethod === "PARTIAL"
                    ? "Remaining credit"
                    : "This sale"
                }
                heldBalance={
                  sale?.customerId === customerId
                    ? parseFloat(sale?.customerCredit?.balance ?? "")
                    : 0
                }
                compact
              />
            ) : null}

            {!notesOnly ? (
              <FrappeSection
                title={isExport ? "Ready export lots" : "Ready for sale"}
                description={readyForSaleDescription}
                className={showCreditPanel ? "border-t-0" : undefined}
              >
                {isExport && exportContractId ? (
                  <p className="mb-3 rounded-md bg-[var(--frappe-bg,var(--background))]/50 px-3 py-2 text-xs text-[var(--frappe-text-muted)]">
                    Linked contract{" "}
                    <Link
                      href={`/exports/${exportContractId}`}
                      className="font-medium text-[var(--frappe-primary)] hover:underline"
                    >
                      {exportContractId.slice(0, 8)}…
                    </Link>
                    . Shipping releases reserved kg and marks it shipped.
                  </p>
                ) : null}

                {!itemsLoading && stockOptions.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-[var(--frappe-border)] px-4 py-8 text-center text-sm text-[var(--frappe-text-muted)]">
                    {isExport
                      ? "Nothing ready in the Export-Ready Store for this filter."
                      : "No sale-ready stock in Sales Store or Rejected Store. Pack coffee into the Sales Store first, then return to sell."}
                  </p>
                ) : (
                  <FrappeGridTable
                    columns={[
                      {
                        key: "item",
                        label: isExport ? "Export lot" : "Stock",
                      },
                      {
                        key: "qty",
                        label: isExport ? "Kg" : "Qty",
                        className: "w-24",
                      },
                      {
                        key: "rate",
                        label: isExport ? `Rate (${currencyCode})` : "Rate",
                        className: "w-28",
                      },
                      {
                        key: "amount",
                        label: "Amount",
                        className: "w-24 text-right",
                      },
                    ]}
                    onAddRow={() =>
                      setLines((prev) => [
                        ...prev,
                        { itemId: "", quantity: "1", unitPrice: "" },
                      ])
                    }
                    addLabel="Add line"
                  >
                    {lines.map((line, i) => {
                      const measure = lineMeasures(line);
                      const qty = parseFloat(line.quantity);
                      const rate = parseFloat(line.unitPrice);
                      const amount =
                        Number.isFinite(qty) && Number.isFinite(rate)
                          ? qty * rate
                          : 0;
                      return (
                        <FrappeGridRow
                          key={i}
                          canRemove={lines.length > 1}
                          onRemove={() =>
                            setLines((prev) =>
                              prev.filter((_, idx) => idx !== i)
                            )
                          }
                        >
                          <FrappeGridCell>
                            <ItemSearchSelect
                              value={
                                line.groupKey ||
                                (line.packSizeKg && line.itemId
                                  ? saleGroupKey(line.itemId)
                                  : null) ||
                                line.stockId ||
                                line.lotId ||
                                ""
                              }
                              onValueChange={(v) => {
                                if (isExport) {
                                  const option = exportStockOptions.find(
                                    (o) => o.id === v
                                  );
                                  if (option) {
                                    applyExportLot(
                                      i,
                                      option.lot,
                                      option.contractId
                                    );
                                  }
                                  return;
                                }
                                const option = localStockOptions.find(
                                  (o) => o.id === v
                                );
                                if (!option) return;
                                applyLocalStockOption(i, option);
                              }}
                              options={lineSelectOptions(line)}
                              disabled={notesOnly}
                              loading={itemsLoading}
                              filterLocally={false}
                              onQueryChange={setItemQuery}
                              placeholder={
                                isExport
                                  ? "Search ready export lot…"
                                  : "Search Roasted / Ground packs…"
                              }
                              emptyMessage={
                                isExport
                                  ? "No ready export lots match."
                                  : "No ready packaged coffee matches."
                              }
                              searchPlaceholder="Search by coffee name or size…"
                            />
                            {line.itemId ? (
                              <p className="mt-1 text-xs text-[var(--frappe-text-muted)]">
                                {lineCaption(line)}
                              </p>
                            ) : null}
                          </FrappeGridCell>
                          <FrappeGridCell>
                            <Input
                              type="number"
                              min="0"
                              step="any"
                              className="h-8"
                              value={line.quantity}
                              onChange={(e) =>
                                updateLine(i, { quantity: e.target.value })
                              }
                              required
                            />
                          </FrappeGridCell>
                          <FrappeGridCell>
                            <Input
                              type="number"
                              min="0"
                              step="any"
                              className="h-8"
                              value={line.unitPrice}
                              onChange={(e) =>
                                updateLine(i, { unitPrice: e.target.value })
                              }
                              required
                            />
                          </FrappeGridCell>
                          <FrappeGridCell className="text-right tabular-nums text-sm font-medium">
                            {line.itemId ? formatMoney(amount) : "—"}
                            {line.itemId && measure.packs == null ? (
                              <span className="mt-0.5 block text-xs font-normal text-[var(--frappe-text-muted)]">
                                {formatQty(measure.kg)} kg
                              </span>
                            ) : null}
                          </FrappeGridCell>
                        </FrappeGridRow>
                      );
                    })}
                  </FrappeGridTable>
                )}

                {summary.rows.length > 0 ? (
                  <div className="mt-4 flex flex-wrap items-end justify-between gap-3 rounded-lg border border-[var(--frappe-border)] bg-[var(--frappe-section-head)]/60 px-3 py-3">
                    <div className="min-w-0 text-sm text-[var(--frappe-text-muted)]">
                      {summary.packs > 0 ? (
                        <>
                          <span className="tabular-nums">
                            {formatQty(summary.packs)} packs
                          </span>
                          <span className="mx-1.5 text-[var(--frappe-border)]">
                            ·
                          </span>
                        </>
                      ) : null}
                      <span className="tabular-nums">
                        {formatQty(summary.kg)} kg
                      </span>
                      {commissionEnabled && summary.commission != null ? (
                        <>
                          <span className="mx-1.5 text-[var(--frappe-border)]">
                            ·
                          </span>
                          <span>
                            Commission {formatMoney(summary.commission)}
                          </span>
                        </>
                      ) : null}
                    </div>
                    <div className="text-right">
                      <p className="text-xs text-[var(--frappe-text-muted)]">
                        Total amount
                      </p>
                      <p className="text-lg font-semibold tabular-nums text-[var(--frappe-text)]">
                        {formatMoney(summary.subtotal)}
                        {isExport && currencyCode !== "ETB" ? (
                          <span className="ml-1 text-sm font-medium text-[var(--frappe-text-muted)]">
                            {currencyCode}
                          </span>
                        ) : null}
                      </p>
                    </div>
                  </div>
                ) : null}
              </FrappeSection>
            ) : null}
          </div>
        </div>

        <FrappeSection
          title="More details"
          description="Currency, rep, commission, and notes"
        >
          <FrappeFormGrid columns={2}>
            {isExport && !notesOnly ? (
              <>
                <FrappeField label="Currency" required>
                  <SearchSelect
                    value={currencyCode}
                    onValueChange={setCurrencyCode}
                    options={[
                      { value: "USD", label: "USD" },
                      { value: "EUR", label: "EUR" },
                      { value: "ETB", label: "ETB" },
                    ]}
                    searchPlaceholder="Currency…"
                  />
                </FrappeField>
                <FrappeField
                  label="FX rate"
                  hint={
                    currencyCode !== "ETB"
                      ? "ETB per 1 foreign unit (optional)"
                      : undefined
                  }
                >
                  <Input
                    type="number"
                    min="0"
                    step="any"
                    value={fxRate}
                    onChange={(e) => setFxRate(e.target.value)}
                    placeholder={currencyCode === "ETB" ? "—" : "e.g. 120"}
                    disabled={currencyCode === "ETB"}
                  />
                </FrappeField>
              </>
            ) : null}
            {canOnBehalf && !notesOnly ? (
              <FrappeField label="Sales rep" required>
                <SearchSelect
                  value={effectiveSoldByUserId}
                  onValueChange={setSoldByUserId}
                  options={salesRepOptions}
                  placeholder="Select rep"
                  searchPlaceholder="Search by name…"
                  emptyMessage="No active users found."
                />
              </FrappeField>
            ) : null}
            {!notesOnly ? (
              <div className="flex items-center gap-2 sm:col-span-2">
                <Switch
                  id="sale-commission"
                  checked={commissionEnabled}
                  onCheckedChange={setCommissionEnabled}
                />
                <Label htmlFor="sale-commission">Commission</Label>
              </div>
            ) : null}
            {!notesOnly && commissionEnabled ? (
              <>
                <FrappeField label="Commission basis">
                  <SearchSelect
                    value={commissionBasis}
                    onValueChange={(v) =>
                      setCommissionBasis(v as CommissionBasis)
                    }
                    options={COMMISSION_BASIS_OPTIONS}
                    searchPlaceholder="Search commission basis…"
                  />
                </FrappeField>
                <FrappeField label="Commission %">
                  <Input
                    type="number"
                    min="0"
                    max="100"
                    step="0.01"
                    value={commissionPercent}
                    onChange={(e) => setCommissionPercent(e.target.value)}
                    placeholder="10"
                  />
                  <p className="mt-1 text-xs text-[var(--frappe-text-muted)]">
                    Rate (0–100) applied to{" "}
                    {commissionBasis === "SALES"
                      ? "sale subtotal"
                      : "gross profit"}
                    .
                  </p>
                </FrappeField>
              </>
            ) : null}
            {canNegativeStock && !notesOnly ? (
              <div className="flex items-center gap-2 sm:col-span-2">
                <Switch
                  id="allow-negative"
                  checked={allowNegativeStock}
                  onCheckedChange={setAllowNegativeStock}
                />
                <Label htmlFor="allow-negative">Allow negative stock</Label>
              </div>
            ) : null}
            <FrappeField label="Notes" fullWidth>
              <Input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional reference"
              />
            </FrappeField>
          </FrappeFormGrid>
        </FrappeSection>
      </FrappeDocument>

      <div className="sticky bottom-0 z-10 -mx-1 mt-6 border-t border-[var(--frappe-border)] bg-[var(--frappe-bg,var(--background))]/95 px-1 py-3 backdrop-blur supports-[backdrop-filter]:bg-[var(--frappe-bg,var(--background))]/80">
        <div className="flex flex-wrap items-center justify-end gap-2">
          <FrappeButtonLink href={cancelHref}>Cancel</FrappeButtonLink>
          <FrappeButtonPrimary type="submit" disabled={saving}>
            {saving ? (
              <Spinner className="size-4" />
            ) : isEdit ? (
              "Save changes"
            ) : (
              "Record sale"
            )}
          </FrappeButtonPrimary>
        </div>
      </div>
    </form>
  );
}

function saleNotesOnly(sale?: Sale): boolean {
  if (!sale) return false;
  const credit = sale.credit ?? sale.customerCredit;
  const creditPaid = parseFloat(credit?.paidAmount ?? "0");
  if (!Number.isFinite(creditPaid) || creditPaid <= 0) return false;
  if (sale.paymentMethod === "PARTIAL") {
    const deposit = parseFloat(sale.paidAmount ?? "0");
    return creditPaid > deposit + 0.009;
  }
  return creditHasPayments(credit);
}

function CustomerCreditStanding({
  standing,
  loading,
  saleTotal,
  heldBalance,
  chargeLabel = "This sale",
  compact = false,
}: {
  standing: CustomerCreditProfile | null;
  loading: boolean;
  saleTotal: number;
  heldBalance: number;
  chargeLabel?: string;
  compact?: boolean;
}) {
  if (loading && !standing) {
    return (
      <FrappeSection title="Customer credit" className={compact ? "border-b" : undefined}>
        <p className="text-sm text-[var(--frappe-text-muted)]">
          Loading credit standing…
        </p>
      </FrappeSection>
    );
  }
  if (!standing) {
    return (
      <FrappeSection title="Customer credit" className={compact ? "border-b" : undefined}>
        <p className="text-sm text-[var(--frappe-text-muted)]">
          Credit standing could not be loaded.
        </p>
      </FrappeSection>
    );
  }

  const availableRaw =
    standing.availableCredit != null ? parseFloat(standing.availableCredit) : null;
  const available =
    availableRaw != null && Number.isFinite(heldBalance)
      ? availableRaw + (Number.isFinite(heldBalance) ? heldBalance : 0)
      : availableRaw;
  const over =
    available != null && saleTotal > available + 0.009 && saleTotal > 0;
  const open = standing.eligibleIncreasePercent != null;
  const increaseLabel =
    standing.eligibleIncreasePercent != null &&
    standing.eligibleIncreasePercent > 0
      ? `${standing.eligibleIncreasePercent}% of the initial limit (${formatMoney(standing.eligibleIncrease ?? 0)}) if this balance is fully repaid now`
      : open
        ? "No limit increase — repayment is past the 30-day Attention window"
        : null;

  return (
    <FrappeSection
      title="Customer credit"
      description="Limit, aging, and available headroom"
      className={compact ? "border-b" : undefined}
    >
      <div
        className={
          compact
            ? "grid gap-2 sm:grid-cols-2"
            : "grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
        }
      >
        <CreditStat
          label="Credit limit"
          value={
            standing.creditLimit != null
              ? formatMoney(standing.creditLimit)
              : "Not set"
          }
          hint={
            standing.initialCreditLimit
              ? `Initial ${formatMoney(standing.initialCreditLimit)}`
              : undefined
          }
        />
        <CreditStat
          label="Used credit"
          value={formatMoney(standing.usedCredit ?? standing.outstanding)}
        />
        <CreditStat
          label="Available credit"
          value={available != null ? formatMoney(available) : "—"}
        />
        <div className="rounded border border-[var(--frappe-border)] p-3">
          <p className="text-xs text-[var(--frappe-text-muted)]">Aging status</p>
          <div className="mt-1">
            <Badge variant={agingRiskBadgeVariant(standing.agingStatus)}>
              {standing.agingStatus ?? "Clear"}
            </Badge>
          </div>
          <p className="mt-1 text-xs text-[var(--frappe-text-muted)]">
            {standing.agingDays != null
              ? `${standing.agingLabel ?? ""} · ${standing.agingDays} days`.trim()
              : "No open credit"}
          </p>
        </div>
      </div>
      <div className="mt-3 space-y-1 text-sm">
        {!compact ? (
          <p>
            Repayment score{" "}
            <span className="font-semibold tabular-nums">
              {standing.creditScore != null ? standing.creditScore : "—"}
            </span>
            {standing.creditScore == null
              ? " · no fully repaid credit yet"
              : " / 100"}
          </p>
        ) : null}
        {increaseLabel && !compact ? (
          <p>Eligible limit increase: {increaseLabel}.</p>
        ) : null}
        {!compact && !open && standing.normalIncrease ? (
          <p>
            Next full repayment: within 15 days (Normal) adds{" "}
            {formatMoney(standing.normalIncrease)} (10% of the initial limit);
            within 30 days (Attention) adds{" "}
            {formatMoney(standing.attentionIncrease ?? 0)} (5%).
          </p>
        ) : null}
        {!compact &&
        standing.lastLimitIncreasePercent != null &&
        parseFloat(standing.lastLimitIncrease ?? "0") > 0 ? (
          <p>
            Last increase: {standing.lastLimitIncreasePercent}% (
            {formatMoney(standing.lastLimitIncrease ?? 0)}) after repayment in{" "}
            {standing.lastRepaymentDays ?? "—"} days
            {standing.lastRepaymentRisk
              ? ` (${standing.lastRepaymentRisk})`
              : ""}
            .
          </p>
        ) : null}
        {over ? (
          <p className="text-[var(--frappe-red)]">
            {chargeLabel} ({formatMoney(saleTotal)}) is above available credit.
          </p>
        ) : null}
        {standing.creditLimit == null ? (
          <p className="text-[var(--frappe-text-muted)]">
            Set a credit limit on the customer before recording a credit sale.
          </p>
        ) : null}
      </div>
    </FrappeSection>
  );
}

function CreditStat({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <div className="rounded border border-[var(--frappe-border)] p-3">
      <p className="text-xs text-[var(--frappe-text-muted)]">{label}</p>
      <p className="mt-1 text-lg font-semibold tabular-nums">{value}</p>
      {hint ? (
        <p className="mt-1 text-xs text-[var(--frappe-text-muted)]">{hint}</p>
      ) : null}
    </div>
  );
}
