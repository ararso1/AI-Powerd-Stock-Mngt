"use client";

import { cn } from "@/lib/utils";

export function PartyProfileShell({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "mx-auto flex w-full max-w-4xl flex-col gap-4 pb-2",
        className
      )}
    >
      {children}
    </div>
  );
}

export function PartyProfileHeader({
  title,
  subtitle,
  badges,
  actions,
  className,
}: {
  title: string;
  subtitle?: React.ReactNode;
  badges?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}) {
  return (
    <header
      className={cn(
        "overflow-hidden rounded-2xl border border-[var(--frappe-border)] bg-[var(--frappe-surface)] shadow-sm",
        className
      )}
    >
      <div className="flex flex-col gap-4 px-4 py-4 sm:flex-row sm:items-start sm:justify-between sm:px-5 sm:py-5">
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-heading truncate text-xl font-semibold tracking-tight text-[var(--frappe-text)]">
              {title}
            </h2>
            {badges}
          </div>
          {subtitle ? (
            <div className="text-sm text-[var(--frappe-text-muted)]">
              {subtitle}
            </div>
          ) : null}
        </div>
        {actions ? (
          <div className="flex shrink-0 flex-wrap items-center gap-2 sm:justify-end">
            {actions}
          </div>
        ) : null}
      </div>
    </header>
  );
}

export function PartyProfileCard({
  title,
  description,
  actions,
  children,
  className,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      className={cn(
        "overflow-hidden rounded-2xl border border-[var(--frappe-border)] bg-[var(--frappe-surface)] shadow-sm",
        className
      )}
    >
      <header className="flex flex-wrap items-start justify-between gap-2 border-b border-[var(--frappe-border)] px-4 py-3 sm:px-5">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold tracking-tight text-[var(--frappe-text)]">
            {title}
          </h3>
          {description ? (
            <p className="mt-0.5 text-xs text-[var(--frappe-text-muted)]">
              {description}
            </p>
          ) : null}
        </div>
        {actions}
      </header>
      <div className="px-4 py-4 sm:px-5 sm:py-4">{children}</div>
    </section>
  );
}

export function PartyDetailGrid({
  children,
  columns = 3,
  className,
}: {
  children: React.ReactNode;
  columns?: 2 | 3 | 4;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "grid gap-x-4 gap-y-3",
        columns === 2
          ? "grid-cols-1 sm:grid-cols-2"
          : columns === 4
            ? "grid-cols-2 lg:grid-cols-4"
            : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3",
        className
      )}
    >
      {children}
    </div>
  );
}

export function PartyDetailField({
  label,
  value,
  className,
}: {
  label: string;
  value: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("min-w-0", className)}>
      <p className="text-[11px] font-medium uppercase tracking-wide text-[var(--frappe-text-muted)]">
        {label}
      </p>
      <div className="mt-0.5 text-sm leading-snug text-[var(--frappe-text)] break-words whitespace-pre-wrap">
        {value ?? "—"}
      </div>
    </div>
  );
}

export function PartyStat({
  label,
  value,
  hint,
  className,
}: {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "rounded-xl border border-[var(--frappe-border)] bg-[var(--frappe-section-head)]/40 px-3 py-2.5",
        className
      )}
    >
      <p className="text-[11px] font-medium text-[var(--frappe-text-muted)]">
        {label}
      </p>
      <div className="mt-1 text-base font-semibold tabular-nums tracking-tight text-[var(--frappe-text)]">
        {value}
      </div>
      {hint ? (
        <div className="mt-1 text-[11px] leading-snug text-[var(--frappe-text-muted)]">
          {hint}
        </div>
      ) : null}
    </div>
  );
}

export function dash(value?: string | null) {
  const t = value?.trim();
  return t || "—";
}
