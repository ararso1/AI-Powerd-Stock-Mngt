"use client";

import { useState } from "react";
import {
  SupplierFormFields,
  type SupplierDocDrafts,
} from "@/components/suppliers/supplier-form-fields";
import { FrappeButtonPrimary, FrappeButtonSecondary } from "@/components/frappe";
import { QuickCreateTrigger } from "@/components/shared/quick-create-trigger";
import {
  QuickCreateDialogShell,
  useQuickCreateDialog,
  bindQuickCreateTrigger,
} from "@/components/shared/quick-create-dialog-shell";
import { api } from "@/lib/api";
import { errorMessage } from "@/lib/format";
import {
  buildSupplierCreateBody,
  emptySupplierForm,
  uploadSupplierDocument,
  validateSupplierForm,
  type SupplierFormValues,
} from "@/lib/suppliers";
import type { Supplier } from "@/lib/types";
import { toast } from "sonner";

const emptyDocs = (): SupplierDocDrafts => ({
  businessLicense: null,
  agreement: null,
});

export function QuickSupplierDialog({
  onCreated,
  trigger,
}: {
  onCreated: (supplier: Supplier) => void;
  trigger?: React.ReactNode;
}) {
  const { open, setOpen, onOpenChange } = useQuickCreateDialog();
  const [values, setValues] = useState<SupplierFormValues>(() =>
    emptySupplierForm()
  );
  const [documents, setDocuments] = useState<SupplierDocDrafts>(emptyDocs);
  const [saving, setSaving] = useState(false);

  function openDialog() {
    setValues(emptySupplierForm());
    setDocuments(emptyDocs());
    setOpen(true);
  }

  function reset() {
    setValues(emptySupplierForm());
    setDocuments(emptyDocs());
  }

  function setField<K extends keyof SupplierFormValues>(
    key: K,
    value: SupplierFormValues[K]
  ) {
    setValues((v) => ({ ...v, [key]: value }));
  }

  async function handleSubmit() {
    const error = validateSupplierForm(values);
    if (error) {
      toast.error(error);
      return;
    }

    setSaving(true);
    try {
      let supplier = await api<Supplier>("/suppliers", {
        method: "POST",
        body: buildSupplierCreateBody(values),
      });

      const uploads: Promise<unknown>[] = [];
      if (documents.businessLicense) {
        uploads.push(
          uploadSupplierDocument(
            supplier.id,
            "BUSINESS_LICENSE",
            documents.businessLicense
          )
        );
      }
      if (documents.agreement) {
        uploads.push(
          uploadSupplierDocument(supplier.id, "AGREEMENT", documents.agreement)
        );
      }
      if (uploads.length) {
        await Promise.all(uploads);
        supplier = await api<Supplier>(`/suppliers/${supplier.id}`);
      }

      toast.success("Supplier created");
      setOpen(false);
      reset();
      onCreated(supplier);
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
        <QuickCreateTrigger label="New supplier" onClick={openDialog} />
      )}
      <QuickCreateDialogShell
        open={open}
        onOpenChange={onOpenChange}
        title="New supplier"
        description="Same fields as supplier registration."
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
              {saving ? "Creating…" : "Create Supplier"}
            </FrappeButtonPrimary>
          </>
        }
      >
        <SupplierFormFields
          values={values}
          onChange={setField}
          documents={documents}
          onDocumentsChange={setDocuments}
          autoFocusName
        />
      </QuickCreateDialogShell>
    </>
  );
}
