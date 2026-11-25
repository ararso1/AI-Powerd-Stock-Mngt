"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  FrappeButtonLink,
  FrappeButtonPrimary,
} from "@/components/frappe";
import {
  CustomerFormFields,
  type CustomerDocDrafts,
} from "@/components/customers/customer-form-fields";
import { EntityForm } from "@/components/shared/entity-form-layout";
import { api } from "@/lib/api";
import { errorMessage } from "@/lib/format";
import {
  buildCustomerCreateBody,
  buildCustomerUpdateBody,
  emptyCustomerForm,
  customerFormFromRecord,
  uploadCustomerDocument,
  validateCustomerForm,
  withCustomerMarket,
  type CustomerAgreementDraft,
  type CustomerFormValues,
} from "@/lib/customers";
import type { Customer, CustomerMarket } from "@/lib/types";
import { toast } from "sonner";

const LICENSE_TITLE = "Trade license";
const VERTICAL_AGREEMENT_TITLE = "Vertical agreement";

const emptyDocs = (): CustomerDocDrafts => ({
  license: null,
  verticalAgreement: null,
});

export function CustomerForm({
  customer,
  onSaved,
}: {
  customer?: Customer;
  onSaved?: (c: Customer) => void;
}) {
  const router = useRouter();
  const isEdit = Boolean(customer);
  const [values, setValues] = useState<CustomerFormValues>(() =>
    customer ? customerFormFromRecord(customer) : emptyCustomerForm()
  );
  const [saving, setSaving] = useState(false);
  const [agreement, setAgreement] = useState<CustomerAgreementDraft>({
    title: "",
    file: null,
  });
  const [documents, setDocuments] = useState<CustomerDocDrafts>(emptyDocs);
  const [removedDocIds, setRemovedDocIds] = useState<string[]>([]);

  const keptDocs = (customer?.documents ?? []).filter(
    (d) => !removedDocIds.includes(d.id)
  );
  const existingAgreements = keptDocs.filter((d) => d.kind === "AGENT_AGREEMENT");
  const existingLicense =
    keptDocs.find(
      (d) =>
        d.kind === "OTHER" &&
        (d.title || "").toLowerCase() === LICENSE_TITLE.toLowerCase()
    ) ?? null;
  const existingVerticalAgreement =
    keptDocs.find(
      (d) =>
        d.kind === "OTHER" &&
        (d.title || "").toLowerCase() === VERTICAL_AGREEMENT_TITLE.toLowerCase()
    ) ?? null;

  const cancelHref = customer ? `/customers/${customer.id}` : "/customers";

  function setField<K extends keyof CustomerFormValues>(
    key: K,
    value: CustomerFormValues[K]
  ) {
    setValues((v) => ({ ...v, [key]: value }));
  }

  function setMarket(market: CustomerMarket) {
    setValues((v) => withCustomerMarket(v, market));
  }

  async function syncDocuments(customerId: string) {
    const jobs: Promise<unknown>[] = [];
    if (values.customerType === "AGENT" && agreement.file) {
      jobs.push(
        uploadCustomerDocument(
          customerId,
          "AGENT_AGREEMENT",
          agreement.file,
          agreement.title.trim() || undefined
        )
      );
    }
    if (documents.license) {
      jobs.push(
        uploadCustomerDocument(
          customerId,
          "OTHER",
          documents.license,
          LICENSE_TITLE
        )
      );
    }
    if (documents.verticalAgreement) {
      jobs.push(
        uploadCustomerDocument(
          customerId,
          "OTHER",
          documents.verticalAgreement,
          VERTICAL_AGREEMENT_TITLE
        )
      );
    }
    for (const id of removedDocIds) {
      jobs.push(
        api(`/customers/${customerId}/documents/${id}`, { method: "DELETE" })
      );
    }
    await Promise.all(jobs);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const error = validateCustomerForm(values, agreement);
    if (error) {
      toast.error(error);
      return;
    }

    setSaving(true);
    try {
      const saved = isEdit
        ? await api<Customer>(`/customers/${customer!.id}`, {
            method: "PATCH",
            body: buildCustomerUpdateBody(values),
          })
        : await api<Customer>("/customers", {
            method: "POST",
            body: buildCustomerCreateBody(values),
          });

      const hasUploads =
        (values.customerType === "AGENT" && agreement.file) ||
        documents.license ||
        documents.verticalAgreement ||
        removedDocIds.length;
      if (hasUploads) {
        await syncDocuments(saved.id);
      }

      const refreshed = await api<Customer>(`/customers/${saved.id}`);
      toast.success(isEdit ? "Customer updated" : "Customer created");
      onSaved?.(refreshed);
      router.push(`/customers/${refreshed.id}`);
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
                : "Create Customer"}
          </FrappeButtonPrimary>
        </>
      }
    >
      <CustomerFormFields
        values={values}
        onChange={setField}
        onMarketChange={setMarket}
        agreement={agreement}
        onAgreementChange={setAgreement}
        documents={documents}
        onDocumentsChange={setDocuments}
        existingAgreements={existingAgreements}
        existingLicense={existingLicense}
        existingVerticalAgreement={existingVerticalAgreement}
        onRemoveExistingAgreement={(id) =>
          setRemovedDocIds((ids) => [...ids, id])
        }
        showActiveToggle={isEdit}
        autoFocusName={!isEdit}
      />
    </EntityForm>
  );
}
