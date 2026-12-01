"use client";

import { useState } from "react";
import { SearchSelect } from "@/components/shared/search-select";
import { AppShell } from "@/components/app-shell";
import { DataCardTable } from "@/components/shared/data-card-table";
import { PageLoading } from "@/components/shared/page-loading";
import { PermissionGate } from "@/components/permission-gate";
import { FrappeFilterBar, FrappeListToolbar } from "@/components/frappe";
import { DateRangeFilter } from "@/components/shared/date-range-filter";
import { ListSearchField } from "@/components/shared/list-search-field";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { EntitySelectField } from "@/components/shared/entity-select-field";
import { QuickExpenseCategoryDialog } from "@/components/expenses/quick-expense-category-dialog";
import { QuickBankAccountDialog } from "@/components/banks/quick-bank-account-dialog";
import { FrappeButtonPrimary, FrappeButtonSecondary } from "@/components/frappe";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import {
  FormDialogChrome,
  formDialogContentClassName,
} from "@/components/shared/form-dialog-shell";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, apiBlob } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { apiList } from "@/lib/list-response";
import { buildExpensesListPath } from "@/lib/list-query";
import {
  deleteActionLabel,
  deleteConfirmDescription,
  isSuperAdmin,
} from "@/lib/permissions";
import {
  bankAccountSelectOptions,
  bankAccountsUrl,
  resolveBankAccountId,
} from "@/lib/bank-accounts";
import {
  bankAccountValidationError,
  onPaymentMethodChange,
  useAutoPaymentAccount,
} from "@/hooks/use-payment-bank-account";
import { formatMoney, formatDate, errorMessage } from "@/lib/format";
import type {
  BankAccount,
  Expense,
  ExpenseCategory,
  ExpenseListTotals,
  PaymentMethod,
} from "@/lib/types";
import { ListPageTotals } from "@/components/shared/list-page-totals";
import { useFetch } from "@/hooks/use-fetch";
import { usePaginatedList } from "@/hooks/use-paginated-list";
import { toast } from "sonner";
import { PencilIcon, PlusIcon, Trash2Icon } from "lucide-react";

export default function ExpensesPage() {
  const [search, setSearch] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [coffeeMarket, setCoffeeMarket] = useState<
    "" | "LOCAL" | "EXPORT" | "NONE"
  >("");
  const debouncedSearch = useDebouncedValue(search);
  const { rows, meta, totals, setPage, setLimit, loading, reload } =
    usePaginatedList<Expense, ExpenseListTotals>(
      (page, limit) =>
        buildExpensesListPath(
          {
            from: from || undefined,
            to: to || undefined,
            search: debouncedSearch || undefined,
            coffeeMarket: coffeeMarket || undefined,
          },
          page,
          limit
        ),
      [from, to, debouncedSearch, coffeeMarket]
    );

  return (
    <AppShell
      title="Expenses"
      actions={
        <PermissionGate permission="expense.write">
          <ExpenseDialog onSuccess={reload} />
        </PermissionGate>
      }
    >
      <PermissionGate
        permission="expense.read"
        fallback={
          <p className="rounded-md border border-[var(--csolve-border)] bg-[var(--csolve-parchment)] px-4 py-3 text-sm text-[var(--csolve-text-muted)]">
            You do not have permission to view expenses.
          </p>
        }
      >
        <FrappeFilterBar>
          <ListSearchField
            value={search}
            onChange={setSearch}
            placeholder="Search expenses..."
          />
          <DateRangeFilter
            from={from}
            to={to}
            onFromChange={setFrom}
            onToChange={setTo}
          />
          <div className="grid w-full min-w-0 max-w-full gap-2 sm:w-auto sm:min-w-[220px]">
            <Label className="text-sm text-[var(--frappe-text-muted)]">
              Coffee
            </Label>
            <SearchSelect
              value={coffeeMarket}
              onValueChange={(value) =>
                setCoffeeMarket(value as "" | "LOCAL" | "EXPORT" | "NONE")
              }
              options={COFFEE_MARKET_FILTER_OPTIONS}
              placeholder="All expenses"
              searchPlaceholder="Search…"
            />
          </div>
        </FrappeFilterBar>
        <FrappeListToolbar>
          <span className="text-[var(--frappe-text-muted)]">
            {meta.total} expense{meta.total === 1 ? "" : "s"}
          </span>
          {totals ? (
            <ListPageTotals
              items={[
                { label: "Total amount", value: formatMoney(totals.amount) },
              ]}
            />
          ) : null}
        </FrappeListToolbar>
        {loading ? (
          <PageLoading />
        ) : (
          <DataCardTable
            rows={rows}
            emptyTitle="No expenses"
            pagination={{
              meta,
              onPageChange: setPage,
              onLimitChange: setLimit,
              disabled: loading,
            }}
            columns={[
              {
                key: "date",
                header: "Date",
                cell: (r) => formatDate(r.expenseDate),
              },
              {
                key: "category",
                header: "Category",
                cell: (r) => r.category?.name ?? "—",
              },
              {
                key: "desc",
                header: "Description",
                cell: (r) => r.description ?? "—",
              },
              {
                key: "coffee",
                header: "Coffee",
                cell: (r) => (
                  <CoffeeMarketCell expense={r} onSuccess={reload} />
                ),
              },
              {
                key: "amount",
                header: "Amount",
                className: "text-right",
                cell: (r) => formatMoney(r.amount),
              },
              {
                key: "payment",
                header: "Paid by",
                cell: (r) =>
                  r.paymentMethod === "CASH"
                    ? "Cash"
                    : r.bankAccount?.name
                      ? `Transfer · ${r.bankAccount.name}`
                      : "Transfer",
              },
              {
                key: "receipt",
                header: "Receipt",
                cell: (r) =>
                  r.receiptOriginalName ? (
                    <ReceiptLink id={r.id} name={r.receiptOriginalName} />
                  ) : (
                    "—"
                  ),
              },
              {
                key: "actions",
                header: "",
                className: "w-24 text-right",
                cell: (r) => (
                  <PermissionGate permission="expense.write">
                    <div className="inline-flex items-center justify-end gap-0.5">
                      <ExpenseDialog expense={r} onSuccess={reload} />
                      <DeleteExpenseButton
                        expense={r}
                        onSuccess={reload}
                      />
                    </div>
                  </PermissionGate>
                ),
              },
            ]}
          />
        )}
      </PermissionGate>
    </AppShell>
  );
}

function DeleteExpenseButton({
  expense,
  onSuccess,
}: {
  expense: Expense;
  onSuccess: () => void;
}) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const hard = isSuperAdmin(user);

  async function handleDelete() {
    setDeleting(true);
    try {
      await api(`/expenses/${expense.id}`, { method: "DELETE" });
      toast.success(
        hard ? "Expense permanently deleted" : "Expense deactivated"
      );
      setOpen(false);
      onSuccess();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setDeleting(false);
    }
  }

  const label =
    expense.category?.name ||
    expense.description?.trim() ||
    formatMoney(expense.amount);

  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-8 text-destructive"
        >
          <Trash2Icon className="size-4" />
          <span className="sr-only">{deleteActionLabel(user)}</span>
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{deleteActionLabel(user)} expense?</AlertDialogTitle>
          <AlertDialogDescription>
            “{label}”. Bank/cash will be reversed.{" "}
            {deleteConfirmDescription(user, "This expense")}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={deleting}
            onClick={(event) => {
              event.preventDefault();
              void handleDelete();
            }}
          >
            {deleting ? "Deleting…" : deleteActionLabel(user)}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

const EXPENSE_PAYMENT_OPTIONS = [
  { value: "CASH", label: "Cash" },
  { value: "BANK", label: "Transfer" },
];

const COFFEE_MARKET_OPTIONS = [
  { value: "", label: "Unassigned" },
  { value: "LOCAL", label: "Local Market Coffee" },
  { value: "EXPORT", label: "Export Coffee" },
];

const COFFEE_MARKET_FILTER_OPTIONS = [
  { value: "", label: "All expenses" },
  { value: "LOCAL", label: "Local Market Coffee" },
  { value: "EXPORT", label: "Export Coffee" },
  { value: "NONE", label: "Unassigned" },
];

function coffeeMarketLabel(value?: string | null) {
  if (value === "LOCAL") return "Local Market Coffee";
  if (value === "EXPORT") return "Export Coffee";
  return "Unassigned";
}

function CoffeeMarketCell({
  expense,
  onSuccess,
}: {
  expense: Expense;
  onSuccess: () => void;
}) {
  const [saving, setSaving] = useState(false);

  async function change(value: string) {
    const next = value === "" ? null : value;
    if ((expense.coffeeMarket ?? null) === next) return;
    setSaving(true);
    try {
      await api(`/expenses/${expense.id}`, {
        method: "PATCH",
        body: { coffeeMarket: next },
      });
      onSuccess();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <PermissionGate
      permission="expense.write"
      fallback={
        <span className="text-sm">{coffeeMarketLabel(expense.coffeeMarket)}</span>
      }
    >
      <SearchSelect
        value={expense.coffeeMarket ?? ""}
        onValueChange={(value) => void change(value)}
        options={COFFEE_MARKET_OPTIONS}
        placeholder="Unassigned"
        searchPlaceholder="Search…"
        disabled={saving}
        className="w-full max-w-full sm:min-w-[180px] sm:w-auto"
      />
    </PermissionGate>
  );
}

function ExpenseDialog({
  onSuccess,
  expense,
}: {
  onSuccess: () => void;
  expense?: Expense;
}) {
  const isEdit = Boolean(expense);
  const [open, setOpen] = useState(false);
  const [categoryId, setCategoryId] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("CASH");
  const [bankAccountId, setBankAccountId] = useState("");
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [expenseDate, setExpenseDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [receipt, setReceipt] = useState<File | null>(null);
  const [coffeeMarket, setCoffeeMarket] = useState("");
  const [saving, setSaving] = useState(false);

  const accountType = paymentMethod === "CASH" ? "CASH" : "BANK";
  const {
    data: categories,
    reload: reloadCategories,
    setData: setCategories,
  } = useFetch(() => api<ExpenseCategory[]>("/expenses/categories"), []);
  const {
    data: banks,
    loading: banksLoading,
    reload: reloadBanks,
    setData: setBanks,
  } = useFetch(
    () => apiList<BankAccount>(bankAccountsUrl(accountType)),
    [accountType]
  );

  useAutoPaymentAccount(
    paymentMethod,
    banks,
    bankAccountId,
    setBankAccountId
  );

  const showAccountList =
    paymentMethod === "BANK" || (banks?.length ?? 0) !== 1;

  function resetFromExpense(row?: Expense) {
    if (row) {
      setCategoryId(row.categoryId);
      setPaymentMethod(
        (row.paymentMethod === "BANK" ? "BANK" : "CASH") as PaymentMethod
      );
      setBankAccountId(row.bankAccountId);
      setAmount(row.amount);
      setDescription(row.description ?? "");
      setExpenseDate(row.expenseDate.slice(0, 10));
      setCoffeeMarket(row.coffeeMarket ?? "");
      setReceipt(null);
      return;
    }
    setCategoryId("");
    setPaymentMethod("CASH");
    setBankAccountId("");
    setAmount("");
    setDescription("");
    setExpenseDate(new Date().toISOString().slice(0, 10));
    setReceipt(null);
    setCoffeeMarket("");
  }

  function onCategoryCreated(category: ExpenseCategory) {
    setCategories((prev) => [...(prev ?? []), category]);
    setCategoryId(category.id);
    reloadCategories();
  }

  function onBankCreated(account: BankAccount) {
    setBanks((prev) => [...(prev ?? []), account]);
    setBankAccountId(account.id);
    reloadBanks();
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!categoryId) {
      toast.error("Category is required");
      return;
    }
    const resolvedBankId = resolveBankAccountId(
      paymentMethod,
      banks,
      bankAccountId
    );
    const bankError = bankAccountValidationError(
      paymentMethod,
      banks,
      resolvedBankId
    );
    if (bankError || !resolvedBankId) {
      toast.error(bankError ?? "Select an account");
      return;
    }
    const parsedAmount = parseFloat(amount);
    if (!Number.isFinite(parsedAmount) || parsedAmount < 0.01) {
      toast.error("Amount must be greater than 0");
      return;
    }
    setSaving(true);
    try {
      if (isEdit && expense) {
        await api(`/expenses/${expense.id}`, {
          method: "PATCH",
          body: {
            categoryId,
            paymentMethod,
            bankAccountId: resolvedBankId,
            amount: parsedAmount,
            expenseDate,
            description: description.trim() || null,
            coffeeMarket: coffeeMarket || null,
          },
        });
        toast.success("Expense updated");
      } else {
        const form = new FormData();
        form.append("categoryId", categoryId);
        form.append("paymentMethod", paymentMethod);
        form.append("bankAccountId", resolvedBankId);
        form.append("amount", amount);
        form.append("expenseDate", expenseDate);
        if (description.trim()) form.append("description", description.trim());
        if (coffeeMarket) form.append("coffeeMarket", coffeeMarket);
        if (receipt) form.append("file", receipt);
        await api("/expenses", { method: "POST", body: form });
        toast.success("Expense recorded");
      }
      setOpen(false);
      resetFromExpense();
      onSuccess();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) resetFromExpense(expense);
      }}
    >
      <DialogTrigger asChild>
        {isEdit ? (
          <Button type="button" variant="ghost" size="icon" className="size-8">
            <PencilIcon className="size-4" />
            <span className="sr-only">Edit</span>
          </Button>
        ) : (
          <Button size="sm">
            <PlusIcon />
            Add expense
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className={formDialogContentClassName}>
        <FormDialogChrome
          title={isEdit ? "Edit expense" : "Record expense"}
          asForm
          onSubmit={(event) => void handleSubmit(event)}
          bodyClassName="space-y-4 p-4"
          footer={
            <>
              <FrappeButtonSecondary
                type="button"
                onClick={() => setOpen(false)}
              >
                Cancel
              </FrappeButtonSecondary>
              <FrappeButtonPrimary type="submit" disabled={saving}>
                {saving ? "Saving…" : "Save"}
              </FrappeButtonPrimary>
            </>
          }
        >
          <EntitySelectField
            label="Category"
            required
            value={categoryId}
            onValueChange={setCategoryId}
            options={(categories ?? []).map((c) => ({
              id: c.id,
              label: c.name,
            }))}
            listHref="/expenses"
            listLabel="Manage categories"
            emptyMessage="Create an expense category first."
            quickCreate={
              <QuickExpenseCategoryDialog onCreated={onCategoryCreated} />
            }
          />
          <div className="grid gap-2">
            <Label>Payment</Label>
            <SearchSelect
              value={paymentMethod}
              onValueChange={(value) =>
                onPaymentMethodChange(
                  value as PaymentMethod,
                  setPaymentMethod,
                  setBankAccountId
                )
              }
              options={EXPENSE_PAYMENT_OPTIONS}
              placeholder="Select payment"
              searchPlaceholder="Search…"
            />
          </div>
          {showAccountList ? (
            <EntitySelectField
              label={paymentMethod === "CASH" ? "Cash till" : "Bank account"}
              required
              value={bankAccountId}
              onValueChange={setBankAccountId}
              options={bankAccountSelectOptions(banks ?? [], bankAccountId)}
              listHref="/banks"
              listLabel="All accounts"
              emptyMessage={
                paymentMethod === "CASH"
                  ? "Create a cash till under Bank."
                  : "Create a bank account to transfer from."
              }
              quickCreate={
                <QuickBankAccountDialog
                  defaultAccountType={accountType}
                  onCreated={onBankCreated}
                />
              }
              loading={banksLoading}
            />
          ) : null}
          <div className="grid gap-2">
            <Label>Amount</Label>
            <Input
              type="number"
              step="any"
              min="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              required
            />
          </div>
          <div className="grid gap-2">
            <Label>Date</Label>
            <Input
              type="date"
              value={expenseDate}
              onChange={(e) => setExpenseDate(e.target.value)}
              required
            />
          </div>
          <div className="grid gap-2">
            <Label>Coffee</Label>
            <SearchSelect
              value={coffeeMarket}
              onValueChange={setCoffeeMarket}
              options={COFFEE_MARKET_OPTIONS}
              placeholder="Unassigned"
              searchPlaceholder="Search…"
            />
            <p className="text-xs text-[var(--frappe-text-muted)]">
              Optional. Leave unassigned when the expense is not for a
              specific coffee market.
            </p>
          </div>
          <div className="grid gap-2">
            <Label>Description</Label>
            <Input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
          {isEdit ? (
            expense?.receiptOriginalName ? (
              <p className="text-xs text-[var(--frappe-text-muted)]">
                Receipt on file: {expense.receiptOriginalName}
              </p>
            ) : null
          ) : (
            <div className="grid gap-2">
              <Label htmlFor="expense-receipt">Receipt (optional)</Label>
              <Input
                id="expense-receipt"
                type="file"
                accept="image/jpeg,image/png,image/webp,application/pdf"
                onChange={(e) => setReceipt(e.target.files?.[0] ?? null)}
              />
              <p className="text-xs text-[var(--frappe-text-muted)]">
                JPEG, PNG, WebP, or PDF, up to 10MB.
              </p>
            </div>
          )}
        </FormDialogChrome>
      </DialogContent>
    </Dialog>
  );
}

function ReceiptLink({ id, name }: { id: string; name: string }) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      disabled={busy}
      className="text-xs font-medium text-[var(--frappe-primary)] hover:underline disabled:opacity-50"
      onClick={() => {
        setBusy(true);
        void apiBlob(`/expenses/${id}/receipt`)
          .then(({ blob }) => {
            const url = URL.createObjectURL(blob);
            window.open(url, "_blank", "noopener,noreferrer");
            setTimeout(() => URL.revokeObjectURL(url), 60_000);
          })
          .catch((err) => toast.error(errorMessage(err)))
          .finally(() => setBusy(false));
      }}
    >
      {busy ? "Opening…" : name}
    </button>
  );
}
