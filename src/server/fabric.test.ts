// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadFabricConfiguration } from "./fabric.js";

beforeEach(() => {
  for (const key of ["FABRIC_WORKSPACE_ID", "FABRIC_REPORT_ID", "FABRIC_TENANT_ID"]) vi.stubEnv(key, "");
});
afterEach(() => { vi.unstubAllEnvs(); });

describe("Fabric report configuration", () => {
  it("explicitly reports an unconfigured workspace", () => {
    expect(loadFabricConfiguration()).toEqual({ status: "not-configured" });
  });
  it("rejects partial, malformed and arbitrary URL configuration", () => {
    vi.stubEnv("FABRIC_REPORT_ID", "https://example.com");
    expect(loadFabricConfiguration).toThrow("Configure FABRIC_WORKSPACE_ID");
    vi.stubEnv("FABRIC_REPORT_ID", "11111111-1111-4111-8111-111111111111");
    expect(loadFabricConfiguration).toThrow("together");
  });
  it("builds only an authenticated official Power BI embed URL without credentials", () => {
    vi.stubEnv("FABRIC_WORKSPACE_ID", "11111111-1111-4111-8111-111111111111");
    vi.stubEnv("FABRIC_REPORT_ID", "22222222-2222-4222-8222-222222222222");
    vi.stubEnv("FABRIC_TENANT_ID", "33333333-3333-4333-8333-333333333333");
    const configuration = loadFabricConfiguration();
    expect(configuration.status).toBe("configured");
    const url = new URL(configuration.reportUrl!);
    expect(url.origin).toBe("https://app.powerbi.com");
    expect(url.pathname).toBe("/reportEmbed");
    expect(url.searchParams.get("autoAuth")).toBe("true");
    expect([...url.searchParams.keys()].sort()).toEqual(["autoAuth", "ctid", "groupId", "reportId"]);
  });
});
