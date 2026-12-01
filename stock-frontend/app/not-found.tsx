import { NotFoundRedirect } from "@/components/not-found-redirect";

/** Global handler for unmatched URLs (outside and across the app tree). */
export default function NotFound() {
  return <NotFoundRedirect />;
}
