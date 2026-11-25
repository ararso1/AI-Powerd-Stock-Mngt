"use client";

import { cn } from "@/lib/utils";
import { SiteHeader } from "@/components/site-header";
import { PageToolbar } from "@/components/page-toolbar";

export interface FrappeBreadcrumb {
  label: string;
  href?: string;
}

/** @deprecated Prefer AppShell — kept for any direct imports. */
export function FrappePageHead({
  title,
  actions,
  className,
}: {
  title: string;
  subtitle?: string;
  breadcrumbs?: FrappeBreadcrumb[];
  actions?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn(className)}>
      <SiteHeader title={title} />
      <div className="bg-[var(--frappe-desk)] px-4 pt-4 lg:px-6">
        <PageToolbar actions={actions} />
      </div>
    </div>
  );
}

export function FrappePageBody({
  children,
  className,
  noPadding,
}: {
  children: React.ReactNode;
  className?: string;
  noPadding?: boolean;
}) {
  return (
    <div
      className={cn(
        "min-w-0 max-w-full flex-1 overflow-x-hidden overflow-y-auto bg-[var(--frappe-desk)]",
        !noPadding && "p-4 lg:p-6",
        className
      )}
    >
      <div className="mx-auto w-full min-w-0 max-w-full [&>*]:min-w-0 [&>*]:max-w-full">
        {children}
      </div>
    </div>
  );
}

export function FrappeFilterBar({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "mb-4 flex w-full min-w-0 max-w-full flex-wrap items-end gap-3 rounded-xl border border-[var(--frappe-border)] bg-[var(--frappe-surface)] px-3 py-3 shadow-sm sm:gap-4 sm:px-4 [&>*]:min-w-0 [&>*]:max-w-full [&>*]:grow [&>*]:basis-[min(100%,11.5rem)] sm:[&>*]:grow-0 sm:[&>*]:basis-auto",
        className
      )}
    >
      {children}
    </div>
  );
}

export function FrappeListToolbar({
  children,
  className,
}: {
  children?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "mb-3 flex w-full min-w-0 max-w-full flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--frappe-border)]/80 bg-[var(--frappe-surface)]/60 px-3 py-2 text-sm backdrop-blur-sm",
        className
      )}
    >
      {children ?? (
        <span className="text-[var(--frappe-text-muted)]">
          Click a row or use actions above
        </span>
      )}
    </div>
  );
}

export function FrappeFormToolbar({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "sticky top-0 z-10 -mx-4 -mt-4 mb-4 flex flex-wrap items-center gap-2 border-b border-[var(--frappe-border)] bg-[var(--frappe-surface)] px-4 py-2.5 shadow-sm lg:-mx-6 lg:-mt-6 lg:px-6",
        className
      )}
    >
      {children}
    </div>
  );
}

export function FrappeDocument({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "overflow-hidden rounded-xl border border-[var(--frappe-border)] bg-[var(--frappe-surface)] shadow-sm",
        className
      )}
    >
      {children}
    </div>
  );
}
