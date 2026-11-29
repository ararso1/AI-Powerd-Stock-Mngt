"use client";

import { formatMoney } from "@/lib/format";
import {
  formatWhtPercent,
  type SupplierWhtBreakdown,
} from "@/lib/supplier-wht";
import { cn } from "@/lib/utils";

export function WithholdingPaymentSummary({
  wht,
  paid,
  credit,
  className,
}: {
  wht: SupplierWhtBreakdown;
  paid?: number;
  credit?: number;
  className?: string;
}) {
  const paidAmount = paid ?? 0;
  const creditAmount =
    credit ?? Math.max(0, wht.netPayable - paidAmount);

  return (
    <div
      className={cn(
        "rounded-lg border border-[var(--frappe-border)] bg-[var(--frappe-section-head)]/60 px-3 py-3",
        className
      )}
    >
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
        <SummaryItem label="Gross" value={formatMoney(wht.gross.toFixed(2))} />
        <SummaryItem
          label={`WHT ${formatWhtPercent(wht.whtRate)}`}
          value={formatMoney(wht.whtAmount.toFixed(2))}
          muted
        />
        <SummaryItem
          label="Net payable"
          value={formatMoney(wht.netPayable.toFixed(2))}
          emphasize
        />
        <SummaryItem
          label="Paid to supplier"
          value={formatMoney(paidAmount.toFixed(2))}
        />
        <SummaryItem
          label="Supplier credit"
          value={formatMoney(creditAmount.toFixed(2))}
        />
      </div>
      <p className="mt-2 text-[11px] text-[var(--frappe-text-muted)]">
        Bank / cash out is the net amount after {formatWhtPercent(wht.whtRate)}{" "}
        withholding. Gross remains the purchase / inventory value.
      </p>
    </div>
  );
}

function SummaryItem({
  label,
  value,
  muted,
  emphasize,
}: {
  label: string;
  value: string;
  muted?: boolean;
  emphasize?: boolean;
}) {
  return (
    <div className="min-w-0">
      <p className="text-[11px] uppercase tracking-wide text-[var(--frappe-text-muted)]">
        {label}
      </p>
      <p
        className={cn(
          "mt-0.5 text-sm font-semibold tabular-nums",
          muted && "text-[var(--frappe-text-muted)]",
          emphasize && "text-base text-[var(--frappe-text)]"
        )}
      >
        {value}
      </p>
    </div>
  );
}
