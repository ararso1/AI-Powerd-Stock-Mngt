"use client";

import { cn } from "@/lib/utils";

/** Centered entity form with a sticky bottom action bar on small screens. */
export function EntityForm({
  children,
  actions,
  onSubmit,
  className,
}: {
  children: React.ReactNode;
  actions: React.ReactNode;
  onSubmit: (e: React.FormEvent) => void;
  className?: string;
}) {
  return (
    <form
      onSubmit={onSubmit}
      className={cn(
        "mx-auto flex w-full max-w-3xl flex-col gap-4 pb-2",
        className
      )}
    >
      {children}
      <div className="sticky bottom-0 z-10 -mx-4 mt-2 border-t border-[var(--frappe-border)] bg-[var(--frappe-desk)]/95 px-4 py-3 backdrop-blur-sm sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:px-0 sm:backdrop-blur-none">
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end sm:gap-3 [&_a]:w-full [&_button]:w-full sm:[&_a]:w-auto sm:[&_button]:w-auto">
          {actions}
        </div>
      </div>
    </form>
  );
}

export function EntityFormCard({
  title,
  description,
  children,
  className,
}: {
  title: string;
  description?: string;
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
      <header className="border-b border-[var(--frappe-border)] px-4 py-3.5 sm:px-5">
        <h2 className="text-sm font-semibold tracking-tight text-[var(--frappe-text)]">
          {title}
        </h2>
        {description ? (
          <p className="mt-0.5 text-xs leading-relaxed text-[var(--frappe-text-muted)]">
            {description}
          </p>
        ) : null}
      </header>
      <div className="space-y-4 px-4 py-4 sm:px-5 sm:py-5">{children}</div>
    </section>
  );
}

export function EntityFormGrid({
  children,
  columns = 2,
  className,
}: {
  children: React.ReactNode;
  columns?: 1 | 2;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "grid gap-4",
        columns === 1 ? "grid-cols-1" : "grid-cols-1 sm:grid-cols-2",
        className
      )}
    >
      {children}
    </div>
  );
}

export function SegmentedChoice<T extends string>({
  value,
  onChange,
  options,
  className,
}: {
  value: T;
  onChange: (value: T) => void;
  options: Array<{ value: T; label: string; hint?: string }>;
  className?: string;
}) {
  return (
    <div role="radiogroup" className={cn("grid gap-2 sm:grid-cols-2", className)}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(option.value)}
            className={cn(
              "rounded-xl border px-4 py-3 text-left transition-colors",
              selected
                ? "border-[var(--frappe-primary)] bg-[var(--frappe-primary)]/8 shadow-sm"
                : "border-[var(--frappe-border)] bg-[var(--frappe-surface)] hover:border-[var(--frappe-primary)]/40 hover:bg-[var(--csolve-honey-soft)]/40"
            )}
          >
            <span
              className={cn(
                "block text-sm font-semibold",
                selected
                  ? "text-[var(--frappe-primary)]"
                  : "text-[var(--frappe-text)]"
              )}
            >
              {option.label}
            </span>
            {option.hint ? (
              <span className="mt-1 block text-xs leading-snug text-[var(--frappe-text-muted)]">
                {option.hint}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
