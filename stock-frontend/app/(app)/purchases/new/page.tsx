"use client";

import { AppShell } from "@/components/app-shell";
import { PurchaseForm } from "@/components/purchases/purchase-form";
import { PermissionGate } from "@/components/permission-gate";

export default function NewPurchasePage() {
  return (
    <AppShell
      title="New purchase"
      subtitle="Receive coffee lots at the warehouse"
      variant="form"
      breadcrumbs={[
        { label: "Stock", href: "/dashboard" },
        { label: "Purchases", href: "/purchases" },
        { label: "New" },
      ]}
    >
      <PermissionGate
        permission="purchase.write"
        fallback={
          <p className="text-sm text-[var(--frappe-text-muted)]">
            You do not have permission to create purchases.
          </p>
        }
      >
        <PurchaseForm />
      </PermissionGate>
    </AppShell>
  );
}
