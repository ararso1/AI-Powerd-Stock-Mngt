"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { QuickSupplierDialog } from "@/components/suppliers/quick-supplier-dialog";
import { QuickLotDialog } from "@/components/lots/create-lot-dialog";
import { EntitySelectField } from "@/components/shared/entity-select-field";
import { PaymentFields } from "@/components/shared/payment-fields";
import { SearchSelect } from "@/components/shared/search-select";
import { Input } from "@/components/ui/input";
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
import { buildLotsListPath } from "@/lib/list-query";
import { fetchInventoryForLocation } from "@/lib/inventory-fetch";
import {
  createsPurchaseCredit,
  needsBankAccount,
  purchaseNotesOnly,
} from "@/lib/document-utils";
import { formatMoney, formatQty, errorMessage } from "@/lib/format";
import {
  bankAccountsUrl,
  bankAccountTypeForPayment,
  resolveBankAccountId,
} from "@/lib/bank-accounts";
import {
  bankAccountValidationError,
  useAutoPaymentAccount,
} from "@/hooks/use-payment-bank-account";
import {
  buildItemOptionMap,
  itemOptionsFromMap,
  isCoffeeSku,
  isProcessedCoffeeProduct,
  parseDocumentLines,
  productItemId,
  resolveItem,
  type DocumentLineBody,
} from "@/lib/inventory-items";
import {
  composePaymentMethod,
  splitPaymentMethod,
  type PaymentMode,
  type PaymentTender,
} from "@/lib/payment-fields";
import { PURCHASE_TYPE_OPTIONS } from "@/lib/purchases";
import { COFFEE_GRADE_OPTIONS, coffeeFormLabel } from "@/lib/lots";
import {
  farasulaKgLabel,
  formatFarasulaInput,
  fromStoredPurchaseLine,
  KG_PER_FARASULA,
  toStoredPurchaseLine,
} from "@/lib/farasula";
import { fetchSuppliers, partySelectOptions } from "@/lib/party-fetch";
import { requestNotificationsRefresh } from "@/lib/notification-events";
import type {
  BankAccount,
  Item,
  Lot,
  Purchase,
  PurchaseQualityResult,
  PurchaseType,
  Supplier,
} from "@/lib/types";
import { useFetch } from "@/hooks/use-fetch";
import { useLocations } from "@/hooks/use-locations";
import { toast } from "sonner";
import { Spinner } from "@/components/ui/spinner";
import { ChevronDownIcon } from "lucide-react";

interface QualityFormState {
  labName: string;
  testedAt: string;
  grade: string;
}

interface WarehouseScoreState {
  moisturePercent: string;
  screenSize: string;
  cuppingScore: string;
  defectCount: string;
  defectLevel: string;
}

interface LineRow {
  itemId: string;
  lotId?: string | null;
  quantity: string;
  unitPrice: string;
  item?: Item;
  lot?: Lot | null;
  warehouse: WarehouseScoreState;
  quality: QualityFormState;
  qualityFile?: File | null;
}

function emptyWarehouse(): WarehouseScoreState {
  return {
    moisturePercent: "",
    screenSize: "",
    cuppingScore: "",
    defectCount: "",
    defectLevel: "",
  };
}

function warehouseFromSources(
  lot?: Lot | null,
  quality?: PurchaseQualityResult | null
): WarehouseScoreState {
  const moisture = lot?.moisturePercent || quality?.moisturePercent || "";
  const cup = lot?.cuppingScore || quality?.cuppingScore || "";
  return {
    moisturePercent: moisture != null ? String(moisture) : "",
    screenSize: lot?.screenSize || quality?.screenSize || "",
    cuppingScore: cup != null && cup !== "" ? String(cup) : "",
    defectCount:
      lot?.defectCount != null
        ? String(lot.defectCount)
        : quality?.defectCount != null
          ? String(quality.defectCount)
          : "",
    defectLevel: lot?.defectLevel || quality?.defectLevel || "",
  };
}

function warehousePayload(
  scores: WarehouseScoreState
): Record<string, unknown> | null {
  const body: Record<string, unknown> = {};
  if (scores.moisturePercent.trim()) {
    const n = parseFloat(scores.moisturePercent);
    if (!Number.isNaN(n)) body.moisturePercent = n;
  }
  if (scores.screenSize.trim()) body.screenSize = scores.screenSize.trim();
  if (scores.cuppingScore.trim()) {
    const n = parseFloat(scores.cuppingScore);
    if (!Number.isNaN(n)) body.cuppingScore = n;
  }
  if (scores.defectCount.trim()) {
    const n = parseInt(scores.defectCount, 10);
    if (!Number.isNaN(n)) body.defectCount = n;
  }
  if (scores.defectLevel.trim()) body.defectLevel = scores.defectLevel.trim();
  return Object.keys(body).length > 0 ? body : null;
}

function emptyQuality(): QualityFormState {
  return {
    labName: "ECTA",
    testedAt: "",
    grade: "",
  };
}

function qualityFromResult(
  q?: PurchaseQualityResult | null
): QualityFormState {
  if (!q) return emptyQuality();
  return {
    labName: q.labName?.trim() || "ECTA",
    testedAt: q.testedAt?.slice(0, 10) ?? "",
    grade: q.grade ?? "",
  };
}

function qualityHasContent(
  q: QualityFormState,
  file?: File | null
): boolean {
  if (file) return true;
  const lab = q.labName.trim();
  return Boolean(
    q.testedAt ||
      q.grade.trim() ||
      (lab && lab.toUpperCase() !== "ECTA")
  );
}

function buildQualityPayload(
  q: QualityFormState
): Record<string, unknown> | undefined {
  if (!qualityHasContent(q)) return undefined;
  const payload: Record<string, unknown> = {};
  if (q.labName.trim()) payload.labName = q.labName.trim();
  if (q.testedAt) payload.testedAt = q.testedAt;
  if (q.grade.trim()) payload.grade = q.grade.trim();
  return Object.keys(payload).length > 0 ? payload : undefined;
}

function appendQualityFormData(form: FormData, q: QualityFormState) {
  const payload = buildQualityPayload(q);
  if (!payload) {
    if (q.labName.trim()) form.append("labName", q.labName.trim());
    return;
  }
  for (const [key, value] of Object.entries(payload)) {
    if (value === undefined || value === null) continue;
    form.append(key, String(value));
  }
}

function linesFromPurchase(purchase: Purchase): LineRow[] {
  const rows = (purchase.lines ?? []).map((l) => {
    const itemId = productItemId({ itemId: l.itemId, item: l.item });
    const stored = fromStoredPurchaseLine(
      l.quantity,
      l.unitPrice,
      l.lineTotal
    );
    return {
      itemId,
      lotId: l.lotId ?? null,
      quantity: formatFarasulaInput(stored.farasula, 3),
      unitPrice: formatFarasulaInput(stored.pricePerFarasula, 2),
      item: l.item ? resolveItem(itemId, l.item) : undefined,
      lot: l.lot ?? null,
      warehouse: warehouseFromSources(l.lot, l.quality),
      quality: qualityFromResult(l.quality),
      qualityFile: null,
    };
  });
  return rows.length > 0
    ? rows
    : [
        {
          itemId: "",
          quantity: "1",
          unitPrice: "",
          warehouse: emptyWarehouse(),
          quality: emptyQuality(),
        },
      ];
}

function lineTotal(row: LineRow): number {
  const qty = parseFloat(row.quantity);
  const rate = parseFloat(row.unitPrice);
  if (Number.isNaN(qty) || Number.isNaN(rate)) return 0;
  return qty * rate;
}

function emptyLine(): LineRow {
  return {
    itemId: "",
    lotId: null,
    quantity: "1",
    unitPrice: "",
    warehouse: emptyWarehouse(),
    quality: emptyQuality(),
    qualityFile: null,
  };
}

function lotOptionLabel(lot: Lot): string {
  return [lot.code, lot.grade, lot.form, lot.region]
    .filter(Boolean)
    .join(" · ");
}

function lotRowFacts(lot: Lot): { primary: string; secondary: string } {
  const origin = [lot.region, lot.zone, lot.woreda].filter(Boolean).join(", ");
  const primary = [
    coffeeFormLabel(lot.form),
    lot.grade,
    lot.cropYear,
  ]
    .filter(Boolean)
    .join(" · ");
  const secondary = [
    origin || null,
    lot.quantity != null && lot.quantity !== ""
      ? `${formatQty(lot.quantity)} kg on lot`
      : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return { primary, secondary };
}

async function uploadPendingQualityFiles(
  purchase: Purchase,
  formLines: LineRow[]
) {
  const serverLines = purchase.lines ?? [];
  const usedIds = new Set<string>();

  for (const formLine of formLines) {
    if (!formLine.qualityFile || !formLine.itemId) continue;
    const match =
      serverLines.find(
        (l) =>
          l.id &&
          !usedIds.has(l.id) &&
          productItemId(l) === formLine.itemId &&
          (formLine.lotId
            ? l.lotId === formLine.lotId
            : !l.lotId)
      ) ??
      serverLines.find(
        (l) =>
          l.id &&
          !usedIds.has(l.id) &&
          productItemId(l) === formLine.itemId
      );
    if (!match?.id) continue;
    usedIds.add(match.id);

    const form = new FormData();
    form.append("file", formLine.qualityFile);
    appendQualityFormData(form, formLine.quality);
    await api(`/purchases/${purchase.id}/lines/${match.id}/quality`, {
      method: "PUT",
      body: form,
    });
  }
}

async function saveWarehouseScores(formLines: LineRow[]) {
  await Promise.all(
    formLines.flatMap((line) => {
      if (!line.lotId) return [];
      const body = warehousePayload(line.warehouse ?? emptyWarehouse());
      if (!body) return [];
      return [api(`/lots/${line.lotId}`, { method: "PATCH", body })];
    })
  );
}

export function PurchaseForm({ purchase }: { purchase?: Purchase }) {
  const router = useRouter();
  const isEdit = !!purchase?.id;
  const notesOnly = isEdit && purchaseNotesOnly(purchase);

  const [supplierId, setSupplierId] = useState(purchase?.supplierId ?? "");
  const [locationId, setLocationId] = useState(purchase?.locationId ?? "");
  const initialPayment = splitPaymentMethod(
    purchase?.paymentMethod,
    purchase?.bankAccount?.accountType
  );
  const [paymentTender, setPaymentTender] = useState<PaymentTender>(
    initialPayment.tender
  );
  const [paymentMode, setPaymentMode] = useState<PaymentMode>(
    initialPayment.mode
  );
  const paymentMethod = composePaymentMethod(paymentTender, paymentMode);
  const [purchaseType, setPurchaseType] = useState<PurchaseType | "">(
    purchase?.purchaseType ?? ""
  );
  const [bankAccountId, setBankAccountId] = useState(
    purchase?.bankAccountId ?? ""
  );
  const [amountPaid, setAmountPaid] = useState(() => {
    if (purchase?.paymentMethod === "PARTIAL" && purchase.paidAmount) {
      return String(Number(purchase.paidAmount));
    }
    return "";
  });
  const [creditDueDate, setCreditDueDate] = useState(
    purchase?.creditDueDate?.slice(0, 10) ??
      purchase?.credit?.dueDate?.slice(0, 10) ??
      purchase?.supplierCredit?.dueDate?.slice(0, 10) ??
      ""
  );
  const [notes, setNotes] = useState(purchase?.notes ?? "");
  const [lines, setLines] = useState<LineRow[]>(() =>
    purchase ? linesFromPurchase(purchase) : [emptyLine()]
  );
  const [saving, setSaving] = useState(false);

  const {
    data: suppliers,
    loading: suppliersLoading,
    reload: reloadSuppliers,
    setData: setSuppliers,
  } = useFetch(() => fetchSuppliers(), []);
  const { data: locations, loading: locationsLoading } = useLocations();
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

  const {
    data: stock,
  } = useFetch(
    () =>
      locationId
        ? fetchInventoryForLocation(locationId)
        : Promise.resolve([]),
    [locationId]
  );

  const {
    data: lots,
    loading: lotsLoading,
    reload: reloadLots,
    setData: setLots,
  } = useFetch(
    () =>
      locationId
        ? apiList<Lot>(
            buildLotsListPath({ locationId, status: "ACTIVE" }, 1, 100)
          )
        : Promise.resolve([]),
    [locationId]
  );

  const stockItems = stock ?? [];
  const itemMap = buildItemOptionMap(
    stockItems,
    [...lines, ...(purchase?.lines ?? [])]
  );
  const itemOptions = itemOptionsFromMap(itemMap);
  const lotList = lots ?? [];
  const purchasableLots = useMemo(
    () =>
      lotList.filter(
        (lot) =>
          !isProcessedCoffeeProduct({
            form: lot.form,
            processMethod: lot.processMethod,
            sku: lot.item?.sku,
            itemType: lot.item?.itemType,
          })
      ),
    [lotList]
  );
  const coffeeCatalog = useMemo(() => {
    const map = new Map<string, { id: string; label: string }>();
    for (const option of itemOptions) {
      if (!isCoffeeSku(option.item.sku)) continue;
      if (
        isProcessedCoffeeProduct({
          sku: option.item.sku,
          itemType: option.item.itemType,
        })
      ) {
        continue;
      }
      map.set(option.itemId, { id: option.itemId, label: option.label });
    }
    for (const lot of purchasableLots) {
      const id = lot.itemId ?? lot.item?.id;
      if (!id || map.has(id)) continue;
      if (lot.item?.sku && !isCoffeeSku(lot.item.sku)) continue;
      const label = lot.item?.sku
        ? `${lot.item.description} (${lot.item.sku})`
        : (lot.item?.description ?? lot.code);
      map.set(id, { id, label });
    }
    return [...map.values()];
  }, [itemOptions, purchasableLots]);

  const supplierOptions = partySelectOptions(
    suppliers ?? [],
    supplierId,
    purchase?.supplier
  );

  const purchaseTotal = useMemo(
    () => lines.reduce((sum, row) => sum + lineTotal(row), 0),
    [lines]
  );

  const paidPreview = useMemo(() => {
    if (paymentMethod === "CREDIT") return 0;
    if (paymentMethod === "CASH" || paymentMethod === "BANK") {
      return purchaseTotal;
    }
    const paid = parseFloat(amountPaid);
    return Number.isNaN(paid) ? 0 : paid;
  }, [paymentMethod, purchaseTotal, amountPaid]);

  const creditPreview = Math.max(0, purchaseTotal - paidPreview);

  const dataLoading =
    (suppliers === null && suppliersLoading) ||
    (locations === null && locationsLoading) ||
    (banks === null && banksLoading);

  function onSupplierCreated(supplier: Supplier) {
    setSuppliers((prev) => [...(prev ?? []), supplier]);
    setSupplierId(supplier.id);
    reloadSuppliers();
  }

  function onLotCreated(lot: Lot) {
    setLots((prev) => {
      const list = prev ?? [];
      if (list.some((l) => l.id === lot.id)) return list;
      return [...list, lot];
    });
    reloadLots();
    const itemId = lot.itemId ?? lot.item?.id ?? "";
    const item =
      lot.item ??
      (itemId
        ? { id: itemId, description: lot.code, sku: undefined }
        : undefined);
    const patch: Partial<LineRow> = {
      lotId: lot.id,
      lot,
      itemId,
      item,
      warehouse: warehouseFromSources(lot),
      quality: emptyQuality(),
    };
    setLines((prev) => {
      const idx = prev.findIndex((row) => !row.lotId);
      if (idx >= 0 && idx < prev.length) {
        return prev.map((row, i) => (i === idx ? { ...row, ...patch } : row));
      }
      return [...prev, { ...emptyLine(), ...patch }];
    });
  }

  function applyLot(lineIndex: number, lot: Lot | null) {
    if (!lot) {
      updateLine(lineIndex, {
        lotId: null,
        lot: null,
        itemId: "",
        item: undefined,
        quality: emptyQuality(),
        warehouse: emptyWarehouse(),
        qualityFile: null,
      });
      return;
    }
    if (!lot.itemId && !lot.item?.id) {
      toast.error(
        `${lot.code} has no coffee product. Create a new lot linked to a product.`
      );
      return;
    }
    const itemId = lot.itemId ?? lot.item?.id ?? "";
    updateLine(lineIndex, {
      lotId: lot.id,
      lot,
      itemId,
      item: lot.item ?? { id: itemId, description: lot.code },
      warehouse: warehouseFromSources(lot),
      quality: {
        ...emptyQuality(),
        testedAt: lot.ectaTestedAt?.slice(0, 10) ?? "",
        grade: lot.ectaGrade ?? "",
      },
    });
  }

  function updateLine(i: number, patch: Partial<LineRow>) {
    setLines((prev) =>
      prev.map((row, idx) => (idx === i ? { ...row, ...patch } : row))
    );
  }

  function updateLineQuality(i: number, patch: Partial<QualityFormState>) {
    setLines((prev) =>
      prev.map((row, idx) =>
        idx === i
          ? { ...row, quality: { ...(row.quality ?? emptyQuality()), ...patch } }
          : row
      )
    );
  }

  function updateLineWarehouse(i: number, patch: Partial<WarehouseScoreState>) {
    setLines((prev) =>
      prev.map((row, idx) =>
        idx === i
          ? {
              ...row,
              warehouse: { ...(row.warehouse ?? emptyWarehouse()), ...patch },
            }
          : row
      )
    );
  }

  function buildBody(
    documentLines: Array<
      DocumentLineBody & { quality?: Record<string, unknown> }
    >
  ): Record<string, unknown> {
    const body: Record<string, unknown> = {
      supplierId,
      locationId,
      purchaseType,
      paymentMethod,
      notes: notes || undefined,
      lines: documentLines,
    };
    if (needsBankAccount(paymentMethod)) {
      body.bankAccountId = resolveBankAccountId(
        paymentMethod,
        banks,
        bankAccountId,
        paymentTender
      );
    }
    if (paymentMethod === "PARTIAL") {
      const paid = parseFloat(amountPaid);
      body.amountPaid = paid;
    }
    if (createsPurchaseCredit(paymentMethod) && creditDueDate) {
      body.creditDueDate = creditDueDate;
    }
    return body;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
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
    if (!notesOnly && purchaseType !== "LOCAL" && purchaseType !== "EXPORT") {
      toast.error("Select Local market or Export");
      return;
    }
    if (paymentMethod === "PARTIAL") {
      const paid = parseFloat(amountPaid);
      if (Number.isNaN(paid) || paid <= 0) {
        toast.error("Enter the amount paid now");
        return;
      }
      if (!(paid < purchaseTotal)) {
        toast.error(
          "Partial payment must be less than the total (use Bank transfer for full payment)"
        );
        return;
      }
    }
    let body: Record<string, unknown>;
    let submitLines: LineRow[] = [];
    if (notesOnly) {
      body = { notes: notes || undefined };
    } else {
      const filled = lines.filter(
        (line) => line.lotId || line.itemId || line.quantity || line.unitPrice
      );
      if (filled.length === 0 || filled.some((line) => !line.lotId || !line.itemId)) {
        toast.error(
          "Select an existing lot at this warehouse, or create a new lot"
        );
        return;
      }
      const nonEmpty = filled;
      submitLines = nonEmpty;
      const parsedLines = parseDocumentLines(nonEmpty);
      if ("error" in parsedLines) {
        toast.error(parsedLines.error);
        return;
      }
      const documentLines = parsedLines.lines.map((line, i) => {
        const src = nonEmpty[i];
        const quality = buildQualityPayload(src.quality);
        const stored = toStoredPurchaseLine(line.quantity, line.unitPrice);
        return {
          ...line,
          quantity: stored.quantityKg,
          unitPrice: stored.pricePerKg,
          ...(src.lotId ? { lotId: src.lotId } : {}),
          ...(quality ? { quality } : {}),
        };
      });
      body = buildBody(documentLines);
    }
    setSaving(true);
    try {
      if (isEdit && purchase) {
        const updated = await api<Purchase>(`/purchases/${purchase.id}`, {
          method: "PATCH",
          body,
        });
        if (!notesOnly) {
          await uploadPendingQualityFiles(updated, submitLines);
          await saveWarehouseScores(submitLines);
        }
        toast.success("Purchase updated");
        router.push(`/purchases/${purchase.id}`);
      } else {
        const created = await api<Purchase>("/purchases", {
          method: "POST",
          body,
        });
        await uploadPendingQualityFiles(created, submitLines);
        await saveWarehouseScores(submitLines);
        toast.success("Purchase recorded");
        requestNotificationsRefresh();
        router.push(`/purchases/${created.id}`);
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

  const cancelHref =
    isEdit && purchase ? `/purchases/${purchase.id}` : "/purchases";

  const lotsDescription = !locationId
    ? "Choose a warehouse to load lots"
    : lotsLoading
      ? "Loading lots…"
      : purchasableLots.length > 0
        ? `${purchasableLots.length} lot${purchasableLots.length === 1 ? "" : "s"} · qty in Farasula (${KG_PER_FARASULA} kg each)`
        : "No lots here yet — create one to continue";

  return (
    <form onSubmit={handleSubmit} className="mx-auto max-w-6xl space-y-1">
      {notesOnly ? (
        <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Supplier credit has additional payments — only notes can be changed.
        </div>
      ) : null}

      <FrappeDocument>
        <div className="grid gap-0 lg:grid-cols-[minmax(280px,0.9fr)_minmax(0,1.4fr)]">
          <FrappeSection
            title="Purchase details"
            description="Supplier, warehouse, and payment"
            className="lg:border-r lg:border-b-0"
          >
            <FrappeFormGrid columns={1}>
              <EntitySelectField
                label="Supplier"
                required={!notesOnly}
                value={supplierId}
                onValueChange={setSupplierId}
                options={supplierOptions}
                searchPlaceholder="Search supplier…"
                listHref="/suppliers"
                listLabel="All suppliers"
                emptyMessage="Create a supplier to continue."
                quickCreate={
                  notesOnly ? undefined : (
                    <QuickSupplierDialog onCreated={onSupplierCreated} />
                  )
                }
                disabled={notesOnly}
                stackedActions
              />
              <EntitySelectField
                label="Warehouse"
                required={!notesOnly}
                value={locationId}
                onValueChange={(id) => {
                  setLocationId(id);
                  setLines((prev) =>
                    prev.map((row) => ({
                      ...row,
                      lotId: null,
                      lot: null,
                    }))
                  );
                }}
                options={(locations ?? []).map((l) => ({
                  id: l.id,
                  label: `${l.name} (${l.type})`,
                }))}
                listHref="/locations"
                listLabel="All locations"
                emptyMessage="No warehouses available. Add one under Locations."
                disabled={notesOnly}
                stackedActions
              />
              <FrappeField label="Market" required={!notesOnly}>
                <SearchSelect
                  value={purchaseType}
                  onValueChange={(v) => setPurchaseType(v as PurchaseType)}
                  options={[...PURCHASE_TYPE_OPTIONS]}
                  placeholder="Local or Export"
                  searchPlaceholder="Local market or Export…"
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
                amountPaidHint="Remaining balance stays as supplier credit"
                creditDueRequired={!notesOnly && paymentMode === "PARTIAL"}
                amountPaidRequired={!notesOnly && paymentMode === "PARTIAL"}
                disabled={notesOnly}
                party="supplier"
              />
            </FrappeFormGrid>
          </FrappeSection>

          <div className="min-w-0">
            {!notesOnly ? (
              <FrappeSection title="Coffee lots" description={lotsDescription}>
                <div className="mb-3 flex justify-end">
                  <QuickLotDialog
                    forPurchase
                    defaultLocationId={locationId || undefined}
                    catalogItems={coffeeCatalog}
                    disabled={!locationId}
                    onCreated={(lot) => onLotCreated(lot)}
                  />
                </div>

                {!locationId ? (
                  <p className="rounded-lg border border-dashed border-[var(--frappe-border)] px-4 py-8 text-center text-sm text-[var(--frappe-text-muted)]">
                    Select a warehouse to see or create lots.
                  </p>
                ) : (
                  <FrappeGridTable
                    columns={[
                      { key: "lot", label: "Lot" },
                      {
                        key: "qty",
                        label: "Qty (Farasula)",
                        className: "w-32",
                      },
                      {
                        key: "rate",
                        label: "Price / Farasula",
                        className: "w-32",
                      },
                      {
                        key: "amount",
                        label: "Amount",
                        className: "w-28 text-right",
                      },
                    ]}
                    onAddRow={() =>
                      setLines((prev) => [...prev, emptyLine()])
                    }
                    addLabel="Add line"
                  >
                    {lines.map((line, i) => {
                      const facts = line.lot ? lotRowFacts(line.lot) : null;
                      const farasula = parseFloat(line.quantity);
                      const price = parseFloat(line.unitPrice);
                      const amount =
                        Number.isFinite(farasula) && Number.isFinite(price)
                          ? farasula * price
                          : 0;
                      const kgLabel = farasulaKgLabel(farasula);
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
                            <SearchSelect
                              value={line.lotId ?? ""}
                              onValueChange={(v) => {
                                const lot =
                                  lotList.find((l) => l.id === v) ?? null;
                                applyLot(i, v ? lot : null);
                              }}
                              options={(() => {
                                const map = new Map(
                                  purchasableLots.map((lot) => [lot.id, lot])
                                );
                                if (line.lot && !map.has(line.lot.id)) {
                                  map.set(line.lot.id, line.lot);
                                }
                                return [...map.values()].map((lot) => ({
                                  value: lot.id,
                                  label: lotOptionLabel(lot),
                                }));
                              })()}
                              placeholder={
                                lotsLoading ? "Loading lots…" : "Select lot…"
                              }
                              searchPlaceholder="Search lots…"
                              emptyMessage="No lots at this warehouse — create one."
                              disabled={lotsLoading}
                              className="h-8 min-w-[11rem]"
                            />
                            {facts?.primary || line.item?.description ? (
                              <p className="mt-1 text-[11px] leading-snug text-[var(--frappe-text-muted)]">
                                {[line.item?.description, facts?.primary]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </p>
                            ) : null}
                          </FrappeGridCell>
                          <FrappeGridCell>
                            <Input
                              type="number"
                              min="0"
                              step="0.001"
                              className="h-8"
                              value={line.quantity}
                              onChange={(e) =>
                                updateLine(i, { quantity: e.target.value })
                              }
                              placeholder="0"
                              required
                            />
                            {kgLabel ? (
                              <p className="mt-1 text-[11px] text-[var(--frappe-text-muted)]">
                                {kgLabel}
                              </p>
                            ) : null}
                          </FrappeGridCell>
                          <FrappeGridCell>
                            <Input
                              type="number"
                              min="0"
                              step="0.01"
                              className="h-8"
                              value={line.unitPrice}
                              onChange={(e) =>
                                updateLine(i, { unitPrice: e.target.value })
                              }
                              placeholder="0.00"
                              required
                            />
                          </FrappeGridCell>
                          <FrappeGridCell className="text-right text-sm font-medium tabular-nums">
                            {line.lotId ? formatMoney(amount) : "—"}
                          </FrappeGridCell>
                        </FrappeGridRow>
                      );
                    })}
                  </FrappeGridTable>
                )}

                {purchaseTotal > 0 ? (
                  <div className="mt-4 flex flex-wrap items-end justify-between gap-3 rounded-lg border border-[var(--frappe-border)] bg-[var(--frappe-section-head)]/60 px-3 py-3">
                    <div className="min-w-0 text-sm text-[var(--frappe-text-muted)]">
                      <span>Paid {formatMoney(paidPreview.toFixed(2))}</span>
                      {creditPreview > 0.009 ? (
                        <>
                          <span className="mx-1.5 text-[var(--frappe-border)]">
                            ·
                          </span>
                          <span>
                            Credit {formatMoney(creditPreview.toFixed(2))}
                          </span>
                        </>
                      ) : null}
                    </div>
                    <div className="text-right">
                      <p className="text-xs text-[var(--frappe-text-muted)]">
                        Total
                      </p>
                      <p className="text-lg font-semibold tabular-nums text-[var(--frappe-text)]">
                        {formatMoney(purchaseTotal.toFixed(2))}
                      </p>
                    </div>
                  </div>
                ) : null}
              </FrappeSection>
            ) : (
              <FrappeSection
                title="Payment"
                description="Settlement for this purchase"
              >
                <FrappeFormGrid columns={1}>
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
                    disabled
                    party="supplier"
                  />
                </FrappeFormGrid>
              </FrappeSection>
            )}
          </div>
        </div>

        {!notesOnly ? (
          <>
            <details className="group border-b border-[var(--frappe-border)]">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 bg-[var(--frappe-section-head)] px-4 py-2.5 [&::-webkit-details-marker]:hidden">
                <div>
                  <h3 className="text-sm font-semibold text-[var(--frappe-text)]">
                    Warehouse scores
                  </h3>
                  <p className="mt-0.5 text-xs text-[var(--frappe-text-muted)]">
                    Optional moisture and cupping (saved on the lot)
                  </p>
                </div>
                <ChevronDownIcon className="size-4 shrink-0 text-[var(--frappe-text-muted)] transition-transform group-open:rotate-180" />
              </summary>
              <div className="p-4">
                {lines.some((line) => line.lotId) ? (
                  lines.map((line, i) => {
                    if (!line.lotId) return null;
                    const scores = line.warehouse ?? emptyWarehouse();
                    return (
                      <div
                        key={`warehouse-${i}`}
                        className="mb-4 rounded-lg border border-[var(--frappe-border)] bg-[var(--frappe-section-head)]/40 p-4 last:mb-0"
                      >
                        <p className="mb-3 text-sm font-medium text-[var(--frappe-text)]">
                          {line.lot?.code ?? "Lot"}
                          {line.item?.description
                            ? ` · ${line.item.description}`
                            : ""}
                        </p>
                        <FrappeFormGrid columns={3}>
                          <FrappeField label="Moisture %">
                            <Input
                              type="number"
                              min="0"
                              step="0.01"
                              value={scores.moisturePercent}
                              onChange={(e) =>
                                updateLineWarehouse(i, {
                                  moisturePercent: e.target.value,
                                })
                              }
                            />
                          </FrappeField>
                          <FrappeField label="Cupping score">
                            <Input
                              type="number"
                              min="0"
                              step="0.01"
                              value={scores.cuppingScore}
                              onChange={(e) =>
                                updateLineWarehouse(i, {
                                  cuppingScore: e.target.value,
                                })
                              }
                            />
                          </FrappeField>
                          <FrappeField label="Screen size">
                            <Input
                              value={scores.screenSize}
                              onChange={(e) =>
                                updateLineWarehouse(i, {
                                  screenSize: e.target.value,
                                })
                              }
                            />
                          </FrappeField>
                          <FrappeField label="Defect count">
                            <Input
                              type="number"
                              min="0"
                              step="1"
                              value={scores.defectCount}
                              onChange={(e) =>
                                updateLineWarehouse(i, {
                                  defectCount: e.target.value,
                                })
                              }
                            />
                          </FrappeField>
                          <FrappeField label="Defect level">
                            <Input
                              value={scores.defectLevel}
                              onChange={(e) =>
                                updateLineWarehouse(i, {
                                  defectLevel: e.target.value,
                                })
                              }
                            />
                          </FrappeField>
                        </FrappeFormGrid>
                      </div>
                    );
                  })
                ) : (
                  <p className="text-sm text-[var(--frappe-text-muted)]">
                    Select a lot first to enter warehouse scores.
                  </p>
                )}
              </div>
            </details>

            <details className="group border-b border-[var(--frappe-border)]">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 bg-[var(--frappe-section-head)] px-4 py-2.5 [&::-webkit-details-marker]:hidden">
                <div>
                  <h3 className="text-sm font-semibold text-[var(--frappe-text)]">
                    ECTA lab result
                  </h3>
                  <p className="mt-0.5 text-xs text-[var(--frappe-text-muted)]">
                    Optional grade and laboratory file
                  </p>
                </div>
                <ChevronDownIcon className="size-4 shrink-0 text-[var(--frappe-text-muted)] transition-transform group-open:rotate-180" />
              </summary>
              <div className="p-4">
                {lines.some((line) => line.lotId) ? (
                  lines.map((line, i) => {
                    if (!line.lotId) return null;
                    const q = line.quality ?? emptyQuality();
                    return (
                      <div
                        key={`quality-${i}`}
                        className="mb-4 rounded-lg border border-[var(--frappe-border)] bg-[var(--frappe-section-head)]/40 p-4 last:mb-0"
                      >
                        <p className="mb-3 text-sm font-medium text-[var(--frappe-text)]">
                          {line.lot?.code ?? "Lot"}
                          {line.item?.description
                            ? ` · ${line.item.description}`
                            : ""}
                        </p>
                        <FrappeFormGrid columns={2}>
                          <FrappeField label="Lab name">
                            <Input
                              value={q.labName}
                              onChange={(e) =>
                                updateLineQuality(i, {
                                  labName: e.target.value,
                                })
                              }
                              placeholder="ECTA"
                            />
                          </FrappeField>
                          <FrappeField label="Tested date">
                            <Input
                              type="date"
                              value={q.testedAt}
                              onChange={(e) =>
                                updateLineQuality(i, {
                                  testedAt: e.target.value,
                                })
                              }
                            />
                          </FrappeField>
                          <FrappeField label="Grade">
                            <SearchSelect
                              value={q.grade}
                              onValueChange={(v) =>
                                updateLineQuality(i, { grade: v })
                              }
                              options={COFFEE_GRADE_OPTIONS.map((value) => ({
                                value,
                                label: value,
                              }))}
                              placeholder="Select grade"
                              searchPlaceholder="G1 to G5…"
                            />
                          </FrappeField>
                          <FrappeField label="Lab file">
                            <Input
                              type="file"
                              accept=".pdf,image/*"
                              className="h-9 cursor-pointer text-sm file:mr-3 file:rounded file:border-0 file:bg-[var(--frappe-primary)] file:px-2 file:py-1 file:text-xs file:text-white"
                              onChange={(e) => {
                                const file = e.target.files?.[0] ?? null;
                                updateLine(i, { qualityFile: file });
                              }}
                            />
                            {line.qualityFile ? (
                              <p className="mt-1 text-xs text-[var(--frappe-text-muted)]">
                                {line.qualityFile.name}
                              </p>
                            ) : null}
                          </FrappeField>
                        </FrappeFormGrid>
                      </div>
                    );
                  })
                ) : (
                  <p className="text-sm text-[var(--frappe-text-muted)]">
                    Select a lot first to attach an ECTA result.
                  </p>
                )}
              </div>
            </details>
          </>
        ) : null}

        <FrappeSection title="Notes" description="Optional reference">
          <FrappeField label="Notes" fullWidth>
            <Input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional reference"
            />
          </FrappeField>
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
              "Record purchase"
            )}
          </FrappeButtonPrimary>
        </div>
      </div>
    </form>
  );
}
