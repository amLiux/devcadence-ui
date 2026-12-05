import Redis from "ioredis";

const DEFAULT_REDIS_URL = "redis://localhost:6379";

/** Single source of truth for the Redis address. */
export function getRedisUrl(): string {
  return process.env.REDIS_URL || DEFAULT_REDIS_URL;
}

export interface RedisClientOptions {
  /** Connection attempt timeout. Defaults to 1000 ms. */
  connectTimeoutMs?: number;
  /**
   * Disable retries and the offline queue so a caller can fail closed quickly.
   * The client is not reconnected automatically: create a new one per call.
   */
  failFast?: boolean;
}

/**
 * Builds a not-yet-connected client. Connection policy stays with the caller:
 * webhooks fall back to memory, login fails closed. A shared singleton is
 * deliberately avoided because a `failFast` client that lost its connection
 * would stay dead.
 */
export function createRedisClient(options: RedisClientOptions = {}): Redis {
  const base = {
    lazyConnect: true,
    connectTimeout: options.connectTimeoutMs ?? 1000,
  };

  if (!options.failFast) return new Redis(getRedisUrl(), base);

  return new Redis(getRedisUrl(), {
    ...base,
    maxRetriesPerRequest: 1,
    retryStrategy: () => null,
    enableOfflineQueue: false,
  });
}
