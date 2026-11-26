"use client";

import {
  FrappeField,
  FrappeFormGrid,
} from "@/components/frappe";
import {
  EntityFormCard,
  EntityFormGrid,
} from "@/components/shared/entity-form-layout";
import { EntitySelectField } from "@/components/shared/entity-select-field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  COFFEE_FORM_OPTIONS,
  COFFEE_GRADE_OPTIONS,
  COFFEE_PROCESS_OPTIONS,
  coffeeCropYearOptions,
  type LotFormValues,
} from "@/lib/lots";
import { cn } from "@/lib/utils";

const NONE = "__none__";

export function LotFormFields({
  values,
  onChange,
  forPurchase = false,
  catalogItems = [],
  locationOptions,
  locationLocked = false,
  autoFocusCode = false,
  className,
}: {
  values: LotFormValues;
  onChange: <K extends keyof LotFormValues>(
    key: K,
    value: LotFormValues[K]
  ) => void;
  forPurchase?: boolean;
  catalogItems?: { id: string; label: string }[];
  locationOptions: { id: string; label: string }[];
  locationLocked?: boolean;
  autoFocusCode?: boolean;
  className?: string;
}) {
  const cropYears = coffeeCropYearOptions();
  const cropYearValue = cropYears.includes(values.cropYear)
    ? values.cropYear
    : cropYears[0] ?? values.cropYear;
  const showNewProduct = forPurchase && !values.catalogItemId;

  return (
    <div className={cn("flex flex-col gap-4", className)}>
      <EntityFormCard
        title="Lot"
        description={
          forPurchase
            ? "Code becomes the product SKU. Quantity and quality are recorded on the purchase."
            : "Identity and opening stock for the new coffee lot."
        }
      >
        <EntityFormGrid>
          <FrappeField
            label={forPurchase ? "Code (SKU)" : "Code"}
            hint="Auto-filled — change before saving if needed."
          >
            <Input
              value={values.code}
              onChange={(e) => onChange("code", e.target.value)}
              placeholder="LOT-YYYY-0001"
              autoFocus={autoFocusCode}
            />
          </FrappeField>
          <FrappeField label="Crop year" required>
            <Select
              value={cropYearValue}
              onValueChange={(v) => onChange("cropYear", v)}
            >
              <SelectTrigger>
                <SelectValue placeholder="Select crop year" />
              </SelectTrigger>
              <SelectContent>
                {cropYears.map((year) => (
                  <SelectItem key={year} value={year}>
                    {year}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FrappeField>
          <FrappeField label="Form">
            <Select
              value={values.form}
              onValueChange={(v) => onChange("form", v)}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {COFFEE_FORM_OPTIONS.map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FrappeField>
          <FrappeField label="Grade">
            <Select
              value={values.grade}
              onValueChange={(v) => onChange("grade", v)}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {COFFEE_GRADE_OPTIONS.map((value) => (
                  <SelectItem key={value} value={value}>
                    {value}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FrappeField>
          {forPurchase ? null : (
            <FrappeField label="Opening qty (kg)">
              <Input
                type="number"
                min={0}
                step="0.001"
                value={values.quantity}
                onChange={(e) => onChange("quantity", e.target.value)}
              />
            </FrappeField>
          )}
        </EntityFormGrid>
      </EntityFormCard>

      <EntityFormCard
        title="Warehouse"
        description={
          forPurchase
            ? "Lot is opened at the purchase warehouse."
            : "Where the lot is received and held."
        }
      >
        <FrappeFormGrid columns={1}>
          <EntitySelectField
            label="Warehouse"
            required={forPurchase}
            value={values.locationId}
            onValueChange={(id) => onChange("locationId", id)}
            options={locationOptions}
            placeholder="Select warehouse"
            emptyMessage="No warehouses yet."
            disabled={locationLocked}
            stackedActions
          />
          {forPurchase ? (
            <>
              <FrappeField
                label="Coffee product"
                hint={
                  catalogItems.length === 0
                    ? "No coffee product at this warehouse yet — enter a name below."
                    : undefined
                }
              >
                <Select
                  value={values.catalogItemId || NONE}
                  onValueChange={(v) =>
                    onChange("catalogItemId", v === NONE ? "" : v)
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select coffee product" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE}>New coffee product</SelectItem>
                    {catalogItems.map((item) => (
                      <SelectItem key={item.id} value={item.id}>
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FrappeField>
              {showNewProduct ? (
                <FrappeField label="Product name" required>
                  <Input
                    value={values.productName}
                    onChange={(e) => onChange("productName", e.target.value)}
                    placeholder="e.g. Yirgacheffe G1"
                  />
                </FrappeField>
              ) : null}
            </>
          ) : null}
        </FrappeFormGrid>
      </EntityFormCard>

      <EntityFormCard
        title="Origin"
        description="Coffee source region — not the warehouse location."
      >
        <EntityFormGrid>
          <FrappeField label="Region">
            <Input
              value={values.region}
              onChange={(e) => onChange("region", e.target.value)}
              placeholder="e.g. Yirgacheffe"
            />
          </FrappeField>
          <FrappeField label="Zone">
            <Input
              value={values.zone}
              onChange={(e) => onChange("zone", e.target.value)}
            />
          </FrappeField>
          <FrappeField label="Woreda" fullWidth>
            <Input
              value={values.woreda}
              onChange={(e) => onChange("woreda", e.target.value)}
            />
          </FrappeField>
        </EntityFormGrid>
      </EntityFormCard>

      {forPurchase ? null : (
        <EntityFormCard title="Process & quality">
          <EntityFormGrid>
            <FrappeField label="Process">
              <Select
                value={
                  COFFEE_PROCESS_OPTIONS.includes(
                    values.processMethod as (typeof COFFEE_PROCESS_OPTIONS)[number]
                  )
                    ? values.processMethod
                    : values.processMethod || "Washed"
                }
                onValueChange={(v) => onChange("processMethod", v)}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select process" />
                </SelectTrigger>
                <SelectContent>
                  {COFFEE_PROCESS_OPTIONS.map((method) => (
                    <SelectItem key={method} value={method}>
                      {method}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FrappeField>
            <FrappeField label="Moisture %">
              <Input
                type="number"
                min={0}
                step="0.01"
                value={values.moisture}
                onChange={(e) => onChange("moisture", e.target.value)}
              />
            </FrappeField>
          </EntityFormGrid>
        </EntityFormCard>
      )}

      <EntityFormCard title="Notes">
        <FrappeField label="Notes" fullWidth>
          <Textarea
            value={values.notes}
            onChange={(e) => onChange("notes", e.target.value)}
            rows={2}
            placeholder="Optional"
          />
        </FrappeField>
      </EntityFormCard>
    </div>
  );
}
