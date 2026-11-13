/**
 * A pluggable read-cache for low-churn, read-heavy data (protocol catalog,
 * fleet configuration, executive report snapshots) so a national-scale
 * deployment is not forced to recompute or re-read the same data on every
 * request. The default backend is in-process and requires no external
 * dependency; an optional Redis-backed backend can be enabled with
 * `REDIS_URL` for multi-instance deployments where cache entries must be
 * shared across horizontally scaled replicas.
 */

import Redis from "ioredis";

export interface Cache {
  get<T>(key: string): Promise<T | undefined>;
  set<T>(key: string, value: T, ttlMs: number): Promise<void>;
  delete(key: string): Promise<void>;
  close(): Promise<void>;
}

interface MemoryEntry {
  value: unknown;
  expiresAt: number;
}

export const createMemoryCache = (): Cache => {
  const store = new Map<string, MemoryEntry>();
  return {
    get: async <T>(key: string) => {
      const entry = store.get(key);
      if (!entry) return undefined;
      if (Date.now() >= entry.expiresAt) {
        store.delete(key);
        return undefined;
      }
      return entry.value as T;
    },
    set: async <T>(key: string, value: T, ttlMs: number) => {
      store.set(key, { value, expiresAt: Date.now() + ttlMs });
    },
    delete: async (key: string) => {
      store.delete(key);
    },
    close: async () => {
      store.clear();
    }
  };
};

interface RedisLike {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, mode: "PX", duration: number): Promise<unknown>;
  del(key: string): Promise<unknown>;
  quit(): Promise<unknown>;
}

/**
 * Creates a Redis-backed cache for sharing entries across replicas. This path
 * is implemented but not exercised against a real Redis server in this
 * repository's test suite; it is validated only through the in-memory
 * backend and a mocked Redis client. Operators must validate it against
 * their own Redis deployment before relying on it in production.
 */
// ioredis ships a CommonJS build whose declaration file does not line up
// cleanly with Node's ESM/NodeNext default-import interop; the unknown cast
// avoids fighting that mismatch while keeping the runtime behavior correct.
const RedisClient = Redis as unknown as new (url: string, options: Record<string, unknown>) => RedisLike;

export const createRedisCache = async (
  redisUrl: string,
  clientFactory: (url: string) => RedisLike = (url) => new RedisClient(url, { lazyConnect: true, maxRetriesPerRequest: 1 })
): Promise<Cache> => {
  const client = clientFactory(redisUrl);
  return {
    get: async <T>(key: string) => {
      const raw = await client.get(key);
      return raw === null ? undefined : (JSON.parse(raw) as T);
    },
    set: async <T>(key: string, value: T, ttlMs: number) => {
      await client.set(key, JSON.stringify(value), "PX", ttlMs);
    },
    delete: async (key: string) => {
      await client.del(key);
    },
    close: async () => {
      await client.quit();
    }
  };
};

export const createCacheFromEnv = async (env: NodeJS.ProcessEnv): Promise<Cache> => {
  const redisUrl = env.REDIS_URL?.trim();
  if (!redisUrl) return createMemoryCache();
  return createRedisCache(redisUrl);
};

/**
 * Wraps a loader function so repeated calls within `ttlMs` return the cached
 * value instead of recomputing or re-reading configuration. A single
 * in-flight load is shared across concurrent callers to avoid a cache
 * stampede.
 */
export const cached = <T>(cache: Cache, key: string, ttlMs: number, load: () => Promise<T> | T) => {
  let inFlight: Promise<T> | undefined;
  return async (): Promise<T> => {
    const hit = await cache.get<T>(key);
    if (hit !== undefined) return hit;
    if (inFlight) return inFlight;
    inFlight = (async () => {
      try {
        const value = await load();
        await cache.set(key, value, ttlMs);
        return value;
      } finally {
        inFlight = undefined;
      }
    })();
    return inFlight;
  };
};
