"use client";

import * as React from "react";
import {
  FormDialogShell,
} from "@/components/shared/form-dialog-shell";

/**
 * Quick-create fields rendered inside a full-page form (e.g. purchase/sale).
 * Uses a div instead of nested <form> so the parent form is not submitted.
 * Footer stays visible; body scrolls on short viewports.
 */
export function QuickCreateDialogShell({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  contentClassName,
  bodyClassName,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  footer: React.ReactNode;
  contentClassName?: string;
  bodyClassName?: string;
}) {
  return (
    <FormDialogShell
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={description}
      footer={footer}
      contentClassName={contentClassName}
      bodyClassName={bodyClassName}
    >
      {children}
    </FormDialogShell>
  );
}

export function useQuickCreateDialog() {
  const [open, setOpen] = React.useState(false);
  return { open, setOpen, onOpenChange: setOpen };
}

export function bindQuickCreateTrigger(
  trigger: React.ReactNode | undefined,
  openDialog: () => void,
  fallback: React.ReactNode
) {
  if (trigger) {
    if (React.isValidElement<{ onClick?: React.MouseEventHandler }>(trigger)) {
      return React.cloneElement(trigger, {
        onClick: (e: React.MouseEvent) => {
          trigger.props.onClick?.(e);
          if (!e.defaultPrevented) openDialog();
        },
      });
    }
    return trigger;
  }
  return fallback;
}
