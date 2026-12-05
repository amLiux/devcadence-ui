import { afterEach, describe, expect, it, vi } from "vitest";
import { createRedisClient, getRedisUrl } from "./client";

describe("getRedisUrl", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("defaults to localhost when REDIS_URL is unset", () => {
    vi.stubEnv("REDIS_URL", "");

    expect(getRedisUrl()).toBe("redis://localhost:6379");
  });

  it("uses REDIS_URL when set", () => {
    vi.stubEnv("REDIS_URL", "redis://cache.internal:6380");

    expect(getRedisUrl()).toBe("redis://cache.internal:6380");
  });
});

describe("createRedisClient", () => {
  it("does not connect on creation", () => {
    const client = createRedisClient();

    expect(client.status).toBe("wait");
    client.disconnect();
  });

  it("keeps the default fail-open policy low-config", () => {
    const client = createRedisClient({ connectTimeoutMs: 250 });

    expect(client.options.connectTimeout).toBe(250);
    expect(client.options.enableOfflineQueue).not.toBe(false);
    client.disconnect();
  });

  it("fails fast when asked, so callers can return 503 quickly", () => {
    const client = createRedisClient({ failFast: true });

    expect(client.options.maxRetriesPerRequest).toBe(1);
    expect(client.options.enableOfflineQueue).toBe(false);
    expect(client.options.retryStrategy?.(1)).toBeNull();
    client.disconnect();
  });
});
