/**
 * Resolves configuration values that may be either a literal environment
 * value or a reference to an Azure Key Vault secret, so credentials do not
 * have to be stored as plaintext environment variables or in deployment
 * manifests. A Key Vault reference has the form:
 *
 *   keyvault:<vault-name>/<secret-name>[/<version>]
 *
 * Resolution uses `DefaultAzureCredential`, matching the managed-identity
 * pattern already used for Azure Speech and Azure Maps in this repository.
 * This module does not provision a Key Vault, grant access policies, or
 * rotate secrets; it only resolves references at startup.
 */
import { SecretClient } from "@azure/keyvault-secrets";
import type { TokenCredential } from "@azure/identity";

const referencePattern = /^keyvault:([a-zA-Z0-9-]{3,24})\/([a-zA-Z0-9-]{1,127})(?:\/([0-9a-fA-F]{32}))?$/;

export interface SecretResolver {
  resolve(rawValue: string | undefined): Promise<string | undefined>;
  close(): void;
}

/** The minimal shape this module needs from a Key Vault secret client. */
export interface SecretGetter {
  getSecret(name: string, options?: { version?: string }): Promise<{ value?: string }>;
}

/**
 * Creates a resolver. `clientFactory` is an injection point for tests; it
 * defaults to a real `SecretClient` per vault, built with the supplied
 * credential (normally `DefaultAzureCredential`).
 */
export const createSecretResolver = (
  credential: TokenCredential,
  clientFactory: (vaultName: string) => SecretGetter = (vaultName) =>
    new SecretClient(`https://${vaultName}.vault.azure.net`, credential)
): SecretResolver => {
  const clients = new Map<string, SecretGetter>();
  const clientFor = (vaultName: string) => {
    const existing = clients.get(vaultName);
    if (existing) return existing;
    const client = clientFactory(vaultName);
    clients.set(vaultName, client);
    return client;
  };
  return {
    resolve: async (rawValue) => {
      if (!rawValue) return rawValue;
      const match = referencePattern.exec(rawValue);
      if (!match) return rawValue;
      const [, vaultName, secretName, version] = match;
      const secret = await clientFor(vaultName).getSecret(secretName, version ? { version } : undefined);
      if (!secret.value) {
        throw new Error(`Key Vault secret ${vaultName}/${secretName} has no value.`);
      }
      return secret.value;
    },
    close: () => clients.clear()
  };
};

/**
 * Resolves every value in `env` that matches the Key Vault reference syntax,
 * returning a copy of `env` with references replaced by resolved secrets.
 * Values that are not references (including unset variables) pass through
 * unchanged.
 */
export const resolveEnvSecrets = async (
  env: NodeJS.ProcessEnv,
  keys: string[],
  resolver: SecretResolver
): Promise<NodeJS.ProcessEnv> => {
  const resolved = { ...env };
  for (const key of keys) {
    const value = env[key];
    if (value === undefined) continue;
    resolved[key] = await resolver.resolve(value);
  }
  return resolved;
};
