"use client";

import { AppSidebar } from "@/components/app-sidebar";
import { SiteHeader } from "@/components/site-header";
import { PageToolbar } from "@/components/page-toolbar";
import {
  FrappePageBody,
  type FrappeBreadcrumb,
} from "@/components/frappe";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

export function AppShell({
  title,
  // subtitle / breadcrumbs kept on the API for existing pages; header is Dashboard-style.
  subtitle: _subtitle,
  breadcrumbs: _breadcrumbs,
  children,
  actions,
  variant = "list",
  layout = "frappe",
  className,
}: {
  title: string;
  /** Kept for call-site compatibility; top bar matches Dashboard (title only). */
  subtitle?: string;
  /** Kept for call-site compatibility; top bar matches Dashboard (no crumbs). */
  breadcrumbs?: FrappeBreadcrumb[];
  children: React.ReactNode;
  actions?: React.ReactNode;
  variant?: "list" | "form" | "plain";
  /** frappe = ERP-style page content; default = shadcn dashboard-style page */
  layout?: "frappe" | "default";
  className?: string;
}) {
  const isFrappe = layout === "frappe";
  const showChrome = variant !== "plain";

  return (
    <SidebarProvider
      style={
        {
          "--sidebar-width": "calc(var(--spacing) * 72)",
          "--header-height": "calc(var(--spacing) * 12)",
        } as React.CSSProperties
      }
    >
      <TooltipProvider>
        <AppSidebar variant="inset" />
        <SidebarInset className="csolve-desk-bg flex min-w-0 max-w-full flex-col dark:bg-background">
          {showChrome ? <SiteHeader title={title} /> : null}
          {isFrappe ? (
            <div className="frappe-page flex min-h-0 min-w-0 max-w-full flex-1 flex-col">
              <FrappePageBody
                className={cn(variant === "form" && "pb-8", className)}
              >
                {showChrome ? <PageToolbar actions={actions} /> : null}
                {children}
              </FrappePageBody>
            </div>
          ) : (
            <div
              className={cn(
                "flex min-w-0 max-w-full flex-1 flex-col gap-4 overflow-x-clip p-4 md:gap-6 md:p-6",
                className
              )}
            >
              {showChrome ? <PageToolbar actions={actions} /> : null}
              {children}
            </div>
          )}
        </SidebarInset>
      </TooltipProvider>
    </SidebarProvider>
  );
}
