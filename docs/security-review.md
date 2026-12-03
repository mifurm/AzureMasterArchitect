# Security review, November 2026

A review of the whole repository ahead of the CI/CD work in [cicd.md](./cicd.md). Every automated check below now runs in
the pipeline, so the baseline cannot drift.

**Method.** The scanners ran over the full tree and history: gitleaks (every commit), Semgrep (94 rules over 288 files), Trivy
(lockfile, Dockerfile, Kubernetes manifests, built image), hadolint, shellcheck, the Bicep linter, PSRule for Azure, actionlint
and zizmor. The HTTP surface (`src/server/app.ts`, `auth.ts`, the session stores, `local-foundry.ts`, `secrets.ts`), the
`Dockerfile`, `infra/main.bicep`, the shell scripts and the Azure Local assets were read by hand.

**Clean.** No secret in any commit. No known vulnerability in the npm lockfile. No dangerous sink (`eval`,
`innerHTML`, `dangerouslySetInnerHTML`, child processes) in non-test source. The PostgreSQL store binds every parameter (the one
interpolated fragment is a fixed `FOR UPDATE` choice). Request bodies are validated with zod and bounded; JSON bodies are
limited to 256 kB and audio chunks to 1 MB. The Kubernetes and systemd assets are hardened (non-root, seccomp, read-only root
filesystem, no capabilities, `NoNewPrivileges`).

## Fixed in the pipeline change

| # | Finding | Impact | Fix |
|---|---|---|---|
| F-1 | The image contained npm's debug logs (`/root/.npm/_logs`) with **180 signed Azure Blob URLs** of the package feed. | Short-lived, read-only links to public packages, but secret-shaped, copied into every pushed image, and flagged by every secret scanner. | The npm cache and logs are removed in the same layer. Trivy: 0 secrets. |
| F-2 | The runtime image carried the npm CLI, whose bundled dependencies had **10 fixable HIGH CVEs** (brace-expansion, ip-address, pacote, picomatch, sigstore), because the app was started with `npm start`. | Low exploitability (npm never runs), but it would block any image gate. | `node` is the entrypoint; npm and corepack are removed. Trivy: 0 HIGH/CRITICAL, was 10. |
| F-3 | The Docker build context was "everything except a list of names". | Local azd state (`.azure/*/.env` holds the database password), decks and documents travelled to the build service. | `.dockerignore` is an allowlist of the seven paths the `Dockerfile` copies. |
| F-4 | The base image was a moving tag. | Unreproducible builds, silent base changes. | Pinned by digest; Dependabot proposes updates. |
| F-5 | No container `HEALTHCHECK`. | `docker run` could not tell a live process from a hung one. | Added, on the dependency-free `/api/health/live`. |

## Open: application

Not changed here; each is small and listed with its fix.

| # | Severity | Finding | Fix |
|---|---|---|---|
| A-1 | Fixed (was Medium) | The rate limiter had no `trust proxy`, so behind the Container Apps ingress every visitor shared one 600 requests per minute bucket (and `express-rate-limit` logged a validation error). One noisy client could lock everyone out. | `app.set("trust proxy", 1)` in `createApp`, made with the Start database button, whose six-a-minute limit would have made the shared bucket cheap to exhaust. A test gives two forwarded addresses separate buckets. |
| A-2 | Medium, by design | The public demonstration has no client authentication: anyone can list, change and delete every saved call, obtain Speech and Maps tokens, and write to the incident register. Documented for synthetic data. | `AUTH_REQUIRE=true` with Entra ID before any non-synthetic use; keep `PUBLIC_DEMO_INGRESS=false` otherwise. |
| A-3 | Medium | Content-Security-Policy is disabled (`helmet({ contentSecurityPolicy: false })`) because Speech and Maps need an allow-list. | Ship a Report-Only policy first, then enforce. |
| A-4 | Low | `AUTH_DEV_TOKENS=true` (anyone can mint any role through `POST /api/auth/dev-token`) is rejected next to OIDC but not when `NODE_ENV=production`. It is off by default. | Refuse it in production. |
| A-5 | Low | `src/server/secrets.ts` (Key Vault references) is tested but never called at start-up, so `keyvault:` values are not resolved although the README lists it as implemented. | Wire it into `index.ts`, or reword the README. |
| A-6 | Info | `src/shared/ministry/agents/llmExtractor.ts` can send a bearer key from its config and lives in shared code that the browser bundle includes. Off by default. | Never configure it client-side; route it through the server. |
| A-7 | Info | The first `/api/evaluation` after a start blocks the event loop for about 6 s. Probes use `/api/health/live` and a single miss restarts nothing, and the smoke test allows it. | Compute at start-up or in a worker. |
| A-8 | Medium | The generic error handler logs the whole error object. For a failed database write that includes the bound parameters, which are the session snapshot, so with real caller data the transcript would reach the logs. Found while tracing the NUL-byte failure in the AI red team (F-AI-6 in [ai-assurance.md](./ai-assurance.md)); the test in `app.test.ts` pins the current behaviour. | Log the error's name, code and message only, and keep the parameters out. |

The AI evaluation and red team has its own findings (guard, retrieval, LLM extractor, API robustness) in
[ai-assurance.md](./ai-assurance.md#first-run-what-it-found).

## Open: platform

| # | Finding | Note |
|---|---|---|
| P-1 | The infrastructure keeps the public endpoints, password authentication and single-zone sizing of a demonstration. | Itemised, with the production fix, in the [risk register](./cicd.md#infrastructure-risk-register); the pipeline fails on anything new. |
| P-2 | The Azure Local manifest probes readiness on the deep `/api/health` (`deploy/azure-local/aks/deployment.yaml`), unlike the Container Apps probes. A database outage would take every pod out of the Service. | Use `/api/health/live`. |
| P-3 | The lockfile resolves from Microsoft's public 1ES npm feed. | Works anonymously from Azure; see [limits](./cicd.md#limits-of-this-setup). |
| P-4 | Free GitHub plan: no branch protection, rulesets, CodeQL, push protection or dependency review. | The pipeline replaces them; see [limits](./cicd.md#limits-of-this-setup). |
