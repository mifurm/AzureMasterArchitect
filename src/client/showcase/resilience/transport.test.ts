// @vitest-environment node

import { describe, expect, it, vi } from "vitest";
import { createHttpTransport, describeError, TransportError } from "./transport";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const up = { telephony: "up", erica: "up", dispatch: "up" };
const state = { synthetic: true, dependencies: [], options: {}, operationalPlane: up };
const turn = { callId: "SYN-1", stages: [], notices: [], operationalPlane: up };
const transfer = { missingContext: [], before: {}, carried: {}, session: {} };
const correction = { callId: "SYN-1", to: "Somewhere", session: {} };

describe("HTTP transport", () => {
  it("reads state and posts chaos, turns and transfers as JSON", async () => {
    const fetchMock = vi.fn(async (url: string, _init?: RequestInit) =>
      json(url.endsWith("/turn") ? turn : url.endsWith("/transfer") ? transfer : url.endsWith("/correction") ? correction : state));
    const transport = createHttpTransport(fetchMock as unknown as typeof fetch);
    await transport.getState();
    await transport.setChaos({ wan: "down" });
    await transport.sendTurn({ callId: "SYN-1", centre: "oulu", text: "Apua", lang: "fi" });
    await transport.transfer({ callId: "SYN-1", toCentre: "vaasa", replicationLagMs: 200 });
    await transport.correct({ callId: "SYN-1", kind: "location", value: "Somewhere" });
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      "/api/ministry/resilience/state", "/api/ministry/resilience/chaos", "/api/ministry/resilience/turn", "/api/ministry/resilience/transfer",
      "/api/ministry/resilience/correction"
    ]);
    expect(fetchMock.mock.calls[0][1]).toBeUndefined();
    expect(fetchMock.mock.calls[1][1]).toMatchObject({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ wan: "down" }) });
  });

  it("reports an unreachable API explicitly instead of inventing a result", async () => {
    const transport = createHttpTransport((async () => { throw new TypeError("Failed to fetch"); }) as unknown as typeof fetch);
    await expect(transport.getState()).rejects.toThrow("The resilience API is unreachable (Failed to fetch).");
  });

  it("surfaces the server's validation message", async () => {
    const transport = createHttpTransport((async () => json({ error: "Invalid request.", details: ["dependency: Invalid option"] }, 400)) as unknown as typeof fetch);
    const failure = await transport.setChaos({ dependency: "asr", hub: "A", mode: "fail" }).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(TransportError);
    expect((failure as TransportError).status).toBe(400);
    expect((failure as TransportError).message).toBe("The resilience API refused the request: Invalid request. dependency: Invalid option");
  });

  it("rejects a response that is not what the contract promises", async () => {
    const html = (async () => new Response("<html>", { status: 200 })) as unknown as typeof fetch;
    await expect(createHttpTransport(html).getState()).rejects.toThrow("unexpected response");
    const wrongShape = (async () => json({ synthetic: false })) as unknown as typeof fetch;
    await expect(createHttpTransport(wrongShape).sendTurn({ callId: "x", centre: "oulu", text: "a", lang: "fi" })).rejects.toThrow("unexpected response");
    const notFound = (async () => new Response("Not found", { status: 404 })) as unknown as typeof fetch;
    await expect(createHttpTransport(notFound).getState()).rejects.toThrow("HTTP 404");
  });

  it("describes any thrown value for the error callout", () => {
    expect(describeError(new TransportError("nope"))).toBe("nope");
    expect(describeError("boom")).toBe("The resilience API could not be reached.");
  });
});
