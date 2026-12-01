"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { FrappeButtonLink } from "@/components/frappe";
import { PermissionGate } from "@/components/permission-gate";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { errorMessage } from "@/lib/format";
import {
  isSuperAdmin,
  voidActionLabel,
  voidConfirmDescription,
} from "@/lib/permissions";
import { canVoidPurchase } from "@/lib/purchases";
import { toast } from "sonner";

export function PurchaseDocumentActions({
  purchaseId,
  status,
  createdAt,
  canEdit = true,
}: {
  purchaseId: string;
  status?: string;
  createdAt?: string | null;
  canEdit?: boolean;
}) {
  const { user } = useAuth();
  const router = useRouter();
  const [voiding, setVoiding] = useState(false);
  const hard = isSuperAdmin(user);
  const isVoided = status === "VOIDED";
  const canVoid = hard || canVoidPurchase(createdAt);
  const action = voidActionLabel(user);

  async function handleVoid() {
    if (!confirm(voidConfirmDescription(user, "This purchase"))) {
      return;
    }
    setVoiding(true);
    try {
      await api(`/purchases/${purchaseId}`, { method: "DELETE" });
      toast.success(hard ? "Purchase permanently deleted" : "Purchase voided");
      router.push("/purchases");
      router.refresh();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setVoiding(false);
    }
  }

  if (isVoided && !hard) return null;

  return (
    <PermissionGate permission="purchase.write">
      <div className="flex flex-wrap items-center gap-2">
        {canEdit && !isVoided ? (
          <FrappeButtonLink href={`/purchases/${purchaseId}/edit`}>
            Edit
          </FrappeButtonLink>
        ) : null}
        {canVoid ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 text-xs text-destructive"
            disabled={voiding}
            onClick={handleVoid}
          >
            {voiding ? "Working…" : action}
          </Button>
        ) : null}
      </div>
    </PermissionGate>
  );
}

export function SaleDocumentActions({
  saleId,
  status,
  canEdit = true,
}: {
  saleId: string;
  status?: string;
  canEdit?: boolean;
}) {
  const { user } = useAuth();
  const router = useRouter();
  const [voiding, setVoiding] = useState(false);
  const hard = isSuperAdmin(user);
  const isVoided = status === "VOIDED";
  const action = voidActionLabel(user);

  async function handleVoid() {
    if (!confirm(voidConfirmDescription(user, "This sale"))) {
      return;
    }
    setVoiding(true);
    try {
      await api(`/sales/${saleId}`, { method: "DELETE" });
      toast.success(hard ? "Sale permanently deleted" : "Sale voided");
      router.push("/sales");
      router.refresh();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setVoiding(false);
    }
  }

  if (isVoided && !hard) return null;

  return (
    <PermissionGate permission="sales.write">
      <div className="flex flex-wrap items-center gap-2">
        {canEdit && !isVoided ? (
          <FrappeButtonLink href={`/sales/${saleId}/edit`}>Edit</FrappeButtonLink>
        ) : null}
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-8 text-xs text-destructive"
          disabled={voiding}
          onClick={handleVoid}
        >
          {voiding ? "Working…" : action}
        </Button>
      </div>
    </PermissionGate>
  );
}
