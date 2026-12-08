/** A cache that holds at most `maxBytes` and drops the least recently used entry first. */
export interface ByteCache<V> {
  get(key: string): V | undefined;
  set(key: string, value: V): void;
  has(key: string): boolean;
  readonly bytes: number;
  readonly size: number;
}

export const createByteCache = <V>(maxBytes: number, sizeOf: (value: V) => number): ByteCache<V> => {
  const entries = new Map<string, { value: V; size: number }>();
  let bytes = 0;
  return {
    get(key) {
      const entry = entries.get(key);
      if (!entry) return undefined;
      entries.delete(key);
      entries.set(key, entry);
      return entry.value;
    },
    set(key, value) {
      const previous = entries.get(key);
      if (previous) { bytes -= previous.size; entries.delete(key); }
      const size = sizeOf(value);
      entries.set(key, { value, size });
      bytes += size;
      for (const [oldest, entry] of entries) {
        if (bytes <= maxBytes || oldest === key) break;
        entries.delete(oldest);
        bytes -= entry.size;
      }
    },
    has: key => entries.has(key),
    get bytes() { return bytes; },
    get size() { return entries.size; }
  };
};

/** Runs `work` over `items`, at most `limit` at a time, and keeps the order of the results. */
export const mapLimit = async <T, R>(items: readonly T[], limit: number, work: (item: T, index: number) => Promise<R>): Promise<R[]> => {
  const results = new Array<R>(items.length);
  let next = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await work(items[index], index);
    }
  });
  await Promise.all(runners);
  return results;
};
