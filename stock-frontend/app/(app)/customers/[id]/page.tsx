"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { AppShell } from "@/components/app-shell";
import { PageLoading } from "@/components/shared/page-loading";
import { PermissionGate } from "@/components/permission-gate";
import { CustomerDocumentsPanel } from "@/components/customers/customer-documents-panel";
import {
  PartyDetailField,
  PartyDetailGrid,
  PartyProfileCard,
  PartyProfileHeader,
  PartyProfileShell,
  PartyStat,
  dash,
} from "@/components/shared/party-profile";
import {
  FrappeButtonLink,
  FrappeButtonPrimary,
  FrappeButtonSecondary,
} from "@/components/frappe";
import { Badge } from "@/components/ui/badge";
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
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { errorMessage, formatDate, formatMoney } from "@/lib/format";
import {
  agingRiskBadgeVariant,
  customerMarketLabel,
  customerTypeLabel,
} from "@/lib/customers";
import {
  deleteActionLabel,
  deleteConfirmDescription,
  isSuperAdmin,
} from "@/lib/permissions";
import type { Customer } from "@/lib/types";
import { useFetch } from "@/hooks/use-fetch";
import { toast } from "sonner";

export default function CustomerProfilePage() {
  const { user } = useAuth();
  const params = useParams();
  const router = useRouter();
  const id = typeof params.id === "string" ? params.id : "";
  const hard = isSuperAdmin(user);
  const [deleting, setDeleting] = useState(false);

  const {
    data: customer,
    loading,
    error,
    reload,
  } = useFetch(
    () =>
      id
        ? api<Customer>(`/customers/${id}/profile`)
        : Promise.reject(new Error("Invalid customer id")),
    [id]
  );

  const credit = customer?.credit;
  const isInternational = customer?.market === "INTERNATIONAL";

  async function handleDelete() {
    if (!customer) return;
    setDeleting(true);
    try {
      await api(`/customers/${customer.id}`, { method: "DELETE" });
      toast.success(
        hard ? "Customer permanently deleted" : "Customer deactivated"
      );
      router.push("/customers");
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setDeleting(false);
    }
  }

  async function handleReactivate() {
    if (!customer) return;
    try {
      await api(`/customers/${customer.id}`, {
        method: "PATCH",
        body: { isActive: true },
      });
      toast.success("Customer reactivated");
      await reload();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  const contactBits = [
    customer?.contactPerson,
    customer?.phone,
    customer?.email,
  ].filter(Boolean);

  return (
    <AppShell
      title={loading ? "Customer" : customer?.name ?? "Customer"}
      variant="form"
      breadcrumbs={[
        { label: "Stock", href: "/dashboard" },
        { label: "Customers", href: "/customers" },
        { label: customer?.name ?? (id ? id.slice(0, 8) : "…") },
      ]}
      actions={
        <FrappeButtonLink href="/customers">← Customers</FrappeButtonLink>
      }
    >
      <PermissionGate permission="customers.read">
        {loading ? (
          <PageLoading />
        ) : error || !customer ? (
          <div className="mx-auto max-w-lg rounded-2xl border border-[var(--frappe-border)] bg-[var(--frappe-surface)] p-6 text-center">
            <p className="font-medium text-[var(--frappe-text)]">
              Customer not found
            </p>
            <FrappeButtonLink href="/customers" className="mt-4">
              Back to customers
            </FrappeButtonLink>
          </div>
        ) : (
          <PartyProfileShell>
            <PartyProfileHeader
              title={customer.name}
              subtitle={
                contactBits.length
                  ? contactBits.join(" · ")
                  : "No contact details on file"
              }
              badges={
                <>
                  <Badge
                    variant={
                      customer.isActive === false ? "secondary" : "outline"
                    }
                  >
                    {customer.isActive === false ? "Inactive" : "Active"}
                  </Badge>
                  <Badge
                    variant="outline"
                    className={
                      isInternational
                        ? "border-sky-500/40 bg-sky-500/10 text-sky-900"
                        : "border-emerald-500/40 bg-emerald-500/10 text-emerald-900"
                    }
                  >
                    {customerMarketLabel(customer.market)}
                  </Badge>
                  <Badge variant="secondary">
                    {customerTypeLabel(customer.customerType)}
                  </Badge>
                </>
              }
              actions={
                <PermissionGate permission="customers.write">
                  <FrappeButtonPrimary asChild>
                    <Link href={`/customers/${customer.id}/edit`}>Edit</Link>
                  </FrappeButtonPrimary>
                  {customer.isActive === false ? (
                    <FrappeButtonSecondary
                      type="button"
                      onClick={() => void handleReactivate()}
                    >
                      Reactivate
                    </FrappeButtonSecondary>
                  ) : (
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <FrappeButtonSecondary type="button">
                          {deleteActionLabel(user)}
                        </FrappeButtonSecondary>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>
                            {deleteActionLabel(user)} customer?
                          </AlertDialogTitle>
                          <AlertDialogDescription>
                            “{customer.name}”.{" "}
                            {deleteConfirmDescription(user, "This customer")}
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Cancel</AlertDialogCancel>
                          <AlertDialogAction
                            disabled={deleting}
                            onClick={() => void handleDelete()}
                          >
                            {deleting
                              ? "Deleting…"
                              : deleteActionLabel(user)}
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  )}
                </PermissionGate>
              }
            />

            {credit?.alerts &&
            (credit.alerts.highlyCriticalCount > 0 ||
              credit.alerts.overdueCount > 0) ? (
              <div className="rounded-2xl border border-[var(--frappe-red)]/35 bg-[var(--frappe-red)]/5 px-4 py-3 text-sm">
                {credit.alerts.highlyCriticalCount > 0 ? (
                  <p>
                    <span className="font-semibold">Highly critical:</span>{" "}
                    {credit.alerts.highlyCriticalCount} credit
                    {credit.alerts.highlyCriticalCount === 1 ? "" : "s"} aged
                    60+ days (
                    {formatMoney(credit.alerts.highlyCriticalBalance)}).
                  </p>
                ) : null}
                {credit.alerts.overdueCount > 0 ? (
                  <p className={credit.alerts.highlyCriticalCount > 0 ? "mt-1" : undefined}>
                    <span className="font-semibold">Past due:</span>{" "}
                    {credit.alerts.overdueCount} open credit
                    {credit.alerts.overdueCount === 1 ? "" : "s"}.
                  </p>
                ) : null}
                <Link
                  href="/credits?overdue=1"
                  className="mt-2 inline-block text-xs font-medium text-[var(--frappe-primary)] hover:underline"
                >
                  Open credits desk →
                </Link>
              </div>
            ) : null}

            <PartyProfileCard title="Profile">
              <PartyDetailGrid>
                <PartyDetailField
                  label="Contact person"
                  value={dash(customer.contactPerson)}
                />
                <PartyDetailField label="Phone" value={dash(customer.phone)} />
                {isInternational ? (
                  <PartyDetailField
                    label="Alternate phone"
                    value={dash(customer.alternatePhone)}
                  />
                ) : null}
                <PartyDetailField label="Email" value={dash(customer.email)} />
                {!isInternational ? (
                  <PartyDetailField
                    label="TIN"
                    value={dash(customer.tinNumber)}
                  />
                ) : null}
                <PartyDetailField
                  label="Country"
                  value={dash(
                    customer.country ||
                      (!isInternational ? "Ethiopia" : null)
                  )}
                />
                <PartyDetailField
                  label="City / town / district"
                  value={dash(customer.city)}
                />
                <PartyDetailField
                  label={isInternational ? "State / province" : "Region"}
                  value={dash(customer.region)}
                />
                <PartyDetailField
                  label="Address"
                  value={dash(customer.address)}
                  className="sm:col-span-2 lg:col-span-3"
                />
              </PartyDetailGrid>
            </PartyProfileCard>

            {isInternational ? (
              <>
                <PartyProfileCard title="Buyer identity">
                  <PartyDetailGrid>
                    <PartyDetailField
                      label="Organization"
                      value={dash(customer.organizationName)}
                    />
                    <PartyDetailField
                      label="Buyer code"
                      value={dash(customer.buyerCode)}
                    />
                    <PartyDetailField
                      label="Registration / license no."
                      value={dash(customer.tradeLicenseNumber)}
                    />
                  </PartyDetailGrid>
                </PartyProfileCard>
                <PartyProfileCard title="Export defaults">
                  <PartyDetailGrid>
                    <PartyDetailField
                      label="Currency"
                      value={dash(customer.preferredCurrency)}
                    />
                    <PartyDetailField
                      label="Incoterm"
                      value={dash(customer.preferredIncoterm)}
                    />
                    <PartyDetailField
                      label="Destination port"
                      value={dash(customer.destinationPort)}
                    />
                  </PartyDetailGrid>
                </PartyProfileCard>
              </>
            ) : null}

            <PartyProfileCard
              title="Credit"
              description="Synced from credit sales and payments"
              actions={
                <Link
                  href="/credits"
                  className="text-xs font-medium text-[var(--frappe-primary)] hover:underline"
                >
                  Credits desk
                </Link>
              }
            >
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                <PartyStat
                  label="Limit"
                  value={
                    credit?.creditLimit != null
                      ? formatMoney(credit.creditLimit)
                      : "Not set"
                  }
                />
                <PartyStat
                  label="Outstanding"
                  value={formatMoney(credit?.outstanding ?? "0")}
                />
                <PartyStat
                  label="Available"
                  value={
                    credit?.availableCredit != null
                      ? formatMoney(credit.availableCredit)
                      : "—"
                  }
                />
                <PartyStat
                  label="Past due"
                  value={formatMoney(credit?.overdue ?? "0")}
                  hint={
                    credit?.agingStatus ? (
                      <Badge variant={agingRiskBadgeVariant(credit.agingStatus)}>
                        {credit.agingStatus}
                      </Badge>
                    ) : undefined
                  }
                />
              </div>

              {credit?.overLimit ? (
                <p className="mt-3 text-sm text-[var(--frappe-red)]">
                  Outstanding exceeds the credit limit. New credit sales are
                  blocked.
                </p>
              ) : null}
              {!credit?.creditLimit ? (
                <p className="mt-3 text-sm text-[var(--frappe-text-muted)]">
                  Set a credit limit on Edit before recording credit sales.
                </p>
              ) : null}

              {(credit?.openCredits?.length ?? 0) > 0 ? (
                <div className="mt-4 overflow-x-auto">
                  <p className="mb-2 text-[11px] font-medium uppercase tracking-wide text-[var(--frappe-text-muted)]">
                    Open credits
                  </p>
                  <table className="frappe-list-table w-full min-w-[32rem]">
                    <thead>
                      <tr>
                        <th>Sale date</th>
                        <th>Due</th>
                        <th>Aging</th>
                        <th className="text-right">Balance</th>
                      </tr>
                    </thead>
                    <tbody>
                      {credit!.openCredits!.map((c) => (
                        <tr key={c.id}>
                          <td>
                            {c.saleId ? (
                              <Link
                                href={`/sales/${c.saleId}`}
                                className="text-[var(--frappe-primary)] hover:underline"
                              >
                                {formatDate(c.saleDate ?? c.createdAt ?? "")}
                              </Link>
                            ) : (
                              formatDate(c.createdAt ?? "")
                            )}
                          </td>
                          <td>
                            {c.dueDate ? formatDate(c.dueDate) : "—"}
                            {c.isOverdue ? (
                              <Badge variant="destructive" className="ml-2">
                                Overdue
                              </Badge>
                            ) : null}
                          </td>
                          <td>
                            <Badge
                              variant={agingRiskBadgeVariant(c.agingRisk)}
                            >
                              {c.agingRisk ?? c.agingLabel ?? "—"}
                            </Badge>
                          </td>
                          <td className="text-right tabular-nums">
                            {formatMoney(c.balance)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="mt-3 text-sm text-[var(--frappe-text-muted)]">
                  No open credit balances.
                </p>
              )}

              {(credit?.payments?.length ?? 0) > 0 ? (
                <div className="mt-4 overflow-x-auto">
                  <p className="mb-2 text-[11px] font-medium uppercase tracking-wide text-[var(--frappe-text-muted)]">
                    Recent payments
                  </p>
                  <table className="frappe-list-table w-full min-w-[28rem]">
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Bank</th>
                        <th className="text-right">Amount</th>
                        <th>Sale</th>
                      </tr>
                    </thead>
                    <tbody>
                      {credit!.payments!.slice(0, 8).map((p) => (
                        <tr key={p.id}>
                          <td>{formatDate(p.date)}</td>
                          <td>{p.bankAccount?.name ?? "—"}</td>
                          <td className="text-right tabular-nums">
                            {formatMoney(p.amount)}
                          </td>
                          <td>
                            {p.saleId ? (
                              <Link
                                href={`/sales/${p.saleId}`}
                                className="text-[var(--frappe-primary)] hover:underline"
                              >
                                View
                              </Link>
                            ) : (
                              "—"
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </PartyProfileCard>

            <PartyProfileCard
              title="Documents"
              description="License, agreements, and uploads."
            >
              <CustomerDocumentsPanel
                customerId={customer.id}
                documents={customer.documents ?? []}
                readOnly
                onChanged={() => void reload()}
              />
            </PartyProfileCard>

            {customer.notes?.trim() ? (
              <PartyProfileCard title="Notes">
                <p className="whitespace-pre-wrap text-sm text-[var(--frappe-text)]">
                  {customer.notes}
                </p>
              </PartyProfileCard>
            ) : null}
          </PartyProfileShell>
        )}
      </PermissionGate>
    </AppShell>
  );
}
