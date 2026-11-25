"use client";

import { AuthProvider } from "@/lib/auth";
import { CurrencyProvider } from "@/components/currency-provider";
import { ThemeProvider } from "@/components/theme-provider";
import { LocaleProvider } from "@/lib/i18n/locale-provider";
import { PwaRegister } from "@/components/pwa-register";
import { Toaster } from "@/components/ui/sonner";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider>
      <LocaleProvider>
        <AuthProvider>
          <CurrencyProvider>
            {children}
            <PwaRegister />
            <Toaster richColors position="top-right" />
          </CurrencyProvider>
        </AuthProvider>
      </LocaleProvider>
    </ThemeProvider>
  );
}
