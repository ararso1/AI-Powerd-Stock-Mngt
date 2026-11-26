import type {
  CoffeeForm,
  LotEventType,
  LotQcPhase,
  LotStatus,
  ReceivingDisposition,
} from "@/lib/types";

export const COFFEE_GRADE_OPTIONS = ["G1", "G2", "G3", "G4", "G5"] as const;

export const COFFEE_FORM_OPTIONS: { value: CoffeeForm; label: string }[] = [
  { value: "CHERRY", label: "Cherry" },
  { value: "PARCHMENT", label: "Parchment" },
  { value: "GREEN", label: "Green" },
  { value: "ROASTED", label: "Roasted" },
  { value: "FLOUR", label: "Flour" },
  { value: "PACKAGED", label: "Packaged" },
  { value: "REJECT", label: "Reject" },
];

/** Common Ethiopian coffee process methods for lot create/edit. */
export const COFFEE_PROCESS_OPTIONS = [
  "Washed",
  "Natural",
  "Honey",
  "Semi-washed",
] as const;

/**
 * Ethiopian coffee crop years run across two calendar years (e.g. 2025/26).
 * Season typically starts around October — Oct–Dec count as the new crop year.
 */
export function currentCoffeeCropYear(now = new Date()): string {
  const year = now.getFullYear();
  const startYear = now.getMonth() >= 9 ? year : year - 1;
  return `${startYear}/${String(startYear + 1).slice(-2)}`;
}

/** Selectable crop years: recent past through next season. */
export function coffeeCropYearOptions(
  spanPast = 4,
  spanFuture = 1,
  now = new Date()
): string[] {
  const current = currentCoffeeCropYear(now);
  const startYear = parseInt(current.slice(0, 4), 10);
  const options: string[] = [];
  for (let i = spanPast; i >= -spanFuture; i -= 1) {
    const y = startYear - i;
    options.push(`${y}/${String(y + 1).slice(-2)}`);
  }
  return options;
}

export type LotFormValues = {
  code: string;
  form: CoffeeForm | string;
  grade: string;
  cropYear: string;
  quantity: string;
  locationId: string;
  region: string;
  zone: string;
  woreda: string;
  processMethod: string;
  moisture: string;
  notes: string;
  catalogItemId: string;
  productName: string;
};

export function emptyLotForm(
  options: { forPurchase?: boolean; defaultLocationId?: string; defaultItemId?: string } = {}
): LotFormValues {
  const { forPurchase = false, defaultLocationId, defaultItemId } = options;
  return {
    code: "",
    form: "GREEN",
    grade: "G1",
    cropYear: currentCoffeeCropYear(),
    quantity: forPurchase ? "0" : "100",
    locationId: defaultLocationId || "",
    region: "",
    zone: "",
    woreda: "",
    processMethod: "Washed",
    moisture: "11.5",
    notes: "",
    catalogItemId: defaultItemId ?? "",
    productName: "",
  };
}

export const LOT_STATUS_OPTIONS: { value: LotStatus; label: string }[] = [
  { value: "ACTIVE", label: "Active" },
  { value: "HOLD", label: "Hold" },
  { value: "VOIDED", label: "Voided" },
];

export const LOT_QC_PHASE_OPTIONS: { value: LotQcPhase; label: string }[] = [
  { value: "RECEIVED", label: "Received" },
  { value: "SAMPLE_TESTED", label: "Sample tested" },
  { value: "GRADED", label: "Graded" },
  { value: "ACCEPTED", label: "Accepted" },
  { value: "REJECTED", label: "Rejected" },
  { value: "PROCESSED", label: "Processed" },
  { value: "FINAL_GRADE", label: "Final grade" },
];

export const RECEIVING_DISPOSITION_OPTIONS: {
  value: ReceivingDisposition;
  label: string;
}[] = [
  { value: "ACCEPTED", label: "Fully accepted" },
  { value: "PARTIAL", label: "Partially accepted" },
  { value: "REJECTED", label: "Fully rejected" },
];

export function coffeeFormLabel(form: CoffeeForm | string): string {
  return COFFEE_FORM_OPTIONS.find((o) => o.value === form)?.label ?? form;
}

export function lotStatusLabel(status: LotStatus | string): string {
  return LOT_STATUS_OPTIONS.find((o) => o.value === status)?.label ?? status;
}

export function lotQcPhaseLabel(phase: LotQcPhase | string | undefined): string {
  if (!phase) return "—";
  return LOT_QC_PHASE_OPTIONS.find((o) => o.value === phase)?.label ?? phase;
}

export function receivingDispositionLabel(
  d: ReceivingDisposition | string | undefined
): string {
  if (!d) return "—";
  return (
    RECEIVING_DISPOSITION_OPTIONS.find((o) => o.value === d)?.label ?? d
  );
}

export function lotEventLabel(type: LotEventType | string): string {
  return type
    .split("_")
    .map((w) => w.charAt(0) + w.slice(1).toLowerCase())
    .join(" ");
}
