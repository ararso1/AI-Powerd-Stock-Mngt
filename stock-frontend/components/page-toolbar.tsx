"use client";

import { cn } from "@/lib/utils";

/**
 * Holds page actions under the slim top bar.
 * Full-width stacked CTAs on phones; compact trailing cluster on larger screens.
 */
export function PageToolbar({
  actions,
  className,
}: {
  actions?: React.ReactNode;
  className?: string;
}) {
  if (!actions) return null;

  return (
    <div
      className={cn(
        "mb-4 flex flex-col gap-2 sm:mb-5 sm:flex-row sm:items-center sm:justify-end sm:gap-3",
        "[&>a]:w-full [&>button]:w-full sm:[&>a]:w-auto sm:[&>button]:w-auto",
        "[&>div]:flex [&>div]:w-full [&>div]:flex-col [&>div]:gap-2 sm:[&>div]:w-auto sm:[&>div]:flex-row sm:[&>div]:flex-wrap sm:[&>div]:items-center",
        "[&>div>a]:w-full [&>div>button]:w-full sm:[&>div>a]:w-auto sm:[&>div>button]:w-auto",
        "[&_[data-slot=button]]:w-full sm:[&_[data-slot=button]]:w-auto",
        className
      )}
    >
      {actions}
    </div>
  );
}
