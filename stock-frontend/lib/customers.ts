import type {
  Customer,
  CustomerDocumentKind,
  CustomerMarket,
  CustomerType,
  Incoterm,
} from "@/lib/types";
import { api } from "@/lib/api";

export const CUSTOMER_MARKET_OPTIONS: {
  value: CustomerMarket;
  label: string;
  description: string;
}[] = [
  {
    value: "LOCAL",
    label: "Local customer",
    description: "Domestic roast / retail / wholesale buyers in Ethiopia",
  },
  {
    value: "INTERNATIONAL",
    label: "International (export)",
    description: "Overseas importers and export contract buyers",
  },
];

export const CUSTOMER_TYPE_OPTIONS: { value: CustomerType; label: string }[] = [
  { value: "NORMAL", label: "Normal customer" },
  { value: "AGENT", label: "Agent" },
  { value: "WHOLESALE", label: "Wholesale" },
  { value: "CAFE", label: "Cafe" },
  { value: "OTHER", label: "Other" },
];

const LEGACY_TYPE_LABELS: Partial<Record<CustomerType, string>> = {
  RETAIL: "Retail",
};

export const INCOTERM_OPTIONS: Incoterm[] = [
  "FOB",
  "CIF",
  "CFR",
  "EXW",
  "FCA",
  "DAP",
];

/** Preferred settlement currencies for export / international customers. */
export const CUSTOMER_PREFERRED_CURRENCY_OPTIONS: {
  code: string;
  label: string;
}[] = [
  { code: "ETB", label: "ETB — Ethiopian Birr" },
  { code: "USD", label: "USD — US Dollar" },
  { code: "EUR", label: "EUR — Euro" },
  { code: "AED", label: "AED — UAE Dirham" },
  { code: "CNY", label: "CNY — Chinese Yuan" },
  { code: "GBP", label: "GBP — British Pound" },
  { code: "SAR", label: "SAR — Saudi Riyal" },
  { code: "JPY", label: "JPY — Japanese Yen" },
  { code: "CHF", label: "CHF — Swiss Franc" },
  { code: "OTHER", label: "Other…" },
];

export function isKnownPreferredCurrency(code: string): boolean {
  const normalized = code.trim().toUpperCase();
  return CUSTOMER_PREFERRED_CURRENCY_OPTIONS.some(
    (option) => option.code !== "OTHER" && option.code === normalized
  );
}

export function customerMarketLabel(market?: CustomerMarket | null): string {
  if (!market) return "Local";
  return (
    CUSTOMER_MARKET_OPTIONS.find((o) => o.value === market)?.label ?? market
  );
}

export function customerTypeLabel(type?: CustomerType | null): string {
  if (!type) return "—";
  return (
    CUSTOMER_TYPE_OPTIONS.find((o) => o.value === type)?.label ??
    LEGACY_TYPE_LABELS[type] ??
    type
  );
}

export function customerDocumentKindLabel(kind: CustomerDocumentKind): string {
  switch (kind) {
    case "AGENT_AGREEMENT":
      return "Agent agreement";
    case "OTHER":
      return "Document";
    default:
      return kind;
  }
}

export async function uploadCustomerDocument(
  customerId: string,
  kind: CustomerDocumentKind,
  file: File,
  title?: string
) {
  const form = new FormData();
  form.append("file", file);
  if (title?.trim()) form.append("title", title.trim());
  return api(`/customers/${customerId}/documents/${kind}`, {
    method: "POST",
    body: form,
  });
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function agingRiskBadgeVariant(
  risk?: string | null
): "outline" | "secondary" | "destructive" | "default" {
  if (!risk) return "outline";
  if (risk.includes("Highly")) return "destructive";
  if (risk.includes("High Risk")) return "destructive";
  if (risk.includes("Attention")) return "secondary";
  return "outline";
}

export interface CustomerFormValues {
  name: string;
  market: CustomerMarket;
  customerType: CustomerType;
  contactPerson: string;
  phone: string;
  alternatePhone: string;
  email: string;
  address: string;
  city: string;
  region: string;
  country: string;
  destinationPort: string;
  preferredIncoterm: string;
  preferredCurrency: string;
  tradeLicenseNumber: string;
  buyerCode: string;
  organizationName: string;
  tinNumber: string;
  notes: string;
  creditLimit: string;
  isActive: boolean;
}

export function emptyCustomerForm(
  market: CustomerMarket = "LOCAL"
): CustomerFormValues {
  return {
    name: "",
    market,
    customerType: "NORMAL",
    contactPerson: "",
    phone: "",
    alternatePhone: "",
    email: "",
    address: "",
    city: "",
    region: "",
    country: market === "LOCAL" ? "Ethiopia" : "",
    destinationPort: "",
    preferredIncoterm: market === "INTERNATIONAL" ? "FOB" : "",
    preferredCurrency: market === "INTERNATIONAL" ? "USD" : "ETB",
    tradeLicenseNumber: "",
    buyerCode: "",
    organizationName: "",
    tinNumber: "",
    notes: "",
    creditLimit: "",
    isActive: true,
  };
}

/** Keep market-dependent defaults in sync when switching local ↔ international. */
export function withCustomerMarket(
  values: CustomerFormValues,
  market: CustomerMarket
): CustomerFormValues {
  return {
    ...values,
    market,
    country:
      market === "LOCAL"
        ? values.country.trim() || "Ethiopia"
        : values.country === "Ethiopia"
          ? ""
          : values.country,
    preferredCurrency:
      market === "INTERNATIONAL"
        ? values.preferredCurrency.trim() || "USD"
        : values.preferredCurrency.trim() || "ETB",
    preferredIncoterm:
      market === "INTERNATIONAL"
        ? values.preferredIncoterm.trim() || "FOB"
        : values.preferredIncoterm,
    // TIN applies to local customers only.
    tinNumber: market === "LOCAL" ? values.tinNumber : "",
  };
}

export type CustomerAgreementDraft = {
  title: string;
  file: File | null;
};

/** Shared create/edit validation for Customer module and Sales quick-create. */
export function validateCustomerForm(
  values: CustomerFormValues,
  agreement?: CustomerAgreementDraft | null
): string | null {
  if (!values.name.trim()) return "Customer name is required";
  if (values.market === "INTERNATIONAL" && !values.country.trim()) {
    return "Country is required for international customers";
  }
  if (
    values.market === "INTERNATIONAL" &&
    !values.preferredCurrency.trim()
  ) {
    return "Preferred currency is required for export customers";
  }
  if (
    values.market === "INTERNATIONAL" &&
    !isKnownPreferredCurrency(values.preferredCurrency) &&
    !/^[A-Z]{3}$/.test(values.preferredCurrency.trim().toUpperCase())
  ) {
    return "Enter a valid 3-letter currency code (e.g. CAD)";
  }
  if (
    values.customerType === "AGENT" &&
    agreement?.title.trim() &&
    !agreement.file
  ) {
    return `Choose a file for “${agreement.title.trim()}”`;
  }
  return null;
}

export function customerFormFromRecord(c: Customer): CustomerFormValues {
  const market = c.market ?? "LOCAL";
  return {
    name: c.name ?? "",
    market,
    customerType: c.customerType ?? "NORMAL",
    contactPerson: c.contactPerson ?? "",
    phone: c.phone ?? "",
    alternatePhone: c.alternatePhone ?? "",
    email: c.email ?? "",
    address: c.address ?? "",
    city: c.city ?? "",
    region: c.region ?? "",
    country: c.country ?? (market === "LOCAL" ? "Ethiopia" : ""),
    destinationPort: c.destinationPort ?? "",
    preferredIncoterm: c.preferredIncoterm ?? "",
    preferredCurrency:
      c.preferredCurrency ?? (market === "INTERNATIONAL" ? "USD" : "ETB"),
    tradeLicenseNumber: c.tradeLicenseNumber ?? "",
    buyerCode: c.buyerCode ?? "",
    organizationName: c.organizationName ?? "",
    tinNumber: c.tinNumber ?? "",
    notes: c.notes ?? "",
    creditLimit:
      c.creditLimit != null && c.creditLimit !== ""
        ? String(Number(c.creditLimit))
        : "",
    isActive: c.isActive !== false,
  };
}

/** Options for the type select, including a legacy value if the record still uses one. */
export function customerTypeSelectOptions(
  current?: CustomerType | null
): { value: CustomerType; label: string }[] {
  const options = [...CUSTOMER_TYPE_OPTIONS];
  if (
    current &&
    !options.some((o) => o.value === current) &&
    LEGACY_TYPE_LABELS[current]
  ) {
    options.push({ value: current, label: LEGACY_TYPE_LABELS[current]! });
  }
  return options;
}

function opt(value: string): string | undefined {
  const t = value.trim();
  return t || undefined;
}

export function buildCustomerCreateBody(values: CustomerFormValues) {
  const limit = values.creditLimit.trim();
  return {
    name: values.name.trim(),
    market: values.market,
    customerType: values.customerType,
    contactPerson: opt(values.contactPerson),
    phone: opt(values.phone),
    alternatePhone: opt(values.alternatePhone),
    email: opt(values.email),
    address: opt(values.address),
    city: opt(values.city),
    region: opt(values.region),
    country: opt(values.country),
    destinationPort: opt(values.destinationPort),
    preferredIncoterm: opt(values.preferredIncoterm),
    preferredCurrency: opt(values.preferredCurrency)?.toUpperCase(),
    tradeLicenseNumber: opt(values.tradeLicenseNumber),
    buyerCode: opt(values.buyerCode),
    organizationName: opt(values.organizationName),
    tinNumber:
      values.market === "LOCAL" ? opt(values.tinNumber) : undefined,
    notes: opt(values.notes),
    creditLimit: limit !== "" ? Number(limit) : undefined,
  };
}

export function buildCustomerUpdateBody(values: CustomerFormValues) {
  const clearable = (value: string) => {
    const t = value.trim();
    return t || null;
  };
  const limit = values.creditLimit.trim();
  return {
    name: values.name.trim(),
    market: values.market,
    customerType: values.customerType,
    contactPerson: clearable(values.contactPerson),
    phone: clearable(values.phone),
    alternatePhone: clearable(values.alternatePhone),
    email: clearable(values.email),
    address: clearable(values.address),
    city: clearable(values.city),
    region: clearable(values.region),
    country: clearable(values.country),
    destinationPort: clearable(values.destinationPort),
    preferredIncoterm: clearable(values.preferredIncoterm),
    preferredCurrency: clearable(values.preferredCurrency)?.toUpperCase() ?? null,
    tradeLicenseNumber: clearable(values.tradeLicenseNumber),
    buyerCode: clearable(values.buyerCode),
    organizationName: clearable(values.organizationName),
    tinNumber:
      values.market === "LOCAL" ? clearable(values.tinNumber) : null,
    notes: clearable(values.notes),
    creditLimit: limit === "" ? null : Number(limit),
    isActive: values.isActive,
  };
}
