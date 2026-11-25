"use client";

import * as React from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

/** Shared size/overflow classes for form-style dialogs with sticky actions. */
export const formDialogContentClassName =
  "flex max-h-[min(92dvh,900px)] w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-md";

export const formDialogFooterClassName =
  "mx-0 mb-0 shrink-0 flex-col-reverse gap-2 rounded-none border-t border-[var(--frappe-border)] bg-[var(--frappe-section-head)] px-4 py-3 sm:flex-row sm:justify-end [&_a]:w-full [&_button]:w-full sm:[&_a]:w-auto sm:[&_button]:w-auto";

export const formDialogHeaderClassName =
  "shrink-0 space-y-1 border-b border-[var(--frappe-border)] bg-[var(--frappe-section-head)] px-4 py-3 pr-12 text-left";

export const formDialogBodyClassName =
  "min-h-0 flex-1 overflow-y-auto overscroll-contain";

/**
 * Chrome for form dialogs: fixed header + scrollable body + always-visible footer.
 * Use inside DialogContent (with formDialogContentClassName), optionally as a <form>.
 */
export function FormDialogChrome({
  title,
  description,
  children,
  footer,
  bodyClassName,
  asForm,
  onSubmit,
  className,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
  footer: React.ReactNode;
  bodyClassName?: string;
  asForm?: boolean;
  onSubmit?: (e: React.FormEvent) => void;
  className?: string;
}) {
  const content = (
    <>
      <DialogHeader className={formDialogHeaderClassName}>
        <DialogTitle className="text-base">{title}</DialogTitle>
        {description ? (
          <DialogDescription className="text-xs text-[var(--frappe-text-muted)]">
            {description}
          </DialogDescription>
        ) : null}
      </DialogHeader>
      <div className={cn(formDialogBodyClassName, bodyClassName)}>{children}</div>
      <DialogFooter className={formDialogFooterClassName}>{footer}</DialogFooter>
    </>
  );

  if (asForm) {
    return (
      <form
        onSubmit={onSubmit}
        className={cn(
          "flex min-h-0 flex-1 flex-col overflow-hidden",
          className
        )}
      >
        {content}
      </form>
    );
  }

  return (
    <div
      className={cn("flex min-h-0 flex-1 flex-col overflow-hidden", className)}
    >
      {content}
    </div>
  );
}

/**
 * Ready-made dialog for create/edit forms across modules.
 * Footer actions stay visible; the body scrolls on small screens.
 */
export function FormDialogShell({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  contentClassName,
  bodyClassName,
  asForm,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  footer: React.ReactNode;
  contentClassName?: string;
  bodyClassName?: string;
  asForm?: boolean;
  onSubmit?: (e: React.FormEvent) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={cn(formDialogContentClassName, contentClassName)}
      >
        <FormDialogChrome
          title={title}
          description={description}
          footer={footer}
          bodyClassName={bodyClassName}
          asForm={asForm}
          onSubmit={onSubmit}
        >
          {children}
        </FormDialogChrome>
      </DialogContent>
    </Dialog>
  );
}
