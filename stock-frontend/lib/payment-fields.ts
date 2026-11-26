import type { BankAccountType, PaymentMethod } from "@/lib/types";
import type { SearchOption } from "@/components/shared/search-select";

/** How money is received/paid when a payment is made. */
export type PaymentTender = "CASH" | "BANK";

/** Whether the document is settled now, later, or both. */
export type PaymentMode = "FULL" | "PARTIAL" | "CREDIT";

export const PAYMENT_TENDER_OPTIONS: SearchOption[] = [
  { value: "CASH", label: "Cash" },
  { value: "BANK", label: "Bank transfer" },
];

export const PAYMENT_MODE_OPTIONS: SearchOption[] = [
  { value: "FULL", label: "Fully paid" },
  { value: "PARTIAL", label: "Partially paid" },
  { value: "CREDIT", label: "Fully credit" },
];

export function composePaymentMethod(
  tender: PaymentTender,
  mode: PaymentMode
): PaymentMethod {
  if (mode === "CREDIT") return "CREDIT";
  if (mode === "PARTIAL") return "PARTIAL";
  return tender;
}

export function splitPaymentMethod(
  method: PaymentMethod | null | undefined,
  accountType?: BankAccountType | null
): { tender: PaymentTender; mode: PaymentMode } {
  if (method === "CREDIT") {
    return { tender: "CASH", mode: "CREDIT" };
  }
  if (method === "PARTIAL") {
    return {
      tender: accountType === "CASH" ? "CASH" : "BANK",
      mode: "PARTIAL",
    };
  }
  if (method === "CASH") {
    return { tender: "CASH", mode: "FULL" };
  }
  return { tender: "BANK", mode: "FULL" };
}

/** Bank account picker is only shown for bank transfer when money moves now. */
export function showsBankAccountField(
  tender: PaymentTender,
  mode: PaymentMode
): boolean {
  return mode !== "CREDIT" && tender === "BANK";
}

/** Cash still needs a till under the hood; UI usually auto-selects it. */
export function needsPaymentAccount(
  tender: PaymentTender,
  mode: PaymentMode
): boolean {
  return mode !== "CREDIT";
}

export function accountTypeForTender(tender: PaymentTender): BankAccountType {
  return tender;
}

export function paymentModeLabel(mode: PaymentMode): string {
  return (
    PAYMENT_MODE_OPTIONS.find((o) => o.value === mode)?.label ?? mode
  );
}

export function paymentTenderLabel(tender: PaymentTender): string {
  return (
    PAYMENT_TENDER_OPTIONS.find((o) => o.value === tender)?.label ?? tender
  );
}
