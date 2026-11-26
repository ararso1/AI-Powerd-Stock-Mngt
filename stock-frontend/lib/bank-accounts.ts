import type { BankAccount, BankAccountType, PaymentMethod } from "@/lib/types";

export interface BankAccountFormValues {
  name: string;
  accountType: BankAccountType;
  bankName: string;
  accountHolderName: string;
  accountNumber: string;
  balance: string;
  isActive: boolean;
}

export const emptyBankAccountForm = (
  accountType: BankAccountType = "BANK"
): BankAccountFormValues => ({
  name: "",
  accountType,
  bankName: "",
  accountHolderName: "",
  accountNumber: "",
  balance: "",
  isActive: true,
});

export function bankAccountFormFromRecord(
  account: BankAccount
): BankAccountFormValues {
  return {
    name: account.name,
    accountType: account.accountType ?? "BANK",
    bankName: account.bankName ?? "",
    accountHolderName: account.accountHolderName ?? "",
    accountNumber: account.accountNumber ?? "",
    balance: "",
    isActive: account.isActive !== false,
  };
}

export function formatBankAccountLabel(account: BankAccount): string {
  const name = account.name?.trim();
  const bank = account.bankName?.trim();
  if (bank && name && bank.toLowerCase() !== name.toLowerCase()) {
    return `${name} — ${bank}`;
  }
  return name || bank || "Account";
}

export function bankAccountTypeForPayment(
  method: PaymentMethod,
  tender?: "CASH" | "BANK"
): BankAccountType | null {
  if (method === "CREDIT") return null;
  if (method === "CASH") return "CASH";
  if (method === "BANK") return "BANK";
  if (method === "PARTIAL") return tender === "CASH" ? "CASH" : "BANK";
  return null;
}

export function bankAccountsUrl(type?: BankAccountType | null): string {
  if (type) return `/banks/accounts?type=${type}`;
  return "/banks/accounts";
}

/** Active accounts for dropdowns; keeps selected account visible when editing. */
export function bankAccountsForSelect(
  accounts: BankAccount[],
  selectedId?: string
): BankAccount[] {
  const active = accounts.filter((a) => a.isActive !== false);
  if (selectedId && !active.some((a) => a.id === selectedId)) {
    const current = accounts.find((a) => a.id === selectedId);
    if (current) return [...active, current];
  }
  return active;
}

export function bankAccountSelectOptions(
  accounts: BankAccount[],
  selectedId?: string
): { id: string; label: string }[] {
  return bankAccountsForSelect(accounts, selectedId).map((b) => ({
    id: b.id,
    label: formatBankAccountLabel(b),
  }));
}

export function resolveBankAccountId(
  method: PaymentMethod,
  accounts: BankAccount[] | null | undefined,
  selectedId: string,
  tender?: "CASH" | "BANK"
): string | undefined {
  if (method === "CREDIT") return undefined;
  const list = bankAccountsForSelect(accounts ?? [], selectedId);
  if (selectedId && list.some((a) => a.id === selectedId)) return selectedId;
  const autoCash =
    method === "CASH" || (method === "PARTIAL" && tender === "CASH");
  if (autoCash && list.length > 0) return list[0].id;
  return selectedId || undefined;
}

/** @deprecated Prefer showsBankAccountField(tender, mode) from payment-fields. */
export function showsPaymentAccountPicker(
  method: PaymentMethod,
  accounts: BankAccount[] | null | undefined
): boolean {
  if (method === "BANK" || method === "PARTIAL") return true;
  if (method === "CASH") return (accounts?.length ?? 0) > 1;
  return false;
}

export function paymentAccountFieldLabel(method: PaymentMethod): string {
  if (method === "CASH") return "Cash till";
  return "Bank account";
}

export function buildBankAccountBody(
  values: BankAccountFormValues,
  mode: "create" | "edit"
): Record<string, unknown> {
  const body: Record<string, unknown> = {
    name: values.name.trim(),
  };
  if (mode === "create") {
    // Banks module defaults to BANK; cash tills still pass accountType CASH.
    body.accountType = values.accountType || "BANK";
  }
  if (values.accountType !== "CASH" && values.bankName.trim()) {
    body.bankName = values.bankName.trim();
  }
  if (values.accountType !== "CASH" && values.accountHolderName.trim()) {
    body.accountHolderName = values.accountHolderName.trim();
  }
  if (values.accountType !== "CASH" && values.accountNumber.trim()) {
    body.accountNumber = values.accountNumber.trim();
  }
  if (mode === "create" && values.balance.trim()) {
    const balance = parseFloat(values.balance);
    if (!Number.isNaN(balance)) body.balance = balance;
  }
  if (mode === "edit") {
    body.isActive = values.isActive;
    if (values.bankName.trim()) body.bankName = values.bankName.trim();
    else body.bankName = null;
    if (values.accountHolderName.trim()) {
      body.accountHolderName = values.accountHolderName.trim();
    } else {
      body.accountHolderName = null;
    }
    if (values.accountNumber.trim()) {
      body.accountNumber = values.accountNumber.trim();
    } else {
      body.accountNumber = null;
    }
  }
  return body;
}
