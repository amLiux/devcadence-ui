import { beforeEach, describe, expect, it, vi } from "vitest";
import { resolveRole } from "@/lib/auth/claims";
import { getAuthMode, getHortusConfig } from "@/lib/auth/config";
import {
  AuthBackendError,
  authenticateWithHortus,
  InvalidCredentialsError,
  profileFromHortus,
} from "@/lib/auth/hortus";
import {
  checkLoginRateLimit,
  clearLoginRateLimit,
  clientIp,
} from "@/lib/auth/rate-limit";
import { createSessionToken } from "@/lib/auth/session";
import { upsertIdentityUser } from "@/lib/auth/users";
import { POST } from "./route";

vi.mock("@/lib/auth/config", () => ({
  getAuthConfig: vi.fn(),
  getAuthMode: vi.fn(),
  getHortusConfig: vi.fn(),
}));

vi.mock("@/lib/auth/claims", () => ({
  resolveRole: vi.fn(),
}));

vi.mock("@/lib/auth/rate-limit", () => ({
  checkLoginRateLimit: vi.fn(),
  clearLoginRateLimit: vi.fn(),
  clientIp: vi.fn(),
}));

vi.mock("@/lib/auth/hortus", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/hortus")>();
  return {
    ...actual,
    authenticateWithHortus: vi.fn(),
    profileFromHortus: vi.fn(),
  };
});

vi.mock("@/lib/auth/session", () => ({
  SESSION_COOKIE: "devcadence_session",
  TRANSACTION_COOKIE: "devcadence_tx",
  createSessionToken: vi.fn(),
  createTransactionToken: vi.fn(),
  sessionCookieOptions: vi.fn(() => ({ path: "/" })),
  transactionCookieOptions: vi.fn(() => ({ path: "/api/auth" })),
}));

vi.mock("@/lib/auth/users", () => ({
  upsertIdentityUser: vi.fn(),
}));

const modeMock = vi.mocked(getAuthMode);
const configMock = vi.mocked(getHortusConfig);
const roleMock = vi.mocked(resolveRole);
const authenticateMock = vi.mocked(authenticateWithHortus);
const profileMock = vi.mocked(profileFromHortus);
const checkMock = vi.mocked(checkLoginRateLimit);
const clearMock = vi.mocked(clearLoginRateLimit);
const ipMock = vi.mocked(clientIp);
const sessionMock = vi.mocked(createSessionToken);
const userMock = vi.mocked(upsertIdentityUser);

const config = {
  apiUrl: "http://hortus.test",
  service: "devcadence",
  appUrl: "http://localhost:3000",
} as unknown as ReturnType<typeof getHortusConfig>;

const identity = { user: { id: "hc-1" } };
const profile = { email: "user@example.com", name: "Ada" };
const user = { id: "u1", email: "user@example.com", role: "author", sessionVersion: 0 };

function loginRequest(
  fields: Record<string, string> = { email: "user@example.com", password: "secret", next: "/workflows" },
  accept = "application/json",
): Request {
  return new Request("http://localhost:3000/api/auth/login", {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      origin: "http://localhost:3000",
      accept,
    },
    body: new URLSearchParams(fields).toString(),
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  modeMock.mockReturnValue("hortus");
  configMock.mockReturnValue(config);
  ipMock.mockReturnValue("203.0.113.4");
  checkMock.mockResolvedValue({ status: "allowed" });
  clearMock.mockResolvedValue();
  roleMock.mockReturnValue("author");
  authenticateMock.mockResolvedValue(identity as never);
  profileMock.mockReturnValue(profile as never);
  sessionMock.mockResolvedValue("session-token");
  userMock.mockResolvedValue(user as never);
});

describe("POST /api/auth/login rate limiting", () => {
  it("returns 429, Retry-After and a generic body for API clients", async () => {
    checkMock.mockResolvedValue({ status: "limited", retryAfter: 42 });

    const response = await POST(loginRequest());

    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("42");
    await expect(response.json()).resolves.toEqual({
      error: "rate_limited",
      retry_after: 42,
    });
  });

  it("redirects browser form posts with 303 and Retry-After", async () => {
    checkMock.mockResolvedValue({ status: "limited", retryAfter: 42 });

    const response = await POST(loginRequest(undefined, "text/html,application/xhtml+xml"));

    expect(response.status).toBe(303);
    expect(response.headers.get("Retry-After")).toBe("42");
    const location = new URL(response.headers.get("location") ?? "");
    expect(location.searchParams.get("error")).toBe("rate");
    expect(location.searchParams.get("retry")).toBe("42");
  });

  it("does not reach the identity provider when limited", async () => {
    checkMock.mockResolvedValue({ status: "limited", retryAfter: 10 });

    await POST(loginRequest());

    expect(authenticateMock).not.toHaveBeenCalled();
    expect(clearMock).not.toHaveBeenCalled();
  });

  it("fails closed with 503 when the limiter is unavailable", async () => {
    checkMock.mockResolvedValue({ status: "unavailable" });

    const response = await POST(loginRequest());

    expect(response.status).toBe(503);
    expect(response.headers.get("Retry-After")).toBe("5");
    expect(authenticateMock).not.toHaveBeenCalled();
  });
});

describe("POST /api/auth/login success path", () => {
  it("clears the buckets and sets the session cookie", async () => {
    const response = await POST(loginRequest());

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("http://localhost:3000/workflows");
    expect(response.headers.get("set-cookie")).toContain("session-token");
    expect(clearMock).toHaveBeenCalledWith({ ip: "203.0.113.4", email: "user@example.com" });
  });

  it("maps invalid credentials to a redirect without a session", async () => {
    authenticateMock.mockRejectedValue(new InvalidCredentialsError("nope"));

    const response = await POST(loginRequest());

    expect(response.status).toBe(307);
    const location = new URL(response.headers.get("location") ?? "");
    expect(location.searchParams.get("error")).toBe("invalid");
    expect(clearMock).not.toHaveBeenCalled();
    expect(sessionMock).not.toHaveBeenCalled();
  });

  it("maps backend failures to the backend code", async () => {
    authenticateMock.mockRejectedValue(new AuthBackendError("down"));

    const response = await POST(loginRequest());

    const location = new URL(response.headers.get("location") ?? "");
    expect(location.searchParams.get("error")).toBe("backend");
  });
});
