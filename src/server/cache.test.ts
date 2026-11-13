// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { cached, createCacheFromEnv, createMemoryCache } from "./cache.js";

describe("in-memory cache", () => {
  it("stores and returns a value until it expires", async () => {
    const cache = createMemoryCache();
    await cache.set("key", { value: 1 }, 50);
    expect(await cache.get("key")).toEqual({ value: 1 });
    await new Promise(resolve => setTimeout(resolve, 70));
    expect(await cache.get("key")).toBeUndefined();
  });

  it("returns undefined for a missing key", async () => {
    const cache = createMemoryCache();
    expect(await cache.get("missing")).toBeUndefined();
  });

  it("deletes an entry on demand", async () => {
    const cache = createMemoryCache();
    await cache.set("key", "value", 10_000);
    await cache.delete("key");
    expect(await cache.get("key")).toBeUndefined();
  });

  it("close() clears all entries", async () => {
    const cache = createMemoryCache();
    await cache.set("key", "value", 10_000);
    await cache.close();
    expect(await cache.get("key")).toBeUndefined();
  });
});

describe("createCacheFromEnv", () => {
  it("defaults to the in-memory backend when REDIS_URL is unset", async () => {
    const cache = await createCacheFromEnv({});
    await cache.set("key", "value", 10_000);
    expect(await cache.get("key")).toBe("value");
  });
});

describe("cached() loader wrapper", () => {
  it("loads once and serves subsequent calls from cache", async () => {
    const cache = createMemoryCache();
    const load = vi.fn(async () => ({ generatedAt: 1 }));
    const read = cached(cache, "protocols", 10_000, load);
    const first = await read();
    const second = await read();
    expect(first).toBe(second);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("re-loads after the cached value expires", async () => {
    const cache = createMemoryCache();
    let call = 0;
    const load = vi.fn(async () => ++call);
    const read = cached(cache, "ttl-key", 30, load);
    expect(await read()).toBe(1);
    await new Promise(resolve => setTimeout(resolve, 50));
    expect(await read()).toBe(2);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("shares a single in-flight load across concurrent callers (no stampede)", async () => {
    const cache = createMemoryCache();
    const load = vi.fn(async () => {
      await new Promise(resolve => setTimeout(resolve, 20));
      return "value";
    });
    const read = cached(cache, "stampede-key", 10_000, load);
    const [a, b, c] = await Promise.all([read(), read(), read()]);
    expect([a, b, c]).toEqual(["value", "value", "value"]);
    expect(load).toHaveBeenCalledTimes(1);
  });
});
