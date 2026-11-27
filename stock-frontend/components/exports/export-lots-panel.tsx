"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { LayoutGridIcon, ListIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { PageLoading } from "@/components/shared/page-loading";
import { DataCardTable } from "@/components/shared/data-card-table";
import {
  EXPORT_READINESS_STEPS,
  exportDocsProgress,
  exportHasContract,
  exportHasEcta,
  exportReadiness,
  exportReadinessClass,
  exportReadinessLabel,
  type ExportReadiness,
} from "@/lib/exports";
import { formatQty } from "@/lib/format";
import { useAuth } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import type { ExportStoreLot } from "@/lib/types";
import { useFetch } from "@/hooks/use-fetch";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";

type ViewMode = "grid" | "list";
const ALL = "__all__";

function Metric({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <p className="text-xs text-[var(--frappe-text-muted)]">{label}</p>
      <p className="mt-0.5 text-sm font-medium">{value}</p>
    </div>
  );
}

function StatusChips({ row }: { row: ExportStoreLot }) {
  const readiness = row.readiness ?? exportReadiness(row);
  const docs = exportDocsProgress(row.documents);
  return (
    <div className="flex flex-wrap gap-1.5">
      <Badge className={exportReadinessClass(readiness)}>
        {exportReadinessLabel(readiness)}
      </Badge>
      <Badge variant="outline">
        Contract {exportHasContract(row) ? "✓" : "—"}
      </Badge>
      <Badge variant="outline">
        Docs {docs.attached}/{docs.total}
      </Badge>
      <Badge variant="outline">
        ECTA {exportHasEcta(row) ? "✓" : "—"}
      </Badge>
    </div>
  );
}

function LotCard({
  row,
  canOpenDetail,
}: {
  row: ExportStoreLot;
  canOpenDetail: boolean;
}) {
  const readiness = row.readiness ?? exportReadiness(row);
  const docs = exportDocsProgress(row.documents);
  return (
    <article className="rounded-xl border border-[var(--frappe-border)] bg-[var(--frappe-surface)] p-4">
      <div className="flex items-start gap-3">
        <div className="min-w-0">
          {canOpenDetail ? (
            <Link
              href={`/exports/lots/${row.lotId}`}
              className="font-semibold text-[var(--frappe-primary)] hover:underline"
            >
              {row.lotCode}
            </Link>
          ) : (
            <span className="font-semibold text-[var(--frappe-text)]">
              {row.lotCode}
            </span>
          )}
          <p className="text-xs text-[var(--frappe-text-muted)]">
            Batch {row.runNumber ?? "—"}
            {row.locationName ? ` · ${row.locationName}` : ""}
          </p>
        </div>
        <Badge className={`ml-auto ${exportReadinessClass(readiness)}`}>
          {exportReadinessLabel(readiness)}
        </Badge>
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
        <Metric label="Quantity" value={`${formatQty(row.quantityKg)} kg`} />
        <Metric label="Grade" value={row.grade ?? "—"} />
        <Metric
          label="Contract"
          value={
            exportHasContract(row)
              ? row.contracts[0]?.contractNumber ?? "Attached"
              : "Not attached"
          }
        />
        <Metric
          label="Documents"
          value={`${docs.attached}/${docs.total} attached`}
        />
        <Metric
          label="ECTA"
          value={exportHasEcta(row) ? row.ectaGrade ?? "Recorded" : "Not recorded"}
        />
        <Metric
          label="Full Doniya"
          value={
            row.doniyaCount != null
              ? row.kgPerDoniya
                ? `${row.doniyaCount} × ${formatQty(row.kgPerDoniya)} kg`
                : String(row.doniyaCount)
              : "—"
          }
        />
      </dl>
      <div className="mt-4">
        {canOpenDetail ? (
          <Button asChild size="sm">
            <Link href={`/exports/lots/${row.lotId}`}>Open export detail</Link>
          </Button>
        ) : (
          <Button size="sm" disabled title="Export detail requires export read access">
            Open export detail
          </Button>
        )}
      </div>
    </article>
  );
}

export function ExportLotsPanel() {
  const { user } = useAuth();
  const canOpenDetail = hasPermission(user, "export.read");
  const { data, loading } = useFetch(
    () => api<ExportStoreLot[]>("/exports/store"),
    []
  );
  const rows = data ?? [];
  const [view, setView] = useState<ViewMode>("grid");
  const [readinessFilter, setReadinessFilter] = useState<ExportReadiness | "">(
    ""
  );

  const filtered = useMemo(() => {
    if (!readinessFilter) return rows;
    return rows.filter(
      (row) => (row.readiness ?? exportReadiness(row)) === readinessFilter
    );
  }, [rows, readinessFilter]);

  return (
    <section>
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm text-[var(--frappe-text-muted)]">
            {filtered.length} lot{filtered.length === 1 ? "" : "s"}
            {readinessFilter
              ? ` · ${exportReadinessLabel(readinessFilter)}`
              : " in export store"}
          </p>
        </div>
        <Select
          value={readinessFilter || ALL}
          onValueChange={(v) =>
            setReadinessFilter(v === ALL ? "" : (v as ExportReadiness))
          }
        >
          <SelectTrigger className="h-9 w-full max-w-full border-[var(--frappe-border)] bg-[var(--frappe-surface)] sm:w-[200px]">
            <SelectValue placeholder="Readiness" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All readiness</SelectItem>
            {EXPORT_READINESS_STEPS.map((step) => (
              <SelectItem key={step.key} value={step.key}>
                {step.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="flex items-center gap-1 rounded-lg border border-[var(--frappe-border)] p-1">
          <button
            type="button"
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium",
              view === "grid"
                ? "bg-[var(--frappe-primary)] text-white"
                : "text-[var(--frappe-text-muted)]"
            )}
            onClick={() => setView("grid")}
          >
            <LayoutGridIcon className="size-3.5" />
            Grid
          </button>
          <button
            type="button"
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium",
              view === "list"
                ? "bg-[var(--frappe-primary)] text-white"
                : "text-[var(--frappe-text-muted)]"
            )}
            onClick={() => setView("list")}
          >
            <ListIcon className="size-3.5" />
            List
          </button>
        </div>
      </div>
      {loading ? (
        <PageLoading />
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[var(--frappe-border)] bg-[var(--frappe-surface)] px-4 py-10 text-center text-sm text-[var(--frappe-text-muted)]">
          {rows.length === 0
            ? "No export-ready coffee yet. Finished export runs appear here."
            : "No lots match this readiness filter."}
        </div>
      ) : view === "grid" ? (
        <div className="grid gap-4 lg:grid-cols-2">
          {filtered.map((row) => (
            <LotCard
              key={row.lotId}
              row={row}
              canOpenDetail={canOpenDetail}
            />
          ))}
        </div>
      ) : (
        <DataCardTable
          rows={filtered.map((row) => ({ ...row, id: row.lotId }))}
          emptyTitle="No export-ready coffee"
          emptyDescription="Finished export runs appear here."
          columns={[
            {
              key: "lot",
              header: "Lot",
              cell: (row) =>
                canOpenDetail ? (
                  <Link
                    href={`/exports/lots/${row.lotId}`}
                    className="font-medium text-[var(--frappe-primary)] hover:underline"
                  >
                    {row.lotCode}
                  </Link>
                ) : (
                  <span className="font-medium">{row.lotCode}</span>
                ),
            },
            {
              key: "batch",
              header: "Batch",
              cell: (row) => row.runNumber ?? "—",
            },
            {
              key: "qty",
              header: "Quantity",
              cell: (row) => `${formatQty(row.quantityKg)} kg`,
            },
            {
              key: "grade",
              header: "Grade",
              cell: (row) => row.grade ?? "—",
            },
            {
              key: "status",
              header: "Status",
              cell: (row) => <StatusChips row={row} />,
            },
            {
              key: "open",
              header: "",
              cell: (row) =>
                canOpenDetail ? (
                  <Link
                    href={`/exports/lots/${row.lotId}`}
                    className="text-sm text-[var(--frappe-primary)] hover:underline"
                  >
                    Open
                  </Link>
                ) : (
                  <span
                    className="cursor-not-allowed text-sm text-muted-foreground"
                    title="Export detail requires export read access"
                  >
                    Open
                  </span>
                ),
            },
          ]}
        />
      )}
    </section>
  );
}
