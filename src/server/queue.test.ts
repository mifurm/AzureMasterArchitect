// @vitest-environment node
import { describe, expect, it } from "vitest";
import { createBoundedQueue, QueueOverloadError } from "./queue.js";

const deferred = <T>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => { resolve = r; });
  return { promise, resolve };
};

describe("bounded concurrency queue", () => {
  it("runs tasks immediately while under the concurrency limit", async () => {
    const queue = createBoundedQueue("test", { concurrency: 2, maxQueueLength: 0 });
    const result = await queue.run(async () => "done");
    expect(result).toBe("done");
    expect(queue.inFlight).toBe(0);
  });

  it("queues a task past the concurrency limit and runs it once a slot frees up", async () => {
    const queue = createBoundedQueue("test", { concurrency: 1, maxQueueLength: 1 });
    const first = deferred<void>();
    const firstTask = queue.run(async () => { await first.promise; return "first"; });
    // Let the first task actually start before queuing the second.
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(queue.inFlight).toBe(1);

    const secondTask = queue.run(async () => "second");
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(queue.waiting).toBe(1);

    first.resolve();
    expect(await firstTask).toBe("first");
    expect(await secondTask).toBe("second");
    expect(queue.inFlight).toBe(0);
    expect(queue.waiting).toBe(0);
  });

  it("rejects new work with QueueOverloadError once the wait list is full", async () => {
    const queue = createBoundedQueue("live-turn", { concurrency: 1, maxQueueLength: 1 });
    const blocker = deferred<void>();
    void queue.run(async () => { await blocker.promise; });
    await new Promise((resolve) => setTimeout(resolve, 0));
    void queue.run(async () => "queued").catch(() => undefined);
    await new Promise((resolve) => setTimeout(resolve, 0));

    await expect(queue.run(async () => "overflow")).rejects.toBeInstanceOf(QueueOverloadError);
    blocker.resolve();
  });

  it("releases a slot even when the task throws, so the queue recovers", async () => {
    const queue = createBoundedQueue("test", { concurrency: 1, maxQueueLength: 0 });
    await expect(queue.run(async () => { throw new Error("boom"); })).rejects.toThrow("boom");
    expect(queue.inFlight).toBe(0);
    expect(await queue.run(async () => "recovered")).toBe("recovered");
  });

  it("validates its configuration", () => {
    expect(() => createBoundedQueue("test", { concurrency: 0, maxQueueLength: 0 })).toThrow("concurrency");
    expect(() => createBoundedQueue("test", { concurrency: 1, maxQueueLength: -1 })).toThrow("maxQueueLength");
  });
});
