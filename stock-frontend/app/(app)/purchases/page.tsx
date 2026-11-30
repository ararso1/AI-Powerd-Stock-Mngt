"use client";

import { useState } from "react";
import { AppShell } from "@/components/app-shell";
import { DataCardTable } from "@/components/shared/data-card-table";
import { PageLoading } from "@/components/shared/page-loading";
import { PermissionGate } from "@/components/permission-gate";
import {
  FrappeFilterBar,
  FrappeListToolbar,
  FrappeButtonPrimary,
} from "@/components/frappe";
import { DateRangeFilter } from "@/components/shared/date-range-filter";
import { ListSearchField } from "@/components/shared/list-search-field";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { formatMoney, formatDate, formatQty } from "@/lib/format";
import { documentTotal, paymentMethodLabel } from "@/lib/document-utils";
import { kgToFarasula } from "@/lib/farasula";
import { buildPurchasesListPath } from "@/lib/list-query";
import { purchaseTypeLabel } from "@/lib/purchases";
import { calculateSupplierWht } from "@/lib/supplier-wht";
import { usePaginatedList } from "@/hooks/use-paginated-list";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { PlusIcon } from "lucide-react";

import type { Purchase, PurchaseListTotals, PurchaseType } from "@/lib/types";
import { ListPageTotals } from "@/components/shared/list-page-totals";

type PurchaseRow = Pick<
  Purchase,
  | "id"
  | "paymentMethod"
  | "purchaseType"
  | "total"
  | "subtotal"
  | "totalAmount"
  | "whtAmount"
  | "netPayable"
  | "createdAt"
  | "supplier"
  | "location"
  | "bankAccount"
  | "status"
  | "lines"
>;

function purchaseFarasula(row: PurchaseRow): number {
  const kg = (row.lines ?? []).reduce((sum, line) => {
    const qty = parseFloat(line.quantity);
    return sum + (Number.isFinite(qty) ? qty : 0);
  }, 0);
  return kgToFarasula(kg);
}

const ALL = "__all__";

export default function PurchasesPage() {
  const searchParams = useSearchParams();
  const initialPurchaseType =
    (searchParams.get("purchaseType") as PurchaseType | null) ?? "";
  const [search, setSearch] = useState("");
  const [includeVoided, setIncludeVoided] = useState(false);
  const [purchaseType, setPurchaseType] = useState<PurchaseType | "">(
    initialPurchaseType
  );
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const debouncedSearch = useDebouncedValue(search);
  const { rows, meta, totals, setPage, setLimit, loading } = usePaginatedList<
    PurchaseRow,
    PurchaseListTotals
  >(
    (page, limit) =>
      buildPurchasesListPath(
        {
          from: from || undefined,
          to: to || undefined,
          includeVoided,
          purchaseType: purchaseType || undefined,
          search: debouncedSearch || undefined,
        },
        page,
        limit
      ),
    [from, to, includeVoided, purchaseType, debouncedSearch]
  );

  return (
    <AppShell
      title="Purchase"
      subtitle="Receive at our warehouse · coffee lots · ECTA quality"
      breadcrumbs={[{ label: "Stock", href: "/dashboard" }, { label: "Purchase" }]}
      actions={
        <PermissionGate permission="purchase.write">
          <FrappeButtonPrimary asChild>
            <Link href="/purchases/new">
              <PlusIcon className="size-3.5" />
              Add Purchase
            </Link>
          </FrappeButtonPrimary>
        </PermissionGate>
      }
    >
      <PermissionGate permission="purchase.read">
        <FrappeFilterBar>
          <ListSearchField
            value={search}
            onChange={setSearch}
            placeholder="Search purchases..."
          />
          <DateRangeFilter
            from={from}
            to={to}
            onFromChange={setFrom}
            onToChange={setTo}
          />
          <div className="grid gap-2">
            <Label className="text-sm text-[var(--frappe-text-muted)]">
              Purchase type
            </Label>
            <Select
              value={purchaseType || ALL}
              onValueChange={(v) =>
                setPurchaseType(v === ALL ? "" : (v as PurchaseType))
              }
            >
              <SelectTrigger className="w-full max-w-full sm:w-[180px]">
                <SelectValue placeholder="All types" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All types</SelectItem>
                <SelectItem value="LOCAL">Local market</SelectItem>
                <SelectItem value="EXPORT">Export</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-center gap-2">
            <Switch
              id="purchase-include-voided"
              checked={includeVoided}
              onCheckedChange={setIncludeVoided}
            />
            <Label
              htmlFor="purchase-include-voided"
              className="text-sm font-normal text-[var(--frappe-text)]"
            >
              Include voided
            </Label>
          </div>
        </FrappeFilterBar>
        <FrappeListToolbar>
          <span className="text-[var(--frappe-text-muted)]">
            {meta.total} record{meta.total === 1 ? "" : "s"}
          </span>
          {totals ? (
            <ListPageTotals
              items={[
                { label: "Gross", value: formatMoney(totals.total) },
                ...(totals.whtAmount != null
                  ? [
                      {
                        label: "WHT 3%",
                        value: formatMoney(totals.whtAmount),
                      },
                    ]
                  : []),
                ...(totals.netPayable != null
                  ? [
                      {
                        label: "Net payable",
                        value: formatMoney(totals.netPayable),
                      },
                    ]
                  : []),
                ...(totals.paidAmount != null
                  ? [
                      {
                        label: "Paid",
                        value: formatMoney(totals.paidAmount),
                      },
                    ]
                  : []),
              ]}
            />
          ) : null}
        </FrappeListToolbar>
        {loading ? (
          <PageLoading />
        ) : (
          <DataCardTable
            rows={rows}
            emptyTitle="Nothing to show"
            emptyDescription="Create your first purchase to receive stock."
            pagination={{
              meta,
              onPageChange: setPage,
              onLimitChange: setLimit,
              disabled: loading,
            }}
            columns={[
              {
                key: "id",
                header: "ID",
                cell: (r) => (
                  <Link
                    href={`/purchases/${r.id}`}
                    className="font-medium text-[var(--frappe-primary)] hover:underline"
                  >
                    {r.id.slice(0, 8)}…
                  </Link>
                ),
              },
              {
                key: "date",
                header: "Date",
                cell: (r) => formatDate(r.createdAt),
              },
              {
                key: "supplier",
                header: "Supplier",
                cell: (r) =>
                  r.supplier?.name ? (
                    <Link
                      href={`/purchases/${r.id}`}
                      className="hover:text-[var(--frappe-primary)] hover:underline"
                    >
                      {r.supplier.name}
                    </Link>
                  ) : (
                    "—"
                  ),
              },
              {
                key: "location",
                header: "Warehouse",
                cell: (r) => r.location?.name ?? "—",
              },
              {
                key: "purchaseType",
                header: "Type",
                cell: (r) => purchaseTypeLabel(r.purchaseType),
              },
              {
                key: "payment",
                header: "Payment",
                cell: (r) => paymentMethodLabel(r.paymentMethod),
              },
              {
                key: "farasula",
                header: "Farasula",
                className: "text-right tabular-nums",
                cell: (r) => formatQty(purchaseFarasula(r)),
              },
              {
                key: "status",
                header: "Status",
                cell: (r) =>
                  r.status === "VOIDED" ? (
                    <Badge variant="secondary">Voided</Badge>
                  ) : (
                    "Posted"
                  ),
              },
              {
                key: "total",
                header: "Gross",
                className: "text-right",
                cell: (r) => formatMoney(documentTotal(r)),
              },
              {
                key: "whtAmount",
                header: "WHT 3%",
                className: "text-right",
                cell: (r) => {
                  const fallback = calculateSupplierWht(
                    parseFloat(documentTotal(r) ?? "0")
                  );
                  return formatMoney(
                    r.whtAmount ?? fallback.whtAmount.toFixed(2)
                  );
                },
              },
              {
                key: "netPayable",
                header: "Net payable",
                className: "text-right",
                cell: (r) => {
                  const fallback = calculateSupplierWht(
                    parseFloat(documentTotal(r) ?? "0")
                  );
                  return formatMoney(
                    r.netPayable ?? fallback.netPayable.toFixed(2)
                  );
                },
              },
            ]}
          />
        )}
      </PermissionGate>
    </AppShell>
  );
}
