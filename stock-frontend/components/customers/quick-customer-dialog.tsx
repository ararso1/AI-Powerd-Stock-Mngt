"use client";

import { useState } from "react";
import {
  CustomerFormFields,
  type CustomerDocDrafts,
} from "@/components/customers/customer-form-fields";
import { FrappeButtonPrimary, FrappeButtonSecondary } from "@/components/frappe";
import { QuickCreateTrigger } from "@/components/shared/quick-create-trigger";
import {
  QuickCreateDialogShell,
  useQuickCreateDialog,
  bindQuickCreateTrigger,
} from "@/components/shared/quick-create-dialog-shell";
import { api } from "@/lib/api";
import {
  buildCustomerCreateBody,
  emptyCustomerForm,
  uploadCustomerDocument,
  validateCustomerForm,
  withCustomerMarket,
  type CustomerAgreementDraft,
  type CustomerFormValues,
} from "@/lib/customers";
import { errorMessage } from "@/lib/format";
import type { Customer, CustomerMarket } from "@/lib/types";
import { toast } from "sonner";

const LICENSE_TITLE = "Trade license";
const VERTICAL_AGREEMENT_TITLE = "Vertical agreement";

const emptyDocs = (): CustomerDocDrafts => ({
  license: null,
  verticalAgreement: null,
});

export function QuickCustomerDialog({
  onCreated,
  trigger,
  defaultMarket = "LOCAL",
}: {
  onCreated: (customer: Customer) => void;
  trigger?: React.ReactNode;
  defaultMarket?: CustomerMarket;
}) {
  const { open, setOpen, onOpenChange } = useQuickCreateDialog();
  const [values, setValues] = useState<CustomerFormValues>(() =>
    emptyCustomerForm(defaultMarket)
  );
  const [agreement, setAgreement] = useState<CustomerAgreementDraft>({
    title: "",
    file: null,
  });
  const [documents, setDocuments] = useState<CustomerDocDrafts>(emptyDocs);
  const [saving, setSaving] = useState(false);

  function openDialog() {
    setValues(emptyCustomerForm(defaultMarket));
    setAgreement({ title: "", file: null });
    setDocuments(emptyDocs());
    setOpen(true);
  }

  function reset() {
    setValues(emptyCustomerForm(defaultMarket));
    setAgreement({ title: "", file: null });
    setDocuments(emptyDocs());
  }

  function setField<K extends keyof CustomerFormValues>(
    key: K,
    value: CustomerFormValues[K]
  ) {
    setValues((v) => ({ ...v, [key]: value }));
  }

  async function handleSubmit() {
    const error = validateCustomerForm(values, agreement);
    if (error) {
      toast.error(error);
      return;
    }

    setSaving(true);
    try {
      let customer = await api<Customer>("/customers", {
        method: "POST",
        body: buildCustomerCreateBody(values),
      });

      const uploads: Promise<unknown>[] = [];
      if (values.customerType === "AGENT" && agreement.file) {
        uploads.push(
          uploadCustomerDocument(
            customer.id,
            "AGENT_AGREEMENT",
            agreement.file,
            agreement.title.trim() || undefined
          )
        );
      }
      if (documents.license) {
        uploads.push(
          uploadCustomerDocument(
            customer.id,
            "OTHER",
            documents.license,
            LICENSE_TITLE
          )
        );
      }
      if (documents.verticalAgreement) {
        uploads.push(
          uploadCustomerDocument(
            customer.id,
            "OTHER",
            documents.verticalAgreement,
            VERTICAL_AGREEMENT_TITLE
          )
        );
      }
      if (uploads.length) {
        await Promise.all(uploads);
        customer = await api<Customer>(`/customers/${customer.id}`);
      }

      toast.success("Customer created");
      setOpen(false);
      reset();
      onCreated(customer);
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
        <QuickCreateTrigger label="New customer" onClick={openDialog} />
      )}
      <QuickCreateDialogShell
        open={open}
        onOpenChange={onOpenChange}
        title="New customer"
        description="Same fields as the Customers module — local or international buyer."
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
              {saving ? "Creating…" : "Create Customer"}
            </FrappeButtonPrimary>
          </>
        }
      >
        <CustomerFormFields
          values={values}
          onChange={setField}
          onMarketChange={(market) =>
            setValues((v) => withCustomerMarket(v, market))
          }
          agreement={agreement}
          onAgreementChange={setAgreement}
          documents={documents}
          onDocumentsChange={setDocuments}
          autoFocusName
        />
      </QuickCreateDialogShell>
    </>
  );
}
