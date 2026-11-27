"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  CheckIcon,
  CircleIcon,
  CoffeeIcon,
  PackageIcon,
  ShipIcon,
  WalletIcon,
  WorkflowIcon,
} from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { PermissionGate } from "@/components/permission-gate";
import {
  FrappeButtonLink,
  FrappeButtonPrimary,
  FrappeButtonSecondary,
  FrappeField,
  FrappeFormGrid,
} from "@/components/frappe";
import {
  EntityFormCard,
  EntityFormGrid,
} from "@/components/shared/entity-form-layout";
import { EntitySelectField } from "@/components/shared/entity-select-field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useFetch } from "@/hooks/use-fetch";
import { useLocations } from "@/hooks/use-locations";
import { api } from "@/lib/api";
import {
  bankAccountSelectOptions,
  bankAccountsUrl,
} from "@/lib/bank-accounts";
import { apiList } from "@/lib/list-response";
import {
  CUSTOMER_PREFERRED_CURRENCY_OPTIONS,
  isKnownPreferredCurrency,
} from "@/lib/customers";
import {
  EXPORT_COFFEE_TYPE_OPTIONS,
  EXPORT_INCOTERM_OPTIONS,
  EXPORT_LOADING_PORT_OPTIONS,
  EXPORT_PAYMENT_TERM_OPTIONS,
  EXPORT_READINESS_STEPS,
  exportContractValue,
} from "@/lib/exports";
import { errorMessage, formatQty } from "@/lib/format";
import { buildCustomersListPath } from "@/lib/list-query";
import { COFFEE_GRADE_OPTIONS } from "@/lib/lots";
import type {
  BankAccount,
  Customer,
  ExportStoreLot,
  Incoterm,
  PaginatedResponse,
} from "@/lib/types";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

const NONE = "__none__";

export default function NewExportPage() {
  const router = useRouter();
  const search = useSearchParams();
  const queryLotId = search.get("lotId") ?? "";
  const queryQty = search.get("qty") ?? "";

  const { data: locations } = useLocations();
  const { data: storeLots, loading: lotsLoading } = useFetch(
    () => api<ExportStoreLot[]>("/exports/store"),
    []
  );
  const { data: customersPage } = useFetch(
    () =>
      api<PaginatedResponse<Customer>>(
        buildCustomersListPath({ market: "INTERNATIONAL" }, 1, 200)
      ),
    []
  );
  const { data: bankAccounts } = useFetch(
    () => apiList<BankAccount>(bankAccountsUrl("BANK")),
    []
  );

  const availableLots = useMemo(
    () =>
      (storeLots ?? []).filter(
        (lot) => lot.status !== "SHIPPED" && parseFloat(lot.quantityKg) > 0
      ),
    [storeLots]
  );

  const [selectedLotId, setSelectedLotId] = useState(queryLotId);
  const selectedLot =
    availableLots.find((lot) => lot.lotId === selectedLotId) ??
    (storeLots ?? []).find((lot) => lot.lotId === selectedLotId) ??
    null;

  const [customerId, setCustomerId] = useState("");
  const [buyerName, setBuyerName] = useState("");
  const [buyerCountry, setBuyerCountry] = useState("");
  const [orderNumber, setOrderNumber] = useState("");
  const [volumeKg, setVolumeKg] = useState(queryQty || "");
  const [allocateKg, setAllocateKg] = useState(queryQty || "");
  const [syncAllocate, setSyncAllocate] = useState(!queryQty);
  const [grade, setGrade] = useState("");
  const [coffeeType, setCoffeeType] = useState<string>(
    EXPORT_COFFEE_TYPE_OPTIONS[0]
  );
  const [origin, setOrigin] = useState("");
  const [pricePerKg, setPricePerKg] = useState("");
  const [currencyCode, setCurrencyCode] = useState("USD");
  const [incoterm, setIncoterm] = useState<Incoterm>("FOB");
  const [paymentTerms, setPaymentTerms] = useState("LC at sight");
  const [bankAccountId, setBankAccountId] = useState("");
  const [windowStart, setWindowStart] = useState("");
  const [windowEnd, setWindowEnd] = useState("");
  const [loadingPort, setLoadingPort] = useState("Djibouti");
  const [destination, setDestination] = useState("");
  const [containerNumber, setContainerNumber] = useState("");
  const [shippingDate, setShippingDate] = useState("");
  const [expectedArrival, setExpectedArrival] = useState("");
  const [stagingLocationId, setStagingLocationId] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [lotPrefillDone, setLotPrefillDone] = useState(false);

  const customers = customersPage?.data ?? [];
  const customerOptions = customers.map((c) => ({
    id: c.id,
    label: [c.name, c.country, c.organizationName, c.phone]
      .filter(Boolean)
      .join(" · "),
  }));
  const locationOptions = (locations ?? []).map((l) => ({
    id: l.id,
    label: `${l.name} (${l.type})`,
  }));
  const lotOptions = availableLots.map((lot) => ({
    id: lot.lotId,
    label: `${lot.lotCode} · ${lot.grade ?? "—"} · ${formatQty(lot.quantityKg)} kg${
      lot.locationName ? ` · ${lot.locationName}` : ""
    }`,
  }));
  const bankOptions = bankAccountSelectOptions(bankAccounts ?? [], bankAccountId);

  const contractValue = exportContractValue(volumeKg, pricePerKg);
  const currencyLabel = isKnownPreferredCurrency(currencyCode)
    ? currencyCode
    : currencyCode.trim().toUpperCase() || "USD";

  useEffect(() => {
    if (!selectedLot || lotPrefillDone) return;
    setVolumeKg((prev) => prev || selectedLot.quantityKg);
    setAllocateKg((prev) => prev || selectedLot.quantityKg);
    if (selectedLot.grade) setGrade(selectedLot.grade);
    if (selectedLot.doniyaLabel?.destination) {
      setDestination(selectedLot.doniyaLabel.destination);
    }
    if (selectedLot.doniyaLabel?.origin) {
      setOrigin(selectedLot.doniyaLabel.origin);
    }
    if (selectedLot.locationId) {
      setStagingLocationId(selectedLot.locationId);
    } else if (selectedLot.locationName) {
      const match = (locations ?? []).find(
        (l) => l.name === selectedLot.locationName
      );
      if (match) setStagingLocationId(match.id);
    }
    setLotPrefillDone(true);
  }, [selectedLot, lotPrefillDone, locations]);

  useEffect(() => {
    setLotPrefillDone(false);
  }, [selectedLotId]);

  function onVolumeChange(next: string) {
    setVolumeKg(next);
    if (syncAllocate) setAllocateKg(next);
  }

  function onCustomerChange(id: string) {
    setCustomerId(id);
    const customer = customers.find((c) => c.id === id);
    if (!customer) return;
    if (!buyerName.trim()) setBuyerName(customer.name);
    if (!buyerCountry.trim() && customer.country) {
      setBuyerCountry(customer.country);
    }
    if (!destination.trim() && customer.destinationPort) {
      setDestination(customer.destinationPort);
    }
    if (customer.preferredIncoterm) {
      setIncoterm(customer.preferredIncoterm as Incoterm);
    }
    if (customer.preferredCurrency) {
      setCurrencyCode(customer.preferredCurrency);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!buyerName.trim()) {
      toast.error("Enter the buyer name");
      return;
    }
    const volume = parseFloat(volumeKg);
    const price = parseFloat(pricePerKg);
    if (!(volume > 0)) {
      toast.error("Enter a contract volume in kg");
      return;
    }
    if (!(price >= 0) || Number.isNaN(price)) {
      toast.error("Enter a valid price per kg");
      return;
    }
    if (!selectedLotId) {
      toast.error("Select an export-store lot to allocate");
      return;
    }
    const allocate = parseFloat(allocateKg || volumeKg);
    if (!(allocate > 0)) {
      toast.error("Enter the quantity to allocate from the lot");
      return;
    }
    if (selectedLot && allocate > parseFloat(selectedLot.quantityKg) + 1e-6) {
      toast.error(
        `Allocate at most ${formatQty(selectedLot.quantityKg)} kg from this lot`
      );
      return;
    }
    if (windowStart && windowEnd && windowStart > windowEnd) {
      toast.error("Ship window end must be on or after the start date");
      return;
    }
    if (shippingDate && expectedArrival && shippingDate > expectedArrival) {
      toast.error("Expected arrival must be on or after the shipping date");
      return;
    }

    setSaving(true);
    try {
      const created = await api<{ id: string; contractNumber?: string }>(
        "/exports",
        {
          method: "POST",
          body: {
            buyerName: buyerName.trim(),
            buyerCountry: buyerCountry.trim() || undefined,
            customerId: customerId || undefined,
            orderNumber: orderNumber.trim() || undefined,
            volumeKg: volume,
            grade: grade.trim() || undefined,
            coffeeType: coffeeType.trim() || undefined,
            origin: origin.trim() || undefined,
            pricePerKg: price,
            currencyCode: currencyLabel,
            incoterm,
            paymentTerms: paymentTerms.trim() || undefined,
            loadingPort: loadingPort.trim() || undefined,
            windowStart: windowStart || undefined,
            windowEnd: windowEnd || undefined,
            destination: destination.trim() || undefined,
            containerNumber: containerNumber.trim() || undefined,
            shippingDate: shippingDate || undefined,
            expectedArrival: expectedArrival || undefined,
            stagingLocationId: stagingLocationId || undefined,
            bankAccountId: bankAccountId || undefined,
            notes: notes.trim() || undefined,
          },
        }
      );

      await api(`/exports/store/${selectedLotId}/attach`, {
        method: "POST",
        body: {
          contractId: created.id,
          quantityKg: allocate,
        },
      });

      toast.success(
        created.contractNumber
          ? `${created.contractNumber} created and linked to the export lot`
          : "Contract created and linked to the export lot"
      );
      router.push(`/exports/lots/${selectedLotId}`);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  const cancelHref = queryLotId ? `/exports/lots/${queryLotId}` : "/exports";

  return (
    <AppShell
      title="New export contract"
      subtitle="International buyer contract linked to export-store coffee"
      variant="form"
      breadcrumbs={[
        { label: "Operations", href: "/dashboard" },
        { label: "Exports", href: "/exports" },
        ...(queryLotId
          ? [
              {
                label: selectedLot?.lotCode ?? "Lot",
                href: `/exports/lots/${queryLotId}`,
              },
            ]
          : []),
        { label: "New contract" },
      ]}
      actions={<FrappeButtonLink href={cancelHref}>← Cancel</FrappeButtonLink>}
    >
      <PermissionGate permission="export.write">
        <form
          onSubmit={(event) => void handleSubmit(event)}
          className="mx-auto max-w-4xl space-y-5 pb-8"
        >
          <section className="overflow-hidden rounded-2xl border border-[var(--frappe-border)] bg-[var(--frappe-surface)]">
            <div className="border-b border-[var(--frappe-border)] bg-gradient-to-br from-[var(--csolve-moss)]/[0.08] to-transparent px-5 py-4">
              <p className="text-xs font-medium uppercase tracking-wide text-[var(--frappe-text-muted)]">
                Export procedure
              </p>
              <p className="mt-1 text-sm text-[var(--frappe-text-muted)]">
                Contract is step 2. Documents, ECTA, and shipment continue on the
                export lot after save.
              </p>
              <ol className="mt-4 flex gap-2 overflow-x-auto pb-1">
                {EXPORT_READINESS_STEPS.map((step, index) => {
                  const done = index === 0;
                  const current = step.key === "CONTRACT";
                  return (
                    <li
                      key={step.key}
                      className={cn(
                        "min-w-[7.5rem] shrink-0 rounded-xl border px-3 py-2",
                        done && "border-emerald-500/35 bg-emerald-500/[0.08]",
                        current &&
                          "border-[var(--csolve-moss)] bg-[var(--csolve-moss)]/[0.08] ring-1 ring-[var(--csolve-moss)]/20",
                        !done &&
                          !current &&
                          "border-[var(--frappe-border)] opacity-70"
                      )}
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className={cn(
                            "flex size-5 shrink-0 items-center justify-center rounded-full",
                            done && "bg-emerald-600 text-white",
                            current &&
                              "bg-[var(--csolve-moss)] text-[var(--csolve-parchment)]",
                            !done &&
                              !current &&
                              "bg-[var(--frappe-border)] text-[var(--frappe-text-muted)]"
                          )}
                        >
                          {done ? (
                            <CheckIcon className="size-3" strokeWidth={2.5} />
                          ) : (
                            <CircleIcon className="size-2.5" />
                          )}
                        </span>
                        <div className="min-w-0">
                          <p className="text-[10px] uppercase tracking-wide text-[var(--frappe-text-muted)]">
                            {index + 1}
                          </p>
                          <p className="truncate text-xs font-semibold">
                            {step.label}
                          </p>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ol>
            </div>
          </section>

          <EntityFormCard
            title="Export lot"
            description="Reserve coffee from an export-store lot. Required shipping documents stay on that lot."
          >
            <div className="mb-1 flex items-center gap-2 text-[var(--csolve-moss)]">
              <PackageIcon className="size-4" />
              <span className="text-xs font-medium uppercase tracking-wide">
                Allocation
              </span>
            </div>
            <EntityFormGrid>
              <EntitySelectField
                label="Export store lot"
                required
                value={selectedLotId}
                onValueChange={setSelectedLotId}
                options={lotOptions}
                listHref="/exports"
                listLabel="Export lots"
                emptyMessage={
                  lotsLoading
                    ? "Loading export lots…"
                    : "No export-store coffee available. Finish packaging first."
                }
                disabled={Boolean(queryLotId)}
                loading={lotsLoading}
                stackedActions
              />
              <FrappeField
                label="Allocate kg"
                required
                hint={
                  syncAllocate
                    ? "Matches contract volume"
                    : "Independent of contract volume"
                }
              >
                <Input
                  type="number"
                  min="0.001"
                  step="any"
                  value={allocateKg}
                  onChange={(e) => {
                    setSyncAllocate(false);
                    setAllocateKg(e.target.value);
                  }}
                  required
                />
              </FrappeField>
            </EntityFormGrid>
            {selectedLot ? (
              <div className="mt-4 grid gap-2 rounded-xl border border-[var(--frappe-border)] bg-[var(--frappe-bg)]/40 p-3 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <p className="text-[11px] uppercase tracking-wide text-[var(--frappe-text-muted)]">
                    Lot
                  </p>
                  <Link
                    href={`/exports/lots/${selectedLot.lotId}`}
                    className="text-sm font-semibold text-[var(--frappe-primary)] hover:underline"
                  >
                    {selectedLot.lotCode}
                  </Link>
                </div>
                <div>
                  <p className="text-[11px] uppercase tracking-wide text-[var(--frappe-text-muted)]">
                    Available
                  </p>
                  <p className="text-sm font-semibold tabular-nums">
                    {formatQty(selectedLot.quantityKg)} kg
                  </p>
                </div>
                <div>
                  <p className="text-[11px] uppercase tracking-wide text-[var(--frappe-text-muted)]">
                    Grade
                  </p>
                  <p className="text-sm font-semibold">
                    {selectedLot.grade ?? "—"}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] uppercase tracking-wide text-[var(--frappe-text-muted)]">
                    Batch
                  </p>
                  <p className="text-sm font-semibold">
                    {selectedLot.runNumber ?? "—"}
                  </p>
                </div>
              </div>
            ) : null}
          </EntityFormCard>

          <EntityFormCard
            title="Buyer"
            description="Importer details for the commercial contract."
          >
            <div className="mb-1 flex items-center gap-2 text-[var(--csolve-moss)]">
              <WorkflowIcon className="size-4" />
              <span className="text-xs font-medium uppercase tracking-wide">
                Parties
              </span>
            </div>
            <EntityFormGrid>
              <EntitySelectField
                label="Export customer"
                value={customerId}
                onValueChange={onCustomerChange}
                options={customerOptions}
                listHref="/customers?market=INTERNATIONAL"
                listLabel="Export customers"
                emptyMessage="Optional — select a customer or type the buyer name."
                hint="Fills buyer, country, destination, currency, and Incoterm when set."
                stackedActions
              />
              <FrappeField label="Buyer name" required>
                <Input
                  value={buyerName}
                  onChange={(e) => setBuyerName(e.target.value)}
                  placeholder="Buyer / importer"
                  required
                />
              </FrappeField>
              <FrappeField label="Buyer country">
                <Input
                  value={buyerCountry}
                  onChange={(e) => setBuyerCountry(e.target.value)}
                  placeholder="e.g. Germany"
                />
              </FrappeField>
              <FrappeField label="Buyer PO / order #">
                <Input
                  value={orderNumber}
                  onChange={(e) => setOrderNumber(e.target.value)}
                  placeholder="Optional reference"
                />
              </FrappeField>
            </EntityFormGrid>
          </EntityFormCard>

          <EntityFormCard
            title="Coffee specification"
            description="Quality and volume committed on the contract."
          >
            <div className="mb-1 flex items-center gap-2 text-[var(--csolve-moss)]">
              <CoffeeIcon className="size-4" />
              <span className="text-xs font-medium uppercase tracking-wide">
                Product
              </span>
            </div>
            <EntityFormGrid>
              <FrappeField label="Coffee type">
                <Select value={coffeeType} onValueChange={setCoffeeType}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select…" />
                  </SelectTrigger>
                  <SelectContent>
                    {EXPORT_COFFEE_TYPE_OPTIONS.map((type) => (
                      <SelectItem key={type} value={type}>
                        {type}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FrappeField>
              <FrappeField label="Grade">
                <Select
                  value={grade || NONE}
                  onValueChange={(v) => setGrade(v === NONE ? "" : v)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select grade…" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE}>Not set</SelectItem>
                    {COFFEE_GRADE_OPTIONS.map((option) => (
                      <SelectItem key={option} value={option}>
                        {option}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FrappeField>
              <FrappeField label="Origin">
                <Input
                  value={origin}
                  onChange={(e) => setOrigin(e.target.value)}
                  placeholder="Region / zone"
                />
              </FrappeField>
              <FrappeField label="Contract volume (kg)" required>
                <Input
                  type="number"
                  min="0.001"
                  step="any"
                  value={volumeKg}
                  onChange={(e) => onVolumeChange(e.target.value)}
                  required
                />
              </FrappeField>
            </EntityFormGrid>
          </EntityFormCard>

          <EntityFormCard
            title="Pricing & payment"
            description="Unit price, currency, Incoterm, and settlement terms."
          >
            <div className="mb-1 flex items-center gap-2 text-[var(--csolve-moss)]">
              <WalletIcon className="size-4" />
              <span className="text-xs font-medium uppercase tracking-wide">
                Commercial
              </span>
            </div>
            <EntityFormGrid>
              <FrappeField label="Price / kg" required>
                <Input
                  type="number"
                  min="0"
                  step="any"
                  value={pricePerKg}
                  onChange={(e) => setPricePerKg(e.target.value)}
                  placeholder="0.00"
                  required
                />
              </FrappeField>
              <FrappeField label="Currency">
                <Select
                  value={
                    isKnownPreferredCurrency(currencyCode)
                      ? currencyCode
                      : "OTHER"
                  }
                  onValueChange={(v) => {
                    if (v === "OTHER") {
                      setCurrencyCode(
                        isKnownPreferredCurrency(currencyCode)
                          ? ""
                          : currencyCode
                      );
                      return;
                    }
                    setCurrencyCode(v);
                  }}
                >
                  <SelectTrigger>
                    <SelectValue />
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
              {!isKnownPreferredCurrency(currencyCode) ? (
                <FrappeField label="Custom currency (ISO)">
                  <Input
                    value={currencyCode}
                    onChange={(e) =>
                      setCurrencyCode(e.target.value.toUpperCase())
                    }
                    maxLength={3}
                    placeholder="USD"
                  />
                </FrappeField>
              ) : null}
              <FrappeField label="Incoterm">
                <Select
                  value={incoterm}
                  onValueChange={(v) => setIncoterm(v as Incoterm)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {EXPORT_INCOTERM_OPTIONS.map((term) => (
                      <SelectItem key={term} value={term}>
                        {term}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FrappeField>
              <FrappeField label="Payment terms">
                <Select value={paymentTerms} onValueChange={setPaymentTerms}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select terms…" />
                  </SelectTrigger>
                  <SelectContent>
                    {EXPORT_PAYMENT_TERM_OPTIONS.map((term) => (
                      <SelectItem key={term} value={term}>
                        {term}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FrappeField>
              <EntitySelectField
                label="Receiving bank"
                value={bankAccountId}
                onValueChange={setBankAccountId}
                options={bankOptions}
                listHref="/banks"
                listLabel="Banks"
                emptyMessage="Optional FX / export proceeds account."
                stackedActions
              />
            </EntityFormGrid>
            <div className="mt-4 rounded-xl border border-[var(--csolve-moss)]/25 bg-[var(--csolve-moss)]/[0.06] px-4 py-3">
              <p className="text-xs uppercase tracking-wide text-[var(--frappe-text-muted)]">
                Contract value
              </p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-[var(--frappe-text)]">
                {contractValue != null
                  ? `${contractValue.toLocaleString(undefined, {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })} ${currencyLabel}`
                  : "—"}
              </p>
              <p className="mt-0.5 text-xs text-[var(--frappe-text-muted)]">
                Volume × price / kg
              </p>
            </div>
          </EntityFormCard>

          <EntityFormCard
            title="Shipment & logistics"
            description="Loading port, destination, and shipping window."
          >
            <div className="mb-1 flex items-center gap-2 text-[var(--csolve-moss)]">
              <ShipIcon className="size-4" />
              <span className="text-xs font-medium uppercase tracking-wide">
                Logistics
              </span>
            </div>
            <EntityFormGrid>
              <FrappeField label="Loading port">
                <Select
                  value={
                    EXPORT_LOADING_PORT_OPTIONS.includes(
                      loadingPort as (typeof EXPORT_LOADING_PORT_OPTIONS)[number]
                    )
                      ? loadingPort
                      : loadingPort
                        ? "OTHER"
                        : "Djibouti"
                  }
                  onValueChange={(v) => {
                    if (v === "OTHER") {
                      setLoadingPort(
                        EXPORT_LOADING_PORT_OPTIONS.includes(
                          loadingPort as (typeof EXPORT_LOADING_PORT_OPTIONS)[number]
                        )
                          ? ""
                          : loadingPort
                      );
                      return;
                    }
                    setLoadingPort(v);
                  }}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select port…" />
                  </SelectTrigger>
                  <SelectContent>
                    {EXPORT_LOADING_PORT_OPTIONS.map((port) => (
                      <SelectItem key={port} value={port}>
                        {port}
                      </SelectItem>
                    ))}
                    <SelectItem value="OTHER">Other…</SelectItem>
                  </SelectContent>
                </Select>
              </FrappeField>
              {!EXPORT_LOADING_PORT_OPTIONS.includes(
                loadingPort as (typeof EXPORT_LOADING_PORT_OPTIONS)[number]
              ) ? (
                <FrappeField label="Custom loading port">
                  <Input
                    value={loadingPort}
                    onChange={(e) => setLoadingPort(e.target.value)}
                    placeholder="Port name"
                  />
                </FrappeField>
              ) : null}
              <FrappeField label="Destination port / city">
                <Input
                  value={destination}
                  onChange={(e) => setDestination(e.target.value)}
                  placeholder="Discharge port or city"
                />
              </FrappeField>
              <FrappeField label="Ship window start">
                <Input
                  type="date"
                  value={windowStart}
                  onChange={(e) => setWindowStart(e.target.value)}
                />
              </FrappeField>
              <FrappeField label="Ship window end">
                <Input
                  type="date"
                  value={windowEnd}
                  onChange={(e) => setWindowEnd(e.target.value)}
                />
              </FrappeField>
              <FrappeField label="Shipping date">
                <Input
                  type="date"
                  value={shippingDate}
                  onChange={(e) => setShippingDate(e.target.value)}
                />
              </FrappeField>
              <FrappeField label="Expected arrival">
                <Input
                  type="date"
                  value={expectedArrival}
                  onChange={(e) => setExpectedArrival(e.target.value)}
                />
              </FrappeField>
              <FrappeField label="Container #">
                <Input
                  value={containerNumber}
                  onChange={(e) => setContainerNumber(e.target.value)}
                  placeholder="Optional"
                />
              </FrappeField>
              <EntitySelectField
                label="Staging location"
                value={stagingLocationId}
                onValueChange={setStagingLocationId}
                options={locationOptions}
                listHref="/locations"
                listLabel="Locations"
                emptyMessage="Optional staging warehouse."
                stackedActions
              />
            </EntityFormGrid>
            <FrappeFormGrid columns={1} className="mt-4">
              <FrappeField label="Notes" fullWidth>
                <Textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  rows={3}
                  placeholder="Special instructions, bag marks, quality clauses…"
                />
              </FrappeField>
            </FrappeFormGrid>
          </EntityFormCard>

          <div className="sticky bottom-0 z-10 -mx-1 flex flex-wrap items-center justify-end gap-2 rounded-2xl border border-[var(--frappe-border)] bg-[var(--frappe-surface)]/95 px-5 py-4 backdrop-blur-sm">
            <FrappeButtonSecondary asChild>
              <Link href={cancelHref}>Cancel</Link>
            </FrappeButtonSecondary>
            <FrappeButtonPrimary type="submit" disabled={saving || lotsLoading}>
              {saving ? "Creating…" : "Create contract & attach lot"}
            </FrappeButtonPrimary>
          </div>
        </form>
      </PermissionGate>
    </AppShell>
  );
}
