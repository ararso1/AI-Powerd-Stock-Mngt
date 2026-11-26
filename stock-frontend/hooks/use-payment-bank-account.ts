"use client";

import { useEffect } from "react";
import { needsBankAccount } from "@/lib/document-utils";
import { resolveBankAccountId } from "@/lib/bank-accounts";
import type { PaymentTender } from "@/lib/payment-fields";
import type { BankAccount, PaymentMethod } from "@/lib/types";

/** Auto-select cash till when cash tender applies. */
export function useAutoPaymentAccount(
  paymentMethod: PaymentMethod,
  accounts: BankAccount[] | null | undefined,
  bankAccountId: string,
  setBankAccountId: (id: string) => void,
  tender?: PaymentTender
) {
  useEffect(() => {
    if (!needsBankAccount(paymentMethod) || !accounts?.length) return;
    const useCash =
      paymentMethod === "CASH" ||
      (paymentMethod === "PARTIAL" && tender === "CASH");
    if (!useCash) return;
    const resolved = resolveBankAccountId(
      paymentMethod,
      accounts,
      bankAccountId,
      tender
    );
    if (resolved && bankAccountId !== resolved) {
      setBankAccountId(resolved);
    }
  }, [accounts, paymentMethod, bankAccountId, setBankAccountId, tender]);
}

export function onPaymentMethodChange(
  method: PaymentMethod,
  setPaymentMethod: (m: PaymentMethod) => void,
  setBankAccountId: (id: string) => void
) {
  setPaymentMethod(method);
  setBankAccountId("");
}

export function bankAccountValidationError(
  method: PaymentMethod,
  accounts: BankAccount[] | null | undefined,
  resolvedId: string | undefined,
  tender?: PaymentTender
): string | null {
  if (!needsBankAccount(method)) return null;
  if (resolvedId) return null;
  const useCash =
    method === "CASH" || (method === "PARTIAL" && tender === "CASH");
  if (useCash) {
    if ((accounts?.length ?? 0) === 0) {
      return "No cash till found. Create a CASH account under Bank.";
    }
    return "Select a cash till";
  }
  if ((accounts?.length ?? 0) === 0) {
    return "Create a BANK account under Bank settings.";
  }
  return method === "PARTIAL"
    ? "Select the bank used for the partial payment"
    : "Select a bank account for the transfer";
}
