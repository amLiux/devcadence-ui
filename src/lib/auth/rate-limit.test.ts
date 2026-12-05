import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { HortusConfig } from "./config";

interface Entry {
  score: number;
  member: string;
}

const fake = vi.hoisted(() => {
  const store = new Map<string, Entry[]>();
  let failConnect = false;

  function prune(key: string, max: number): void {
    const entries = store.get(key) ?? [];
    const kept = entries.filter((entry) => entry.score > max);
    if (kept.length > 0) store.set(key, kept);
    else store.delete(key);
  }

  class FakeRedis {
    async connect(): Promise<void> {
      if (failConnect) throw new Error("connect ECONNREFUSED");
    }

    disconnect(): void {}

    pipeline() {
      const ops: Array<{ type: "prune"; key: string; max: number } | { type: "card"; key: string }> = [];
      const chain = {
        zremrangebyscore: (key: string, _min: number, max: number) => {
          ops.push({ type: "prune", key, max });
          return chain;
        },
        zcard: (key: string) => {
          ops.push({ type: "card", key });
          return chain;
        },
        exec: async () => {
          const results: Array<[null, number]> = [];
          for (const op of ops) {
            if (op.type === "prune") {
              prune(op.key, op.max);
              results.push([null, 0]);
            } else {
              results.push([null, (store.get(op.key) ?? []).length]);
            }
          }
          return results;
        },
      };
      return chain;
    }

    async zadd(key: string, score: number, member: string): Promise<number> {
      const entries = store.get(key) ?? [];
      entries.push({ score, member });
      store.set(key, entries);
      return 1;
    }

    async pexpire(): Promise<number> {
      return 1;
    }

    async zrange(key: string, _start: number, _stop: number): Promise<string[]> {
      const entries = [...(store.get(key) ?? [])].sort((a, b) => a.score - b.score);
      const oldest = entries[0];
      return oldest ? [oldest.member, String(oldest.score)] : [];
    }

    async del(...keys: string[]): Promise<number> {
      let removed = 0;
      for (const key of keys) {
        if (store.delete(key)) removed += 1;
      }
      return removed;
    }
  }

  return {
    store,
    FakeRedis,
    reset() {
      store.clear();
      failConnect = false;
    },
    setFailConnect(value: boolean) {
      failConnect = value;
    },
  };
});

vi.mock("ioredis", () => ({ default: fake.FakeRedis }));

import {
  checkLoginRateLimit,
  clearLoginRateLimit,
  clientIp,
  emailFingerprint,
  normalizeEmail,
} from "./rate-limit";

const config: Pick<HortusConfig, "loginMaxAttempts" | "loginWindowSeconds"> = {
  loginMaxAttempts: 2,
  loginWindowSeconds: 300,
};

const input = { ip: "203.0.113.4", email: "User@Example.com" };

describe("normalizeEmail", () => {
  it("lowercases and trims", () => {
    expect(normalizeEmail("  User@Example.COM ")).toBe("user@example.com");
  });
});

describe("emailFingerprint", () => {
  it("is deterministic and case-insensitive", () => {
    expect(emailFingerprint("User@Example.com")).toBe(emailFingerprint(" user@example.COM "));
    expect(emailFingerprint("user@example.com")).toHaveLength(64);
  });

  it("differs for different addresses", () => {
    expect(emailFingerprint("a@example.com")).not.toBe(emailFingerprint("b@example.com"));
  });
});

describe("clientIp", () => {
  it("uses the first X-Forwarded-For hop", () => {
    const headers = new Headers({ "x-forwarded-for": "203.0.113.4, 10.0.0.1" });
    expect(clientIp(headers)).toBe("203.0.113.4");
  });

  it("falls back to X-Real-IP and then unknown", () => {
    expect(clientIp(new Headers({ "x-real-ip": "198.51.100.7" }))).toBe("198.51.100.7");
    expect(clientIp(new Headers())).toBe("unknown");
  });
});

describe("checkLoginRateLimit", () => {
  beforeEach(() => {
    fake.reset();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-05T00:00:00Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("allows attempts up to the limit", async () => {
    await expect(checkLoginRateLimit(input, config)).resolves.toEqual({ status: "allowed" });
    await expect(checkLoginRateLimit(input, config)).resolves.toEqual({ status: "allowed" });
  });

  it("blocks the attempt after the limit with a Retry-After inside the window", async () => {
    await checkLoginRateLimit(input, config);
    await checkLoginRateLimit(input, config);

    const result = await checkLoginRateLimit(input, config);

    expect(result.status).toBe("limited");
    if (result.status !== "limited") return;
    expect(result.retryAfter).toBeGreaterThan(0);
    expect(result.retryAfter).toBeLessThanOrEqual(config.loginWindowSeconds);
  });

  it("blocks on the email bucket even from a fresh IP", async () => {
    await checkLoginRateLimit(input, config);
    await checkLoginRateLimit(input, config);

    const result = await checkLoginRateLimit(
      { ...input, ip: "198.51.100.9" },
      config,
    );

    expect(result.status).toBe("limited");
  });

  it("blocks on the IP bucket even for a fresh email", async () => {
    await checkLoginRateLimit(input, config);
    await checkLoginRateLimit(input, config);

    const result = await checkLoginRateLimit(
      { ip: input.ip, email: "other@example.com" },
      config,
    );

    expect(result.status).toBe("limited");
  });

  it("prunes entries once the window has passed", async () => {
    await checkLoginRateLimit(input, config);
    await checkLoginRateLimit(input, config);
    expect((await checkLoginRateLimit(input, config)).status).toBe("limited");

    vi.advanceTimersByTime(config.loginWindowSeconds * 1000 + 1);

    await expect(checkLoginRateLimit(input, config)).resolves.toEqual({ status: "allowed" });
  });

  it("counts effort before authentication, so a blocked attempt is not free", async () => {
    await checkLoginRateLimit(input, config);
    await checkLoginRateLimit(input, config);
    await checkLoginRateLimit(input, config);

    // The blocked attempt still sits in the buckets: clearing is the only reset.
    expect((await checkLoginRateLimit(input, config)).status).toBe("limited");
  });
});

describe("clearLoginRateLimit", () => {
  beforeEach(() => {
    fake.reset();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-05T00:00:00Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("resets both buckets after a successful login", async () => {
    await checkLoginRateLimit(input, config);
    await checkLoginRateLimit(input, config);
    expect((await checkLoginRateLimit(input, config)).status).toBe("limited");

    await clearLoginRateLimit(input);

    expect(fake.store.size).toBe(0);
    await expect(checkLoginRateLimit(input, config)).resolves.toEqual({ status: "allowed" });
  });
});

describe("Redis failure", () => {
  beforeEach(() => {
    fake.reset();
  });

  it("returns unavailable instead of falling back to memory", async () => {
    fake.setFailConnect(true);

    await expect(checkLoginRateLimit(input, config)).resolves.toEqual({ status: "unavailable" });
  });

  it("does not throw when clearing fails", async () => {
    fake.setFailConnect(true);

    await expect(clearLoginRateLimit(input)).resolves.toBeUndefined();
  });
});
