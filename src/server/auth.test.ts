// @vitest-environment node
import { describe, expect, it } from "vitest";
import express from "express";
import request from "supertest";
import {
  assertRoleAuthorized,
  issueDevToken,
  loadAuthConfig,
  requireAuth,
  verifyBearerToken
} from "./auth.js";
import { SimulationError } from "./domain/simulation.js";

const devSecret = "a".repeat(32);

describe("loadAuthConfig", () => {
  it("defaults to disabled authentication", () => {
    const config = loadAuthConfig({});
    expect(config.required).toBe(false);
    expect(config.devTokensEnabled).toBe(false);
  });

  it("rejects AUTH_REQUIRE=true without any verifier configured", () => {
    expect(() => loadAuthConfig({ AUTH_REQUIRE: "true" })).toThrow(/needs either/);
  });

  it("rejects dev tokens combined with an OIDC issuer", () => {
    expect(() => loadAuthConfig({
      AUTH_DEV_TOKENS: "true",
      AUTH_DEV_HMAC_SECRET: devSecret,
      AUTH_OIDC_ISSUER: "https://issuer.example.test",
      AUTH_OIDC_AUDIENCE: "aud",
      AUTH_OIDC_JWKS_URI: "https://issuer.example.test/jwks"
    })).toThrow(/cannot be enabled together/);
  });

  it("rejects a short or missing dev secret when dev tokens are enabled", () => {
    expect(() => loadAuthConfig({ AUTH_DEV_TOKENS: "true" })).toThrow(/AUTH_DEV_HMAC_SECRET/);
    expect(() => loadAuthConfig({ AUTH_DEV_TOKENS: "true", AUTH_DEV_HMAC_SECRET: "short" })).toThrow(/AUTH_DEV_HMAC_SECRET/);
  });

  it("rejects partially configured OIDC settings", () => {
    expect(() => loadAuthConfig({ AUTH_OIDC_ISSUER: "https://issuer.example.test" })).toThrow(/must all be set together/);
  });

  it("accepts a complete dev-token configuration", () => {
    const config = loadAuthConfig({ AUTH_REQUIRE: "true", AUTH_DEV_TOKENS: "true", AUTH_DEV_HMAC_SECRET: devSecret });
    expect(config.required).toBe(true);
    expect(config.devTokensEnabled).toBe(true);
  });
});

describe("dev token issuance and verification", () => {
  it("issues a token that verifies back to the same subject and roles", async () => {
    const config = loadAuthConfig({ AUTH_DEV_TOKENS: "true", AUTH_DEV_HMAC_SECRET: devSecret });
    const token = await issueDevToken("operator-1", ["operator", "dispatcher"], config);
    const identity = await verifyBearerToken(token, config);
    expect(identity).toEqual({ subject: "operator-1", roles: ["operator", "dispatcher"] });
  });

  it("refuses to issue a token when dev tokens are disabled", async () => {
    const config = loadAuthConfig({});
    await expect(issueDevToken("x", [], config)).rejects.toThrow(SimulationError);
  });

  it("rejects a token signed with a different secret", async () => {
    const issuer = loadAuthConfig({ AUTH_DEV_TOKENS: "true", AUTH_DEV_HMAC_SECRET: devSecret });
    const verifier = loadAuthConfig({ AUTH_DEV_TOKENS: "true", AUTH_DEV_HMAC_SECRET: "b".repeat(32) });
    const token = await issueDevToken("operator-1", ["operator"], issuer);
    await expect(verifyBearerToken(token, verifier)).rejects.toThrow();
  });

  it("rejects verification when no verifier is configured at all", async () => {
    const config = loadAuthConfig({});
    await expect(verifyBearerToken("anything", config)).rejects.toThrow("not configured");
  });
});

describe("requireAuth middleware", () => {
  const buildApp = (config: ReturnType<typeof loadAuthConfig>) => {
    const app = express();
    app.use(requireAuth(config));
    app.get("/protected", (request, response) => {
      response.json({ auth: request.auth ?? null });
    });
    app.use((error: unknown, _request: express.Request, response: express.Response, _next: express.NextFunction) => {
      if (error instanceof SimulationError) {
        response.status(error.statusCode).json({ error: error.message });
        return;
      }
      response.status(500).json({ error: "unexpected" });
    });
    return app;
  };

  it("passes through untouched when authentication is not required", async () => {
    const app = buildApp(loadAuthConfig({}));
    const response = await request(app).get("/protected");
    expect(response.status).toBe(200);
    expect(response.body.auth).toBeNull();
  });

  it("rejects a missing Authorization header when required", async () => {
    const app = buildApp(loadAuthConfig({ AUTH_REQUIRE: "true", AUTH_DEV_TOKENS: "true", AUTH_DEV_HMAC_SECRET: devSecret }));
    const response = await request(app).get("/protected");
    expect(response.status).toBe(401);
  });

  it("rejects an invalid token when required", async () => {
    const app = buildApp(loadAuthConfig({ AUTH_REQUIRE: "true", AUTH_DEV_TOKENS: "true", AUTH_DEV_HMAC_SECRET: devSecret }));
    const response = await request(app).get("/protected").set("Authorization", "Bearer not-a-real-token");
    expect(response.status).toBe(401);
  });

  it("accepts a valid dev token and attaches the identity to the request", async () => {
    const config = loadAuthConfig({ AUTH_REQUIRE: "true", AUTH_DEV_TOKENS: "true", AUTH_DEV_HMAC_SECRET: devSecret });
    const token = await issueDevToken("operator-1", ["operator"], config);
    const app = buildApp(config);
    const response = await request(app).get("/protected").set("Authorization", `Bearer ${token}`);
    expect(response.status).toBe(200);
    expect(response.body.auth).toEqual({ subject: "operator-1", roles: ["operator"] });
  });
});

describe("assertRoleAuthorized", () => {
  const fakeRequest = (auth?: { subject: string; roles: string[] }) => ({ auth }) as unknown as Parameters<typeof assertRoleAuthorized>[0];

  it("is a no-op when authentication is not enabled (request.auth is undefined)", () => {
    expect(() => assertRoleAuthorized(fakeRequest(undefined), "operator")).not.toThrow();
  });

  it("allows a role granted to the authenticated identity", () => {
    expect(() => assertRoleAuthorized(fakeRequest({ subject: "x", roles: ["operator", "supervisor"] }), "operator")).not.toThrow();
  });

  it("rejects a claimed role not granted to the authenticated identity", () => {
    expect(() => assertRoleAuthorized(fakeRequest({ subject: "x", roles: ["operator"] }), "supervisor"))
      .toThrow(/not authorized for the supervisor role/);
  });
});
