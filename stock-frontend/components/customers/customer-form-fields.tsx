"use client";

import { FrappeField } from "@/components/frappe";
import {
  EntityFormCard,
  EntityFormGrid,
  SegmentedChoice,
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
  CUSTOMER_MARKET_OPTIONS,
  CUSTOMER_PREFERRED_CURRENCY_OPTIONS,
  INCOTERM_OPTIONS,
  customerTypeSelectOptions,
  formatFileSize,
  isKnownPreferredCurrency,
  type CustomerAgreementDraft,
  type CustomerFormValues,
} from "@/lib/customers";
import type { CustomerDocument, CustomerMarket } from "@/lib/types";
import { Trash2Icon } from "lucide-react";
import { cn } from "@/lib/utils";

export type CustomerDocDrafts = {
  license: File | null;
};

export function CustomerFormFields({
  values,
  onChange,
  onMarketChange,
  agreement,
  onAgreementChange,
  documents,
  onDocumentsChange,
  existingAgreements = [],
  existingLicense,
  onRemoveExistingAgreement,
  showActiveToggle = false,
  autoFocusName = false,
  className,
}: {
  values: CustomerFormValues;
  onChange: <K extends keyof CustomerFormValues>(
    key: K,
    value: CustomerFormValues[K]
  ) => void;
  onMarketChange: (market: CustomerMarket) => void;
  agreement: CustomerAgreementDraft;
  onAgreementChange: (next: CustomerAgreementDraft) => void;
  documents: CustomerDocDrafts;
  onDocumentsChange: (next: CustomerDocDrafts) => void;
  existingAgreements?: CustomerDocument[];
  existingLicense?: CustomerDocument | null;
  onRemoveExistingAgreement?: (id: string) => void;
  showActiveToggle?: boolean;
  autoFocusName?: boolean;
  className?: string;
}) {
  const isInternational = values.market === "INTERNATIONAL";
  const isAgent = values.customerType === "AGENT";
  const currencySelectValue = isKnownPreferredCurrency(values.preferredCurrency)
    ? values.preferredCurrency.trim().toUpperCase()
    : values.preferredCurrency.trim()
      ? "OTHER"
      : "USD";
  const showCustomCurrency = currencySelectValue === "OTHER";

  return (
    <div className={cn("flex flex-col gap-4", className)}>
      <EntityFormCard
        title="Customer market"
        description="Choose local or international so the form shows only what you need."
      >
        <SegmentedChoice
          value={values.market}
          onChange={onMarketChange}
          options={CUSTOMER_MARKET_OPTIONS.map((option) => ({
            value: option.value,
            label: option.label,
            hint: option.description,
          }))}
        />
      </EntityFormCard>

      <EntityFormCard
        title="Basics"
        description="Name and how you reach this customer."
      >
        <EntityFormGrid>
          <FrappeField label="Customer name" required className="sm:col-span-2">
            <Input
              value={values.name}
              onChange={(e) => onChange("name", e.target.value)}
              required
              autoFocus={autoFocusName}
              placeholder="Full name or company"
            />
          </FrappeField>

          <FrappeField label="Customer type">
            <Select
              value={values.customerType}
              onValueChange={(v) => {
                const next = v as CustomerFormValues["customerType"];
                onChange("customerType", next);
                if (next !== "AGENT") {
                  onAgreementChange({ title: "", file: null });
                }
              }}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {customerTypeSelectOptions(values.customerType).map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FrappeField>

          <FrappeField
            label="Contact person"
            hint={
              isInternational
                ? "Buyer contact for export communication"
                : undefined
            }
          >
            <Input
              value={values.contactPerson}
              onChange={(e) => onChange("contactPerson", e.target.value)}
              placeholder="Optional"
            />
          </FrappeField>

          <FrappeField label="Phone">
            <Input
              value={values.phone}
              onChange={(e) => onChange("phone", e.target.value)}
              placeholder={isInternational ? "+1…" : "+251…"}
              inputMode="tel"
            />
          </FrappeField>

          {isInternational ? (
            <FrappeField
              label="Alternate phone"
              hint="Secondary contact or WhatsApp line"
            >
              <Input
                value={values.alternatePhone}
                onChange={(e) => onChange("alternatePhone", e.target.value)}
                placeholder="Optional"
                inputMode="tel"
              />
            </FrappeField>
          ) : null}

          <FrappeField label="Email">
            <Input
              type="email"
              value={values.email}
              onChange={(e) => onChange("email", e.target.value)}
              placeholder="name@example.com"
            />
          </FrappeField>

          {!isInternational ? (
            <FrappeField
              label="TIN"
              hint="Tax Identification Number for local customers"
            >
              <Input
                value={values.tinNumber}
                onChange={(e) => onChange("tinNumber", e.target.value)}
                placeholder="e.g. 0000000000"
              />
            </FrappeField>
          ) : null}
        </EntityFormGrid>
      </EntityFormCard>

      <EntityFormCard
        title="Location"
        description={
          isInternational
            ? "Country is required for export buyers."
            : "Where this local customer is based."
        }
      >
        <EntityFormGrid>
          <FrappeField label="Country" required={isInternational}>
            <Input
              value={values.country}
              onChange={(e) => onChange("country", e.target.value)}
              placeholder={isInternational ? "e.g. Japan" : "Ethiopia"}
              required={isInternational}
            />
          </FrappeField>

          <FrappeField
            label="City / town / district"
            hint="City, town, or district name"
          >
            <Input
              value={values.city}
              onChange={(e) => onChange("city", e.target.value)}
              placeholder="e.g. Addis Ababa, Hawassa"
            />
          </FrappeField>

          <FrappeField
            label={isInternational ? "State / province" : "Region"}
          >
            <Input
              value={values.region}
              onChange={(e) => onChange("region", e.target.value)}
              placeholder={
                isInternational ? "Optional" : "e.g. Sidama, Oromia"
              }
            />
          </FrappeField>

          <FrappeField label="Address" className="sm:col-span-2">
            <Textarea
              value={values.address}
              onChange={(e) => onChange("address", e.target.value)}
              rows={2}
              placeholder="Street, area, or landmark"
            />
          </FrappeField>
        </EntityFormGrid>
      </EntityFormCard>

      {!isInternational ? (
        <EntityFormCard
          title="Documents"
          description="Optional — you can register the customer without uploading these."
        >
          <EntityFormGrid>
            <FrappeField
              label="License"
              hint="Optional · JPEG, PNG, WebP, or PDF · max 10MB"
            >
              <div className="space-y-2">
                {existingLicense ? (
                  <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--frappe-border)] px-3 py-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm text-[var(--frappe-text)]">
                        {existingLicense.title || existingLicense.originalName}
                      </p>
                      <p className="text-[11px] text-[var(--frappe-text-muted)]">
                        {existingLicense.originalName} ·{" "}
                        {formatFileSize(existingLicense.sizeBytes)}
                      </p>
                    </div>
                    {onRemoveExistingAgreement ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="text-destructive"
                        onClick={() =>
                          onRemoveExistingAgreement(existingLicense.id)
                        }
                      >
                        <Trash2Icon className="size-3.5" />
                      </Button>
                    ) : null}
                  </div>
                ) : null}
                <Input
                  type="file"
                  accept=".pdf,image/jpeg,image/png,image/webp,application/pdf"
                  onChange={(e) =>
                    onDocumentsChange({
                      ...documents,
                      license: e.target.files?.[0] ?? null,
                    })
                  }
                />
                {documents.license ? (
                  <p className="text-[11px] text-[var(--frappe-text-muted)]">
                    Selected: {documents.license.name}
                  </p>
                ) : null}
              </div>
            </FrappeField>
          </EntityFormGrid>
        </EntityFormCard>
      ) : (
        <>
          <EntityFormCard
            title="Buyer identity"
            description="Company details used on export contracts, ECTA, and shipping docs."
          >
            <EntityFormGrid>
              <FrappeField
                label="Organization / company"
                hint="Legal name if different from the display name"
                className="sm:col-span-2"
              >
                <Input
                  value={values.organizationName}
                  onChange={(e) =>
                    onChange("organizationName", e.target.value)
                  }
                  placeholder="e.g. Pacific Roasters Ltd"
                />
              </FrappeField>

              <FrappeField
                label="Buyer code"
                hint="Internal or ECTA / buyer reference code"
              >
                <Input
                  value={values.buyerCode}
                  onChange={(e) => onChange("buyerCode", e.target.value)}
                  placeholder="e.g. BUY-JP-01"
                />
              </FrappeField>

              <FrappeField
                label="Registration / license no."
                hint="Foreign trade or company registration number"
              >
                <Input
                  value={values.tradeLicenseNumber}
                  onChange={(e) =>
                    onChange("tradeLicenseNumber", e.target.value)
                  }
                  placeholder="Optional"
                />
              </FrappeField>
            </EntityFormGrid>
          </EntityFormCard>

          <EntityFormCard
            title="Export defaults"
            description="Pre-fills new export contracts for this buyer."
          >
            <EntityFormGrid>
              <FrappeField label="Preferred currency" required>
                <Select
                  value={currencySelectValue}
                  onValueChange={(code) => {
                    if (code === "OTHER") {
                      onChange(
                        "preferredCurrency",
                        isKnownPreferredCurrency(values.preferredCurrency)
                          ? ""
                          : values.preferredCurrency
                      );
                      return;
                    }
                    onChange("preferredCurrency", code);
                  }}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Select currency" />
                  </SelectTrigger>
                  <SelectContent>
                    {CUSTOMER_PREFERRED_CURRENCY_OPTIONS.map((option) => (
                      <SelectItem key={option.code} value={option.code}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FrappeField>

              <FrappeField label="Preferred Incoterm">
                <Select
                  value={values.preferredIncoterm || "__none__"}
                  onValueChange={(v) =>
                    onChange("preferredIncoterm", v === "__none__" ? "" : v)
                  }
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Select…" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">Not set</SelectItem>
                    {INCOTERM_OPTIONS.map((term) => (
                      <SelectItem key={term} value={term}>
                        {term}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FrappeField>

              {showCustomCurrency ? (
                <FrappeField
                  label="Other currency code"
                  required
                  hint="ISO 3-letter code"
                  className="sm:col-span-2"
                >
                  <Input
                    value={
                      isKnownPreferredCurrency(values.preferredCurrency)
                        ? ""
                        : values.preferredCurrency
                    }
                    onChange={(e) =>
                      onChange(
                        "preferredCurrency",
                        e.target.value.toUpperCase().replace(/[^A-Z]/g, "")
                      )
                    }
                    maxLength={3}
                    placeholder="e.g. CAD"
                    required
                  />
                </FrappeField>
              ) : null}

              <FrappeField
                label="Destination port / city"
                className="sm:col-span-2"
              >
                <Input
                  value={values.destinationPort}
                  onChange={(e) =>
                    onChange("destinationPort", e.target.value)
                  }
                  placeholder="e.g. Yokohama"
                />
              </FrappeField>
            </EntityFormGrid>
          </EntityFormCard>
        </>
      )}

      <EntityFormCard
        title="Credit & notes"
        description={
          isInternational
            ? "Optional open-account limit for export receivables."
            : "Set a limit before allowing credit sales."
        }
      >
        <EntityFormGrid>
          <FrappeField
            label={`Credit limit (${values.preferredCurrency || "ETB"})`}
            hint="Leave empty to block credit sales until a limit is set"
          >
            <Input
              type="number"
              min={0}
              step="0.01"
              value={values.creditLimit}
              onChange={(e) => onChange("creditLimit", e.target.value)}
              placeholder="e.g. 500000"
            />
          </FrappeField>

          {showActiveToggle ? (
            <div className="flex items-end pb-1">
              <div className="flex items-center gap-2">
                <Switch
                  id="customer-active"
                  checked={values.isActive}
                  onCheckedChange={(checked) => onChange("isActive", checked)}
                />
                <Label htmlFor="customer-active">Active customer</Label>
              </div>
            </div>
          ) : (
            <div className="hidden sm:block" aria-hidden />
          )}

          <FrappeField label="Notes" className="sm:col-span-2">
            <Textarea
              value={values.notes}
              onChange={(e) => onChange("notes", e.target.value)}
              rows={3}
              placeholder="Internal notes (optional)"
            />
          </FrappeField>
        </EntityFormGrid>
      </EntityFormCard>

      {isAgent ? (
        <EntityFormCard
          title="Agent agreement"
          description="Optional signed agreement (PDF or image, max 10MB)."
        >
          {existingAgreements.length > 0 ? (
            <div className="space-y-2">
              {existingAgreements.map((doc) => (
                <div
                  key={doc.id}
                  className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--frappe-border)] px-3 py-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm text-[var(--frappe-text)]">
                      {doc.title || doc.originalName}
                    </p>
                    <p className="text-[11px] text-[var(--frappe-text-muted)]">
                      {doc.originalName} · {formatFileSize(doc.sizeBytes)}
                    </p>
                  </div>
                  {onRemoveExistingAgreement ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="text-destructive"
                      onClick={() => onRemoveExistingAgreement(doc.id)}
                    >
                      <Trash2Icon className="size-3.5" />
                    </Button>
                  ) : null}
                </div>
              ))}
            </div>
          ) : null}

          <EntityFormGrid>
            <FrappeField label="Document label">
              <Input
                value={agreement.title}
                onChange={(e) =>
                  onAgreementChange({ ...agreement, title: e.target.value })
                }
                placeholder="e.g. Agent agreement 2026"
              />
            </FrappeField>
            <FrappeField label="File">
              <Input
                type="file"
                accept=".pdf,image/jpeg,image/png,image/webp,application/pdf"
                onChange={(e) =>
                  onAgreementChange({
                    ...agreement,
                    file: e.target.files?.[0] ?? null,
                  })
                }
              />
              {agreement.file ? (
                <p className="mt-1 text-[11px] text-[var(--frappe-text-muted)]">
                  Selected: {agreement.file.name}
                </p>
              ) : null}
            </FrappeField>
          </EntityFormGrid>
        </EntityFormCard>
      ) : null}
    </div>
  );
}
