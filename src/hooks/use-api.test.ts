import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useApi } from "./use-api";
import { redirectToLogin } from "@/lib/auth/session-client";

vi.mock("@/lib/auth/session-client", () => ({
  redirectToLogin: vi.fn(() => true),
}));

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("useApi", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("returns parsed JSON on success", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse([{ id: "conn-1" }])),
    );
    const { result } = renderHook(() => useApi());

    let data: unknown;
    await act(async () => {
      data = await result.current.request({ endpoint: "/api/connections" });
    });

    expect(data).toEqual([{ id: "conn-1" }]);
    expect(redirectToLogin).not.toHaveBeenCalled();
  });

  it("redirects to login and rejects when the session expired", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ error: "Unauthorized" }, 401)),
    );
    const { result } = renderHook(() => useApi());

    let caught: unknown;
    await act(async () => {
      try {
        await result.current.request({ endpoint: "/api/connections" });
      } catch (error) {
        caught = error;
      }
    });

    expect(redirectToLogin).toHaveBeenCalledTimes(1);
    expect(caught).toBeInstanceOf(Error);
    expect((caught as Error).message).toBe("Unauthorized");
  });

  it("does not redirect for other failures", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ error: "Boom" }, 500)),
    );
    const { result } = renderHook(() => useApi());

    let caught: unknown;
    await act(async () => {
      try {
        await result.current.request({ endpoint: "/api/connections" });
      } catch (error) {
        caught = error;
      }
    });

    expect(redirectToLogin).not.toHaveBeenCalled();
    expect((caught as Error).message).toBe("Boom");
  });
});
