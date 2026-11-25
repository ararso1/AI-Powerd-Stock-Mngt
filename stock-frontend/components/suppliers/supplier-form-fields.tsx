"use client";

import { FrappeField } from "@/components/frappe";
import {
  EntityFormCard,
  EntityFormGrid,
} from "@/components/shared/entity-form-layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  SUPPLIER_TYPE_OPTIONS,
  emptyBankAccountRow,
  formatFileSize,
  type SupplierFormValues,
} from "@/lib/suppliers";
import type { SupplierDocument } from "@/lib/types";
import { PlusIcon, Trash2Icon } from "lucide-react";
import { cn } from "@/lib/utils";

const ACCEPT_DOC =
  "image/jpeg,image/png,image/webp,application/pdf,.jpg,.jpeg,.png,.webp,.pdf";
const ACCEPT_AGREEMENT = "application/pdf,.pdf";

export type SupplierDocDrafts = {
  businessLicense: File | null;
  agreement: File | null;
};

function ExistingDocRow({
  doc,
  onRemove,
}: {
  doc: SupplierDocument;
  onRemove?: (id: string) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--frappe-border)] px-3 py-2.5">
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm text-[var(--frappe-text)]">
          {doc.title || doc.originalName}
        </p>
        <p className="text-[11px] text-[var(--frappe-text-muted)]">
          {doc.originalName} · {formatFileSize(doc.sizeBytes)}
        </p>
      </div>
      {onRemove ? (
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="text-destructive"
          onClick={() => onRemove(doc.id)}
        >
          <Trash2Icon className="size-3.5" />
        </Button>
      ) : null}
    </div>
  );
}

export function SupplierFormFields({
  values,
  onChange,
  documents,
  onDocumentsChange,
  existingLicense,
  existingAgreement,
  onRemoveExistingDocument,
  showActiveToggle = false,
  autoFocusName = false,
  className,
}: {
  values: SupplierFormValues;
  onChange: <K extends keyof SupplierFormValues>(
    key: K,
    value: SupplierFormValues[K]
  ) => void;
  documents: SupplierDocDrafts;
  onDocumentsChange: (next: SupplierDocDrafts) => void;
  existingLicense?: SupplierDocument | null;
  existingAgreement?: SupplierDocument | null;
  onRemoveExistingDocument?: (id: string) => void;
  showActiveToggle?: boolean;
  autoFocusName?: boolean;
  className?: string;
}) {
  const banks =
    values.bankAccounts.length > 0
      ? values.bankAccounts
      : [emptyBankAccountRow()];

  function updateBank(
    index: number,
    key: keyof ReturnType<typeof emptyBankAccountRow>,
    value: string
  ) {
    const next = banks.map((row, i) =>
      i === index ? { ...row, [key]: value } : row
    );
    onChange("bankAccounts", next);
  }

  function addBank() {
    onChange("bankAccounts", [...banks, emptyBankAccountRow()]);
  }

  function removeBank(index: number) {
    const next = banks.filter((_, i) => i !== index);
    onChange("bankAccounts", next.length ? next : [emptyBankAccountRow()]);
  }

  return (
    <div className={cn("flex flex-col gap-4", className)}>
      <EntityFormCard
        title="Basics"
        description="Who this supplier is and how to reach them."
      >
        <EntityFormGrid>
          <FrappeField label="Supplier name" required className="sm:col-span-2">
            <Input
              value={values.name}
              onChange={(e) => onChange("name", e.target.value)}
              placeholder="Farm, coop, or company name"
              required
              autoFocus={autoFocusName}
            />
          </FrappeField>

          <FrappeField label="Supplier type">
            <Select
              value={values.supplierType}
              onValueChange={(v) =>
                onChange(
                  "supplierType",
                  v as SupplierFormValues["supplierType"]
                )
              }
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SUPPLIER_TYPE_OPTIONS.map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FrappeField>

          <FrappeField label="Contact person">
            <Input
              value={values.contactPerson}
              onChange={(e) => onChange("contactPerson", e.target.value)}
              placeholder="Primary contact"
            />
          </FrappeField>

          <FrappeField label="Phone">
            <Input
              value={values.phone}
              onChange={(e) => onChange("phone", e.target.value)}
              placeholder="+251…"
              inputMode="tel"
            />
          </FrappeField>

          <FrappeField label="Email">
            <Input
              type="email"
              value={values.email}
              onChange={(e) => onChange("email", e.target.value)}
              placeholder="name@example.com"
            />
          </FrappeField>
        </EntityFormGrid>
      </EntityFormCard>

      <EntityFormCard
        title="Location"
        description="Where this supplier operates."
      >
        <EntityFormGrid>
          <FrappeField label="Region">
            <Input
              value={values.region}
              onChange={(e) => onChange("region", e.target.value)}
              placeholder="e.g. Sidama, Oromia"
            />
          </FrappeField>

          <FrappeField
            label="City / town / district"
            hint="City, town, or woreda / district"
          >
            <Input
              value={values.woreda}
              onChange={(e) => onChange("woreda", e.target.value)}
              placeholder="e.g. Yirgacheffe, Bule Hora"
            />
          </FrappeField>

          <FrappeField label="TIN number">
            <Input
              value={values.tinNumber}
              onChange={(e) => onChange("tinNumber", e.target.value)}
              placeholder="Optional"
            />
          </FrappeField>

          <FrappeField label="Address" className="sm:col-span-2">
            <Textarea
              value={values.address}
              onChange={(e) => onChange("address", e.target.value)}
              rows={2}
              placeholder="Street, landmark, or farm location"
            />
          </FrappeField>
        </EntityFormGrid>
      </EntityFormCard>

      <EntityFormCard
        title="Documents"
        description="Optional business license and vertical / vendor agreement."
      >
        <EntityFormGrid>
          <FrappeField
            label="Business license"
            hint="JPEG, PNG, WebP, or PDF · max 5MB"
          >
            <div className="space-y-2">
              {existingLicense ? (
                <ExistingDocRow
                  doc={existingLicense}
                  onRemove={onRemoveExistingDocument}
                />
              ) : null}
              <Input
                type="file"
                accept={ACCEPT_DOC}
                onChange={(e) =>
                  onDocumentsChange({
                    ...documents,
                    businessLicense: e.target.files?.[0] ?? null,
                  })
                }
              />
              {documents.businessLicense ? (
                <p className="text-[11px] text-[var(--frappe-text-muted)]">
                  Selected: {documents.businessLicense.name}
                </p>
              ) : null}
            </div>
          </FrappeField>

          <FrappeField
            label="Vertical agreement"
            hint="PDF preferred · max 10MB"
          >
            <div className="space-y-2">
              {existingAgreement ? (
                <ExistingDocRow
                  doc={existingAgreement}
                  onRemove={onRemoveExistingDocument}
                />
              ) : null}
              <Input
                type="file"
                accept={ACCEPT_AGREEMENT}
                onChange={(e) =>
                  onDocumentsChange({
                    ...documents,
                    agreement: e.target.files?.[0] ?? null,
                  })
                }
              />
              {documents.agreement ? (
                <p className="text-[11px] text-[var(--frappe-text-muted)]">
                  Selected: {documents.agreement.name}
                </p>
              ) : null}
            </div>
          </FrappeField>
        </EntityFormGrid>
      </EntityFormCard>

      <EntityFormCard
        title="Bank accounts"
        description="Add one or more settlement accounts for payments."
      >
        <div className="space-y-3">
          {banks.map((row, index) => (
            <div
              key={index}
              className="rounded-xl border border-[var(--frappe-border)] p-3"
            >
              <div className="mb-3 flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-[var(--frappe-text-muted)]">
                  Account {index + 1}
                </p>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-7 text-destructive"
                  onClick={() => removeBank(index)}
                  disabled={banks.length <= 1}
                >
                  <Trash2Icon className="size-3.5" />
                  Remove
                </Button>
              </div>
              <EntityFormGrid>
                <FrappeField label="Bank name">
                  <Input
                    value={row.bankName}
                    onChange={(e) =>
                      updateBank(index, "bankName", e.target.value)
                    }
                    placeholder="e.g. Commercial Bank of Ethiopia"
                  />
                </FrappeField>
                <FrappeField label="Account holder">
                  <Input
                    value={row.accountHolderName}
                    onChange={(e) =>
                      updateBank(index, "accountHolderName", e.target.value)
                    }
                    placeholder="Account holder name"
                  />
                </FrappeField>
                <FrappeField label="Account number" className="sm:col-span-2">
                  <Input
                    value={row.accountNumber}
                    onChange={(e) =>
                      updateBank(index, "accountNumber", e.target.value)
                    }
                    placeholder="Account number"
                  />
                </FrappeField>
              </EntityFormGrid>
            </div>
          ))}
          <Button type="button" size="sm" variant="outline" onClick={addBank}>
            <PlusIcon className="size-3.5" />
            Add bank account
          </Button>
        </div>
      </EntityFormCard>

      <EntityFormCard title="Notes" description="Internal notes for your team.">
        <EntityFormGrid>
          <FrappeField label="Notes" className="sm:col-span-2">
            <Textarea
              value={values.notes}
              onChange={(e) => onChange("notes", e.target.value)}
              rows={3}
              placeholder="Quality notes, logistics, preferred grades…"
            />
          </FrappeField>

          {showActiveToggle ? (
            <div className="flex items-center gap-2 sm:col-span-2">
              <Switch
                id="supplier-active"
                checked={values.isActive}
                onCheckedChange={(checked) => onChange("isActive", checked)}
              />
              <Label htmlFor="supplier-active">Active supplier</Label>
            </div>
          ) : null}
        </EntityFormGrid>
      </EntityFormCard>
    </div>
  );
}
