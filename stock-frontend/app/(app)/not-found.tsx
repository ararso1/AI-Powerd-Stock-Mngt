import { NotFoundRedirect } from "@/components/not-found-redirect";

/**
 * Authenticated segment fallback when `notFound()` is thrown under `(app)`.
 * AuthGuard still applies; this then sends active sessions to the dashboard.
 */
export default function AppNotFound() {
  return <NotFoundRedirect />;
}
