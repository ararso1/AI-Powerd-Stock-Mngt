"use client";

import { useEffect, useMemo, useState } from "react";
import type { Lot } from "@/lib/types";
import { api } from "@/lib/api";
import { errorMessage } from "@/lib/format";
import { emptyLotForm, type LotFormValues } from "@/lib/lots";
import { useLocations } from "@/hooks/use-locations";
import { LotFormFields } from "@/components/lots/lot-form-fields";
import { QuickCreateTrigger } from "@/components/shared/quick-create-trigger";
import {
  QuickCreateDialogShell,
  useQuickCreateDialog,
  bindQuickCreateTrigger,
} from "@/components/shared/quick-create-dialog-shell";
import { FrappeButtonPrimary, FrappeButtonSecondary } from "@/components/frappe";
import { PlusIcon } from "lucide-react";
import { toast } from "sonner";

export function QuickLotDialog({
  onCreated,
  defaultLocationId,
  defaultItemId,
  catalogItems = [],
  /** Purchase receive adds the kg. Opening quantity stays 0. */
  forPurchase = false,
  trigger,
  disabled,
}: {
  onCreated: (lot: Lot) => void;
  defaultLocationId?: string;
  defaultItemId?: string;
  /** Existing coffee products at the warehouse. Empty means the modal creates one. */
  catalogItems?: { id: string; label: string }[];
  forPurchase?: boolean;
  trigger?: React.ReactNode;
  disabled?: boolean;
}) {
  const { open, setOpen, onOpenChange } = useQuickCreateDialog();
  const { data: locations } = useLocations();
  const [saving, setSaving] = useState(false);
  const [values, setValues] = useState<LotFormValues>(() =>
    emptyLotForm({ forPurchase, defaultLocationId, defaultItemId })
  );

  const locationOptions = useMemo(
    () =>
      (locations ?? []).map((loc) => ({
        id: loc.id,
        label: `${loc.name} (${loc.type})`,
      })),
    [locations]
  );

  function setField<K extends keyof LotFormValues>(
    key: K,
    value: LotFormValues[K]
  ) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  function reset() {
    setValues(
      emptyLotForm({ forPurchase, defaultLocationId, defaultItemId })
    );
  }

  useEffect(() => {
    if (!open) return;
    setValues((current) => ({
      ...current,
      locationId: defaultLocationId || current.locationId,
      quantity: forPurchase ? "0" : current.quantity,
    }));
  }, [open, defaultLocationId, forPurchase]);

  function openDialog() {
    if (disabled) return;
    reset();
    setOpen(true);
    void api<{ code: string }>("/lots/next-code")
      .then((res) => {
        if (res.code) setField("code", res.code);
      })
      .catch(() => {
        /* Server still assigns a code if this stays empty. */
      });
  }

  async function handleSubmit() {
    const qty = forPurchase ? 0 : parseFloat(values.quantity);
    if (!forPurchase && (!Number.isFinite(qty) || qty < 0)) {
      toast.error("Enter a valid quantity");
      return;
    }
    if (forPurchase && !values.locationId) {
      toast.error("Select the purchase warehouse first");
      return;
    }

    const lotCode = values.code.trim().toUpperCase();
    const itemId = values.catalogItemId || defaultItemId || "";
    if (forPurchase && !itemId) {
      if (!values.productName.trim()) {
        toast.error("Enter the coffee product name for this lot");
        return;
      }
      if (!lotCode) {
        toast.error("Code (SKU) is required");
        return;
      }
    }

    setSaving(true);
    try {
      const lot = await api<Lot>("/lots", {
        method: "POST",
        body: {
          code: lotCode || undefined,
          form: values.form,
          grade: values.grade || undefined,
          cropYear: values.cropYear.trim() || undefined,
          quantity: qty,
          locationId: values.locationId || undefined,
          itemId: itemId || undefined,
          itemDescription:
            !itemId && values.productName.trim()
              ? values.productName.trim()
              : undefined,
          itemSku: !itemId && lotCode ? lotCode : undefined,
          region: values.region.trim() || undefined,
          zone: values.zone.trim() || undefined,
          woreda: values.woreda.trim() || undefined,
          processMethod:
            forPurchase || !values.processMethod.trim()
              ? undefined
              : values.processMethod.trim(),
          moisturePercent:
            forPurchase || !values.moisture
              ? undefined
              : parseFloat(values.moisture),
          notes: values.notes.trim() || undefined,
        },
      });
      toast.success("Lot created");
      setOpen(false);
      reset();
      onCreated(lot);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      {bindQuickCreateTrigger(
        trigger,
        openDialog,
        <QuickCreateTrigger
          label="Create New Lot"
          onClick={openDialog}
          disabled={disabled}
        />
      )}
      <QuickCreateDialogShell
        open={open}
        onOpenChange={onOpenChange}
        title="New coffee lot"
        description={
          forPurchase
            ? "Open a lot at this warehouse. Record received quantity on the purchase."
            : "Open a lot at your receiving warehouse with origin and quality details."
        }
        contentClassName="sm:max-w-2xl"
        bodyClassName="p-4"
        footer={
          <>
            <FrappeButtonSecondary type="button" onClick={() => setOpen(false)}>
              Cancel
            </FrappeButtonSecondary>
            <FrappeButtonPrimary
              type="button"
              disabled={saving}
              onClick={() => void handleSubmit()}
            >
              {saving ? "Creating…" : "Create lot"}
            </FrappeButtonPrimary>
          </>
        }
      >
        <LotFormFields
          values={values}
          onChange={setField}
          forPurchase={forPurchase}
          catalogItems={catalogItems}
          locationOptions={locationOptions}
          locationLocked={forPurchase && Boolean(defaultLocationId)}
          autoFocusCode
        />
      </QuickCreateDialogShell>
    </>
  );
}

/** Full-page lots list trigger (primary button). */
export function CreateLotDialog({ onSuccess }: { onSuccess: () => void }) {
  return (
    <QuickLotDialog
      onCreated={() => onSuccess()}
      trigger={
        <FrappeButtonPrimary type="button">
          <PlusIcon className="size-3.5" />
          New lot
        </FrappeButtonPrimary>
      }
    />
  );
}
