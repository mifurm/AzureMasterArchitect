// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { createSecretResolver, resolveEnvSecrets } from "./secrets.js";

const fakeCredential = { getToken: vi.fn() };

describe("Key Vault secret reference resolver", () => {
  it("passes through plain values unchanged", async () => {
    const resolver = createSecretResolver(fakeCredential, () => ({ getSecret: vi.fn() }));
    expect(await resolver.resolve("plain-value")).toBe("plain-value");
    expect(await resolver.resolve(undefined)).toBeUndefined();
  });

  it("resolves a keyvault:// reference using the matching vault client", async () => {
    const getSecret = vi.fn(async (name: string) => ({ value: `secret-for-${name}` }));
    const resolver = createSecretResolver(fakeCredential, () => ({ getSecret }));
    const resolved = await resolver.resolve("keyvault:my-vault/db-password");
    expect(resolved).toBe("secret-for-db-password");
    expect(getSecret).toHaveBeenCalledWith("db-password", undefined);
  });

  it("supports an explicit secret version", async () => {
    const getSecret = vi.fn(async () => ({ value: "pinned" }));
    const resolver = createSecretResolver(fakeCredential, () => ({ getSecret }));
    const version = "a".repeat(32);
    await resolver.resolve(`keyvault:my-vault/db-password/${version}`);
    expect(getSecret).toHaveBeenCalledWith("db-password", { version });
  });

  it("reuses one client per vault across multiple resolutions", async () => {
    const factory = vi.fn(() => ({ getSecret: vi.fn(async () => ({ value: "x" })) }));
    const resolver = createSecretResolver(fakeCredential, factory);
    await resolver.resolve("keyvault:shared-vault/a");
    await resolver.resolve("keyvault:shared-vault/b");
    expect(factory).toHaveBeenCalledTimes(1);
  });

  it("throws when the resolved secret has no value", async () => {
    const resolver = createSecretResolver(fakeCredential, () => ({ getSecret: vi.fn(async () => ({ value: undefined })) }));
    await expect(resolver.resolve("keyvault:my-vault/empty")).rejects.toThrow("no value");
  });

  it("treats a malformed reference as a literal value", async () => {
    const resolver = createSecretResolver(fakeCredential, () => ({ getSecret: vi.fn() }));
    expect(await resolver.resolve("keyvault:bad")).toBe("keyvault:bad");
  });
});

describe("resolveEnvSecrets", () => {
  it("resolves only the requested keys and leaves others untouched", async () => {
    const getSecret = vi.fn(async () => ({ value: "resolved-secret" }));
    const resolver = createSecretResolver(fakeCredential, () => ({ getSecret }));
    const env = {
      DATABASE_URL: "keyvault:my-vault/database-url",
      OTHER: "unrelated",
      UNSET: undefined
    } as NodeJS.ProcessEnv;
    const resolved = await resolveEnvSecrets(env, ["DATABASE_URL", "UNSET"], resolver);
    expect(resolved.DATABASE_URL).toBe("resolved-secret");
    expect(resolved.OTHER).toBe("unrelated");
    expect(resolved.UNSET).toBeUndefined();
  });
});
