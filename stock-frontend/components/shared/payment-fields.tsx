"use client";

import { EntitySelectField } from "@/components/shared/entity-select-field";
import { SearchSelect } from "@/components/shared/search-select";
import { FrappeField } from "@/components/frappe";
import { Input } from "@/components/ui/input";
import { bankAccountSelectOptions } from "@/lib/bank-accounts";
import {
  PAYMENT_MODE_OPTIONS,
  PAYMENT_TENDER_OPTIONS,
  showsBankAccountField,
  type PaymentMode,
  type PaymentTender,
} from "@/lib/payment-fields";
import type { BankAccount } from "@/lib/types";

export function PaymentFields({
  tender,
  mode,
  onTenderChange,
  onModeChange,
  bankAccountId,
  onBankAccountChange,
  banks,
  banksLoading,
  creditDueDate,
  onCreditDueDateChange,
  amountPaid,
  onAmountPaidChange,
  amountPaidHint = "The rest stays on credit",
  creditDueLabel = "Credit due date",
  creditDueRequired,
  amountPaidRequired,
  disabled,
  party = "customer",
  allowedModes = ["FULL", "PARTIAL", "CREDIT"],
  showCreditDueFields = true,
}: {
  tender: PaymentTender;
  mode: PaymentMode;
  onTenderChange: (tender: PaymentTender) => void;
  onModeChange: (mode: PaymentMode) => void;
  bankAccountId: string;
  onBankAccountChange: (id: string) => void;
  banks: BankAccount[] | null | undefined;
  banksLoading?: boolean;
  creditDueDate?: string;
  onCreditDueDateChange?: (value: string) => void;
  amountPaid?: string;
  onAmountPaidChange?: (value: string) => void;
  amountPaidHint?: string;
  creditDueLabel?: string;
  creditDueRequired?: boolean;
  amountPaidRequired?: boolean;
  disabled?: boolean;
  party?: "customer" | "supplier";
  allowedModes?: PaymentMode[];
  showCreditDueFields?: boolean;
}) {
  const modeOptions = PAYMENT_MODE_OPTIONS.filter((o) =>
    allowedModes.includes(o.value as PaymentMode)
  );
  const showTender = mode !== "CREDIT";
  const showBank = showsBankAccountField(tender, mode);
  const showCreditDue =
    showCreditDueFields &&
    (mode === "CREDIT" || mode === "PARTIAL") &&
    onCreditDueDateChange != null;
  const showAmountPaid = mode === "PARTIAL" && onAmountPaidChange != null;

  return (
    <>
      <FrappeField label="Payment mode" required={!disabled}>
        <SearchSelect
          value={mode}
          onValueChange={(v) => onModeChange(v as PaymentMode)}
          options={modeOptions}
          searchPlaceholder="Search payment mode…"
          disabled={disabled}
        />
      </FrappeField>

      {showTender ? (
        <FrappeField label="Payment method" required={!disabled}>
          <SearchSelect
            value={tender}
            onValueChange={(v) => onTenderChange(v as PaymentTender)}
            options={PAYMENT_TENDER_OPTIONS}
            searchPlaceholder="Cash or bank…"
            disabled={disabled}
          />
        </FrappeField>
      ) : null}

      {showBank ? (
        <EntitySelectField
          label="Bank account"
          required={!disabled}
          value={bankAccountId}
          onValueChange={onBankAccountChange}
          options={bankAccountSelectOptions(banks ?? [], bankAccountId)}
          emptyMessage="No bank account available. Add one under Bank."
          disabled={disabled}
          loading={banksLoading}
        />
      ) : null}

      {showAmountPaid ? (
        <FrappeField
          label="Amount paid"
          required={amountPaidRequired ?? !disabled}
          hint={amountPaidHint}
        >
          <Input
            type="number"
            min="0.01"
            step="0.01"
            value={amountPaid ?? ""}
            onChange={(e) => onAmountPaidChange?.(e.target.value)}
            placeholder="0.00"
            disabled={disabled}
            required={amountPaidRequired ?? !disabled}
          />
        </FrappeField>
      ) : null}

      {showCreditDue ? (
        <FrappeField
          label={
            mode === "PARTIAL" ? "Remaining credit due date" : creditDueLabel
          }
          required={creditDueRequired}
        >
          <Input
            type="date"
            value={creditDueDate ?? ""}
            onChange={(e) => onCreditDueDateChange?.(e.target.value)}
            disabled={disabled}
            required={creditDueRequired}
          />
        </FrappeField>
      ) : null}
    </>
  );
}
