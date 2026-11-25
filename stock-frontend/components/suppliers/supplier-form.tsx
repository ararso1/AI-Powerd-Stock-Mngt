"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  FrappeButtonLink,
  FrappeButtonPrimary,
} from "@/components/frappe";
import {
  SupplierFormFields,
  type SupplierDocDrafts,
} from "@/components/suppliers/supplier-form-fields";
import { EntityForm } from "@/components/shared/entity-form-layout";
import { api } from "@/lib/api";
import { errorMessage } from "@/lib/format";
import {
  buildSupplierCreateBody,
  buildSupplierUpdateBody,
  emptySupplierForm,
  supplierFormFromRecord,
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

export function SupplierForm({
  supplier,
  onSaved,
}: {
  supplier?: Supplier;
  onSaved?: (s: Supplier) => void;
}) {
  const router = useRouter();
  const isEdit = Boolean(supplier);
  const [values, setValues] = useState<SupplierFormValues>(() =>
    supplier ? supplierFormFromRecord(supplier) : emptySupplierForm()
  );
  const [documents, setDocuments] = useState<SupplierDocDrafts>(emptyDocs);
  const [removedDocIds, setRemovedDocIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const cancelHref = supplier ? `/suppliers/${supplier.id}` : "/suppliers";
  const existingDocs = (supplier?.documents ?? []).filter(
    (d) => !removedDocIds.includes(d.id)
  );
  const existingLicense =
    existingDocs.find((d) => d.kind === "BUSINESS_LICENSE") ?? null;
  const existingAgreement =
    existingDocs.find((d) => d.kind === "AGREEMENT") ?? null;

  function setField<K extends keyof SupplierFormValues>(
    key: K,
    value: SupplierFormValues[K]
  ) {
    setValues((v) => ({ ...v, [key]: value }));
  }

  async function syncDocuments(supplierId: string) {
    const jobs: Promise<unknown>[] = [];
    if (documents.businessLicense) {
      jobs.push(
        uploadSupplierDocument(
          supplierId,
          "BUSINESS_LICENSE",
          documents.businessLicense
        )
      );
    }
    if (documents.agreement) {
      jobs.push(
        uploadSupplierDocument(supplierId, "AGREEMENT", documents.agreement)
      );
    }
    for (const id of removedDocIds) {
      jobs.push(
        api(`/suppliers/${supplierId}/documents/${id}`, { method: "DELETE" })
      );
    }
    await Promise.all(jobs);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const error = validateSupplierForm(values);
    if (error) {
      toast.error(error);
      return;
    }

    setSaving(true);
    try {
      const saved = isEdit
        ? await api<Supplier>(`/suppliers/${supplier!.id}`, {
            method: "PATCH",
            body: buildSupplierUpdateBody(values),
          })
        : await api<Supplier>("/suppliers", {
            method: "POST",
            body: buildSupplierCreateBody(values),
          });

      if (
        documents.businessLicense ||
        documents.agreement ||
        removedDocIds.length
      ) {
        await syncDocuments(saved.id);
      }

      const refreshed = await api<Supplier>(`/suppliers/${saved.id}`);
      toast.success(isEdit ? "Supplier updated" : "Supplier registered");
      onSaved?.(refreshed);
      router.push(`/suppliers/${refreshed.id}`);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <EntityForm
      onSubmit={(event) => void handleSubmit(event)}
      actions={
        <>
          <FrappeButtonLink href={cancelHref}>Cancel</FrappeButtonLink>
          <FrappeButtonPrimary type="submit" disabled={saving}>
            {saving
              ? "Saving…"
              : isEdit
                ? "Save changes"
                : "Create Supplier"}
          </FrappeButtonPrimary>
        </>
      }
    >
      <SupplierFormFields
        values={values}
        onChange={setField}
        documents={documents}
        onDocumentsChange={setDocuments}
        existingLicense={existingLicense}
        existingAgreement={existingAgreement}
        onRemoveExistingDocument={(id) =>
          setRemovedDocIds((ids) => [...ids, id])
        }
        showActiveToggle={isEdit}
        autoFocusName={!isEdit}
      />
    </EntityForm>
  );
}
