/**
 * Client-side reaction to an expired session.
 *
 * The proxy returns 401 for API calls without a valid cookie, while page
 * requests get a server-side redirect to /login. A tab left open past
 * AUTH_SESSION_TTL never sees that redirect, so client fetches handle the 401
 * themselves and send the browser to /login with the current location kept in
 * ?next=.
 */
import { isPublicPath } from "./route-access";

type RedirectLocation = Pick<Location, "pathname" | "search" | "assign">;

/** Login URL for a protected location, or null when already on a public path. */
export function loginUrlFor(pathname: string, search = ""): string | null {
  if (isPublicPath(pathname)) return null;
  const params = new URLSearchParams({
    next: `${pathname}${search}`,
    error: "expired",
  });
  return `/login?${params.toString()}`;
}

/** Send the browser to /login. Returns false when no redirect is needed. */
export function redirectToLogin(
  location: RedirectLocation | null = typeof window === "undefined" ? null : window.location,
): boolean {
  if (!location) return false;
  const url = loginUrlFor(location.pathname, location.search);
  if (!url) return false;
  location.assign(url);
  return true;
}
