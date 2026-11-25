"use client";

import { MenuIcon } from "lucide-react";
import { LanguageSwitcher } from "@/components/language-switcher";
import { NotificationBell } from "@/components/notifications/notification-bell";
import { Button } from "@/components/ui/button";
import { useSidebar } from "@/components/ui/sidebar";
import { useLocale } from "@/lib/i18n/locale-provider";

export function SiteHeader({ title }: { title: string }) {
  const { toggleSidebar } = useSidebar();
  const { t } = useLocale();

  return (
    <header className="sticky top-0 z-20 flex h-(--header-height) shrink-0 items-center border-b border-[var(--frappe-border)] bg-[var(--frappe-surface)]/95 backdrop-blur-sm transition-[width,height] ease-linear group-has-data-[collapsible=icon]/sidebar-wrapper:h-(--header-height)">
      <div className="flex w-full min-w-0 max-w-full items-center gap-2 px-3 sm:gap-3 sm:px-4 lg:px-6">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-9 shrink-0 text-[var(--frappe-text-muted)] hover:bg-[var(--csolve-honey-soft)] hover:text-[var(--frappe-text)]"
          onClick={toggleSidebar}
          aria-label={t("openMenu")}
        >
          <MenuIcon className="size-5" strokeWidth={2.25} />
        </Button>
        <h1 className="font-heading min-w-0 flex-1 truncate text-base font-medium text-[var(--frappe-text)]">
          {title}
        </h1>
        <div className="ml-auto flex shrink-0 items-center gap-0.5 sm:gap-1">
          <LanguageSwitcher />
          <NotificationBell />
        </div>
      </div>
    </header>
  );
}
