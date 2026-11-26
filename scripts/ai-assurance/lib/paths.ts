import { fileURLToPath } from "node:url";

/** The repository root, found from this file's own location so the harness works from any working directory. */
export const repoRoot = fileURLToPath(new URL("../../../", import.meta.url));

export const fromRoot = (...parts: string[]): string => `${repoRoot}${parts.join("/")}`;
