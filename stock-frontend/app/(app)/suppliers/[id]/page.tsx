"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { AppShell } from "@/components/app-shell";
import { PageLoading } from "@/components/shared/page-loading";
import { PermissionGate } from "@/components/permission-gate";
import { SupplierDocumentsPanel } from "@/components/suppliers/supplier-documents-panel";
import {
  PartyDetailField,
  PartyDetailGrid,
  PartyProfileCard,
  PartyProfileHeader,
  PartyProfileShell,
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
import { errorMessage, formatDate } from "@/lib/format";
import {
  deleteActionLabel,
  deleteConfirmDescription,
  isSuperAdmin,
} from "@/lib/permissions";
import { supplierTypeLabel } from "@/lib/suppliers";
import type { Supplier } from "@/lib/types";
import { useFetch } from "@/hooks/use-fetch";
import { toast } from "sonner";

export default function SupplierProfilePage() {
  const { user } = useAuth();
  const params = useParams();
  const router = useRouter();
  const id = typeof params.id === "string" ? params.id : "";
  const hard = isSuperAdmin(user);
  const [deleting, setDeleting] = useState(false);

  const {
    data: supplier,
    loading,
    error,
    reload,
  } = useFetch(
    () =>
      id
        ? api<Supplier>(`/suppliers/${id}`)
        : Promise.reject(new Error("Invalid supplier id")),
    [id]
  );

  async function handleDelete() {
    if (!supplier) return;
    setDeleting(true);
    try {
      await api(`/suppliers/${supplier.id}`, { method: "DELETE" });
      toast.success(
        hard ? "Supplier permanently deleted" : "Supplier deactivated"
      );
      router.push("/suppliers");
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setDeleting(false);
    }
  }

  async function handleReactivate() {
    if (!supplier) return;
    try {
      await api(`/suppliers/${supplier.id}`, {
        method: "PATCH",
        body: { isActive: true },
      });
      toast.success("Supplier reactivated");
      await reload();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  const contactBits = [
    supplier?.contactPerson,
    supplier?.phone,
    supplier?.email,
  ].filter(Boolean);

  return (
    <AppShell
      title={loading ? "Supplier" : supplier?.name ?? "Supplier"}
      variant="form"
      breadcrumbs={[
        { label: "Stock", href: "/dashboard" },
        { label: "Suppliers", href: "/suppliers" },
        { label: supplier?.name ?? (id ? id.slice(0, 8) : "…") },
      ]}
      actions={
        <FrappeButtonLink href="/suppliers">← Suppliers</FrappeButtonLink>
      }
    >
      <PermissionGate permission="suppliers.read">
        {loading ? (
          <PageLoading />
        ) : error || !supplier ? (
          <div className="mx-auto max-w-lg rounded-2xl border border-[var(--frappe-border)] bg-[var(--frappe-surface)] p-6 text-center">
            <p className="font-medium text-[var(--frappe-text)]">
              Supplier not found
            </p>
            <FrappeButtonLink href="/suppliers" className="mt-4">
              Back to suppliers
            </FrappeButtonLink>
          </div>
        ) : (
          <PartyProfileShell>
            <PartyProfileHeader
              title={supplier.name}
              subtitle={
                contactBits.length
                  ? contactBits.join(" · ")
                  : "No contact details on file"
              }
              badges={
                <>
                  <Badge
                    variant={
                      supplier.isActive === false ? "secondary" : "outline"
                    }
                  >
                    {supplier.isActive === false ? "Inactive" : "Active"}
                  </Badge>
                  <Badge variant="secondary">
                    {supplierTypeLabel(supplier.supplierType)}
                  </Badge>
                </>
              }
              actions={
                <PermissionGate permission="suppliers.write">
                  <FrappeButtonPrimary asChild>
                    <Link href={`/suppliers/${supplier.id}/edit`}>Edit</Link>
                  </FrappeButtonPrimary>
                  {supplier.isActive === false ? (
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
                            {deleteActionLabel(user)} supplier?
                          </AlertDialogTitle>
                          <AlertDialogDescription>
                            “{supplier.name}”.{" "}
                            {deleteConfirmDescription(user, "This supplier")}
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

            <PartyProfileCard title="Profile">
              <PartyDetailGrid>
                <PartyDetailField
                  label="Type"
                  value={supplierTypeLabel(supplier.supplierType)}
                />
                <PartyDetailField
                  label="Contact person"
                  value={dash(supplier.contactPerson)}
                />
                <PartyDetailField label="Phone" value={dash(supplier.phone)} />
                <PartyDetailField label="Email" value={dash(supplier.email)} />
                <PartyDetailField label="TIN" value={dash(supplier.tinNumber)} />
                <PartyDetailField
                  label="Registered"
                  value={
                    supplier.createdAt ? formatDate(supplier.createdAt) : "—"
                  }
                />
                <PartyDetailField
                  label="Region"
                  value={dash(supplier.region)}
                />
                <PartyDetailField
                  label="City / town / district"
                  value={dash(supplier.woreda)}
                />
                <PartyDetailField
                  label="Address"
                  value={dash(supplier.address)}
                  className="sm:col-span-2 lg:col-span-3"
                />
              </PartyDetailGrid>
            </PartyProfileCard>

            <PartyProfileCard
              title="Bank accounts"
              description={
                (supplier.bankAccounts?.length ?? 0) === 0
                  ? "No settlement accounts on file."
                  : undefined
              }
            >
              {(supplier.bankAccounts?.length ?? 0) === 0 ? null : (
                <div className="space-y-3">
                  {supplier.bankAccounts!.map((acct, i) => (
                    <div
                      key={acct.id}
                      className="rounded-xl border border-[var(--frappe-border)] px-3 py-3"
                    >
                      <p className="mb-2 text-[11px] font-medium uppercase tracking-wide text-[var(--frappe-text-muted)]">
                        Account {i + 1}
                      </p>
                      <PartyDetailGrid>
                        <PartyDetailField
                          label="Bank"
                          value={dash(acct.bankName)}
                        />
                        <PartyDetailField
                          label="Holder"
                          value={dash(acct.accountHolderName)}
                        />
                        <PartyDetailField
                          label="Number"
                          value={dash(acct.accountNumber)}
                        />
                      </PartyDetailGrid>
                    </div>
                  ))}
                </div>
              )}
            </PartyProfileCard>

            <PartyProfileCard
              title="Documents"
              description="License, agreement, and other files."
            >
              <SupplierDocumentsPanel
                supplierId={supplier.id}
                documents={supplier.documents ?? []}
                onChanged={() => void reload()}
              />
            </PartyProfileCard>

            {supplier.notes?.trim() ? (
              <PartyProfileCard title="Notes">
                <p className="whitespace-pre-wrap text-sm text-[var(--frappe-text)]">
                  {supplier.notes}
                </p>
              </PartyProfileCard>
            ) : null}
          </PartyProfileShell>
        )}
      </PermissionGate>
    </AppShell>
  );
}
