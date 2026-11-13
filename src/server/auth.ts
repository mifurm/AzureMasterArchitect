/**
 * Opt-in application authentication and role-binding enforcement.
 *
 * The POC's existing trust model accepts a client-supplied `role` string on
 * every mutating request, matching `scope.md`'s simulated-role design but
 * with no identity behind it (see `docs/assurance-register.md`). This module
 * adds a real authenticated-identity layer: a bearer token (either a
 * production OIDC/Entra ID token verified against a remote JWKS, or an
 * explicitly separate HMAC-signed development token) is required, and the
 * authenticated identity's granted roles are checked against the role the
 * request claims to act as.
 *
 * This is disabled by default (`AUTH_REQUIRE` unset) so the existing
 * synthetic-POC behavior, and the existing test suite, are unchanged unless
 * an operator explicitly opts in. It does not implement full enterprise
 * identity (provisioning, session revocation, MFA policy) and does not by
 * itself authorize real emergency-call use.
 */
import { SignJWT, createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";
import type { NextFunction, Request, Response } from "express";
import { SimulationError } from "./domain/simulation.js";

export interface AuthenticatedIdentity {
  subject: string;
  roles: string[];
}

export interface AuthConfig {
  required: boolean;
  devTokensEnabled: boolean;
  hmacSecret?: Uint8Array;
  oidc?: { issuer: string; audience: string; jwks: JWTVerifyGetKey; rolesClaim: string };
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: AuthenticatedIdentity;
    }
  }
}

export const loadAuthConfig = (env: NodeJS.ProcessEnv): AuthConfig => {
  const required = env.AUTH_REQUIRE === "true";
  const devTokensEnabled = env.AUTH_DEV_TOKENS === "true";
  const issuer = env.AUTH_OIDC_ISSUER?.trim();
  const audience = env.AUTH_OIDC_AUDIENCE?.trim();
  const jwksUri = env.AUTH_OIDC_JWKS_URI?.trim();
  const anyOidc = issuer || audience || jwksUri;
  if (anyOidc && (!issuer || !audience || !jwksUri)) {
    throw new Error("AUTH_OIDC_ISSUER, AUTH_OIDC_AUDIENCE and AUTH_OIDC_JWKS_URI must all be set together.");
  }
  if (devTokensEnabled && issuer) {
    throw new Error("AUTH_DEV_TOKENS cannot be enabled together with AUTH_OIDC_ISSUER; development tokens must never be trusted in an OIDC-configured environment.");
  }
  const hmacSecretValue = env.AUTH_DEV_HMAC_SECRET?.trim();
  if (devTokensEnabled && (!hmacSecretValue || hmacSecretValue.length < 32)) {
    throw new Error("AUTH_DEV_HMAC_SECRET (32+ characters) is required when AUTH_DEV_TOKENS=true.");
  }
  if (required && !issuer && !devTokensEnabled) {
    throw new Error("AUTH_REQUIRE=true needs either AUTH_OIDC_ISSUER/AUTH_OIDC_AUDIENCE/AUTH_OIDC_JWKS_URI, or AUTH_DEV_TOKENS=true for local/dev/test use.");
  }
  return {
    required,
    devTokensEnabled,
    hmacSecret: hmacSecretValue ? new TextEncoder().encode(hmacSecretValue) : undefined,
    oidc: issuer
      ? { issuer, audience: audience!, jwks: createRemoteJWKSet(new URL(jwksUri!)), rolesClaim: env.AUTH_OIDC_ROLES_CLAIM?.trim() || "roles" }
      : undefined
  };
};

const rolesFromClaim = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((role): role is string => typeof role === "string") : [];

export const verifyBearerToken = async (token: string, config: AuthConfig): Promise<AuthenticatedIdentity> => {
  if (config.oidc) {
    const { payload } = await jwtVerify(token, config.oidc.jwks, {
      issuer: config.oidc.issuer,
      audience: config.oidc.audience
    });
    if (!payload.sub) throw new SimulationError("Authentication token is missing a subject.", 401);
    return { subject: payload.sub, roles: rolesFromClaim(payload[config.oidc.rolesClaim]) };
  }
  if (config.devTokensEnabled && config.hmacSecret) {
    const { payload } = await jwtVerify(token, config.hmacSecret, { algorithms: ["HS256"] });
    if (payload.dev !== true) throw new SimulationError("Development token is missing the required dev claim.", 401);
    if (!payload.sub) throw new SimulationError("Authentication token is missing a subject.", 401);
    return { subject: payload.sub, roles: rolesFromClaim(payload.roles) };
  }
  throw new SimulationError("Authentication is not configured.", 503);
};

export const issueDevToken = async (subject: string, roles: string[], config: AuthConfig): Promise<string> => {
  if (!config.devTokensEnabled || !config.hmacSecret) {
    throw new SimulationError("Development tokens are disabled. Set AUTH_DEV_TOKENS=true only in a local/dev/test environment.", 503);
  }
  return new SignJWT({ roles, dev: true })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(subject)
    .setIssuedAt()
    .setExpirationTime("2h")
    .sign(config.hmacSecret);
};

export const requireAuth = (config: AuthConfig) =>
  async (request: Request, _response: Response, next: NextFunction) => {
    if (!config.required) {
      next();
      return;
    }
    const header = request.header("authorization");
    const match = header ? /^Bearer\s+(.+)$/i.exec(header) : null;
    if (!match) {
      next(new SimulationError("Authentication required. Provide an Authorization: Bearer token.", 401));
      return;
    }
    try {
      request.auth = await verifyBearerToken(match[1], config);
      next();
    } catch (error) {
      next(error instanceof SimulationError ? error : new SimulationError("Invalid or expired authentication token.", 401));
    }
  };

/**
 * Confirms the authenticated identity on `request` (when authentication is
 * required) is actually granted the role it claims to act as in the request
 * body. When authentication is not required (the default POC configuration)
 * this is a no-op, preserving the existing simulated-role trust model.
 */
export const assertRoleAuthorized = (request: Request, claimedRole: string): void => {
  if (!request.auth) return;
  if (!request.auth.roles.includes(claimedRole)) {
    throw new SimulationError(`Authenticated identity is not authorized for the ${claimedRole} role.`, 403);
  }
};
