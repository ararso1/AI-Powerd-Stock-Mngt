"use client";

import { AppShell } from "@/components/app-shell";
import { SaleForm } from "@/components/sales/sale-form";
import { PermissionGate } from "@/components/permission-gate";

export default function NewSalePage() {
  return (
    <AppShell
      title="New sale"
      subtitle="Sell packaged coffee from Sales Store, Export-Ready Store, or Rejected Store"
      variant="form"
      breadcrumbs={[
        { label: "Stock", href: "/dashboard" },
        { label: "Sales", href: "/sales" },
        { label: "New" },
      ]}
    >
      <PermissionGate
        permission="sales.write"
        fallback={
          <p className="text-sm text-[var(--frappe-text-muted)]">
            You do not have permission to create sales.
          </p>
        }
      >
        <SaleForm />
      </PermissionGate>
    </AppShell>
  );
}
