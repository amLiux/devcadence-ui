/**
 * Sign-in error codes and their copy.
 *
 * The codes are a contract: the auth routes redirect to `/login?error=<code>`
 * and the login page turns that code back into a message. Keeping the codes and
 * the messages in one module means a new code cannot ship without copy, and the
 * exhaustive `Record<LoginErrorCode, string>` makes `tsc` fail if one is
 * missing. Pages, not routes, own how a failure is presented.
 */
export const LOGIN_ERROR_CODES = [
  "config",
  "state",
  "denied",
  "token",
  "link",
  "auth",
  "missing",
  "invalid",
  "backend",
  "rate",
  "expired",
] as const;

export type LoginErrorCode = (typeof LOGIN_ERROR_CODES)[number];

const MESSAGES: Record<LoginErrorCode, string> = {
  config: "Authentication is not configured correctly. Check AUTH_OIDC_* / AUTH_API_URL and AUTH_SECRET.",
  state: "The sign-in request expired. Please try again.",
  denied: "Sign-in was cancelled or denied by the identity provider.",
  token: "The identity provider did not return an ID token.",
  link: "An account with this email already exists. Ask an administrator to link your identity.",
  auth: "Sign-in failed. Please try again.",
  missing: "Enter your email and password.",
  invalid: "Invalid email or password.",
  backend: "The authentication service is unavailable. Please try again.",
  rate: "Too many sign-in attempts. Try again in a few minutes.",
  expired: "Your session expired. Sign in again to continue.",
};

/** True for codes the routes actually emit, so the page never renders raw input. */
export function isLoginErrorCode(value: string): value is LoginErrorCode {
  return (LOGIN_ERROR_CODES as readonly string[]).includes(value);
}

/**
 * Message for a code. `rate` takes the seconds from `Retry-After` so the copy
 * stays in one place instead of being patched by the page.
 */
export function loginErrorMessage(
  code: LoginErrorCode,
  options?: { retryAfter?: number },
): string {
  const retryAfter = options?.retryAfter;
  if (code === "rate" && retryAfter !== undefined && Number.isFinite(retryAfter) && retryAfter > 0) {
    return `Too many sign-in attempts. Try again in ${retryAfter}s.`;
  }
  return MESSAGES[code];
}
