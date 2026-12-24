import { describe, expect, it, vi } from "vitest";
import { loginUrlFor, redirectToLogin } from "./session-client";

describe("loginUrlFor", () => {
  it("preserves the protected location and marks the session as expired", () => {
    expect(loginUrlFor("/workflows", "?project=1")).toBe(
      "/login?next=%2Fworkflows%3Fproject%3D1&error=expired",
    );
  });

  it("skips public paths so the login page cannot loop", () => {
    expect(loginUrlFor("/login")).toBeNull();
    expect(loginUrlFor("/api/auth/login")).toBeNull();
    expect(loginUrlFor("/api/webhooks/abc")).toBeNull();
  });
});

describe("redirectToLogin", () => {
  it("navigates with location.assign", () => {
    const assign = vi.fn();

    expect(redirectToLogin({ pathname: "/connections", search: "?type=Slack", assign })).toBe(true);
    expect(assign).toHaveBeenCalledWith(
      "/login?next=%2Fconnections%3Ftype%3DSlack&error=expired",
    );
  });

  it("does nothing on public paths or without a browser", () => {
    const assign = vi.fn();

    expect(redirectToLogin({ pathname: "/login", search: "", assign })).toBe(false);
    expect(redirectToLogin(null)).toBe(false);
    expect(assign).not.toHaveBeenCalled();
  });
});
