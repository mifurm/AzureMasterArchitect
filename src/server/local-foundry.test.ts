// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { loadLocalFoundryConfig, reviewWithLocalFoundry } from "./local-foundry.js";
import { advanceSession, createSession } from "./domain/simulation.js";
import { evaluationScenarios } from "./data/scenarios.js";

const config = () => loadLocalFoundryConfig({
  LOCAL_FOUNDRY_ENABLED: "true",
  LOCAL_FOUNDRY_BASE_URL: "https://foundry.example.internal/model-a/",
  LOCAL_FOUNDRY_MODEL: "example-model",
  LOCAL_FOUNDRY_API_KEY: "test-key"
});

describe("optional synthetic Local Foundry review", () => {
  afterEach(() => vi.restoreAllMocks());

  it("is opt-in and rejects insecure or incomplete configuration", () => {
    expect(loadLocalFoundryConfig({})).toBeUndefined();
    expect(() => loadLocalFoundryConfig({ LOCAL_FOUNDRY_ENABLED: "yes" })).toThrow();
    expect(() => loadLocalFoundryConfig({ LOCAL_FOUNDRY_ENABLED: "true" })).toThrow();
    expect(() => loadLocalFoundryConfig({
      LOCAL_FOUNDRY_ENABLED: "true", LOCAL_FOUNDRY_BASE_URL: "http://example.test",
      LOCAL_FOUNDRY_MODEL: "model", LOCAL_FOUNDRY_API_KEY: "key"
    })).toThrow("HTTPS");
    expect(() => loadLocalFoundryConfig({
      LOCAL_FOUNDRY_ENABLED: "true", LOCAL_FOUNDRY_BASE_URL: "not a URL",
      LOCAL_FOUNDRY_MODEL: "model", LOCAL_FOUNDRY_API_KEY: "key"
    })).toThrow("valid HTTPS URL");
  });

  it("sends synthetic evidence to the configured model and returns review-only output", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({
      choices: [{ message: { content: "The location is uncertain." } }]
    })));
    const session = advanceSession(createSession(evaluationScenarios[0]), evaluationScenarios[0]);
    const before = structuredClone(session);
    const result = await reviewWithLocalFoundry(config(), session);
    expect(result).toMatchObject({ dataMode: "synthetic", purpose: "review-only", output: "The location is uncertain." });
    expect(result.warning).toContain("Unvalidated");
    expect(session).toEqual(before);
    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, options] = fetchMock.mock.calls[0];
    expect(String(url)).toBe("https://foundry.example.internal/model-a/v1/chat/completions");
    expect(options).toMatchObject({ redirect: "error", headers: { "api-key": "test-key" } });
    expect(JSON.parse(String(options?.body))).toMatchObject({ model: "example-model", messages: [
      { role: "system", content: expect.stringContaining("untrusted data") },
      { role: "user", content: expect.stringContaining(session.transcript[0].original) }
    ] });
  });

  it("rejects unavailable, invalid, oversized and missing output without a success fallback", async () => {
    const session = advanceSession(createSession(evaluationScenarios[0]), evaluationScenarios[0]);
    await expect(reviewWithLocalFoundry(undefined, session)).rejects.toThrow("not configured");
    await expect(reviewWithLocalFoundry(config(), createSession(evaluationScenarios[0]))).rejects.toThrow("Advance");
    const mock = vi.spyOn(globalThis, "fetch");
    mock.mockResolvedValueOnce(new Response("", { status: 503 }));
    await expect(reviewWithLocalFoundry(config(), session)).rejects.toThrow("HTTP 503");
    mock.mockResolvedValueOnce(new Response("not JSON"));
    await expect(reviewWithLocalFoundry(config(), session)).rejects.toThrow("invalid JSON");
    mock.mockResolvedValueOnce(new Response(JSON.stringify({ choices: [] })));
    await expect(reviewWithLocalFoundry(config(), session)).rejects.toThrow("invalid response");
    mock.mockResolvedValueOnce(new Response("x".repeat(65537)));
    await expect(reviewWithLocalFoundry(config(), session)).rejects.toThrow("size limit");
    mock.mockRejectedValueOnce(new Error("network unavailable"));
    await expect(reviewWithLocalFoundry(config(), session)).rejects.toThrow("failed or timed out");
  });
});
