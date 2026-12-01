"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { AuthLoading } from "@/components/auth-loading";
import { useIsClient } from "@/hooks/use-is-client";
import { useAuth } from "@/lib/auth";

/**
 * Missing / invalid routes: guests → login, active sessions → dashboard.
 * Waits for auth bootstrap so expired sessions are not treated as logged-in.
 */
export function NotFoundRedirect() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const isClient = useIsClient();

  useEffect(() => {
    if (!isClient || loading) return;
    router.replace(user ? "/dashboard" : "/login");
  }, [isClient, loading, user, router]);

  return <AuthLoading />;
}
