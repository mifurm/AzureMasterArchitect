# Northstar 112 Rust preview

This is an isolated migration preview, not a replacement for the existing
TypeScript application. It is read-only by default and can optionally serve
authenticated, synthetic-only scripted sessions against local PostgreSQL.
Do not deploy it as Northstar 112 or use it for real calls or dispatch.

From the repository root, with a current stable Rust toolchain:

```sh
cargo test --locked --manifest-path rust/Cargo.toml --workspace
cargo run --locked --manifest-path rust/Cargo.toml -p northstar-web
```

Open [the preview](http://127.0.0.1:3102). The preview binds only to loopback;
set `PORT` to choose another local port. An isolated container can explicitly
set `HOST=0.0.0.0` to accept ingress; do not enable session storage or the
operator preview on an unauthenticated public deployment.

The standalone [container image](Dockerfile) builds only the Rust workspace
using `rust/` as its build context. Run the ACR build from that directory
(`cd rust && az acr build -f Dockerfile ... .`).
It exposes port 3102 and serves the read-only scenario and showcase pages
without a database. Keep it in a different resource group, registry, Container
Apps environment, and app from the TypeScript deployment. The existing
`Dockerfile` and main-branch deployment workflow remain unchanged.

The separate Azure preview uses resource group `rg-northstar-rust-preview`,
registry `acrnsrust1217c203`, environment `cae-northstar-rust-preview`, and
app `ca-northstar-rust-preview` in Italy North. It was built from commit
`1304e25` by running this inside `rust/`:

```sh
az acr build -r acrnsrust1217c203 -t northstar-rust-preview:1304e25 \
  -f Dockerfile --platform linux/amd64 .
```

The private registry has admin login disabled; the app's
dedicated user-assigned identity has only AcrPull on this registry. Public
HTTPS ingress targets port 3102, permits no insecure HTTP, and scales from
zero to at most one replica. No database, credentials, operator sessions,
recording, or mutation endpoints are configured in this environment.
`GET /api/health/live` is the dependency-free liveness check; the production
TypeScript app and its Azure resources are not part of this deployment.

| Area | Implemented | Not yet migrated |
|---|---|---|
| Domain | Seeded random/statistical helpers, geographic calculations, showcase arithmetic, compatible audit hash chaining, authored and expanded scenario catalogue, scripted session progression, manual fallback, fact and location confirmation, simulated response decisions, record editing and review | Live call state and evidence workflows |
| HTTP | `GET /api/health/live`, authenticated deep database health when enabled, scenario list/detail, authenticated scripted session list/create/read, advance, manual mode and fallback, evidence and record review, simulated decisions, audit verification, session export and deletion, opt-in synthetic recording upload and playback, and PostgreSQL scripted-session activity | Live sessions, executive/evaluation reporting, Fabric, voice and other application APIs |
| UI | English read-only **Your numbers** showcase, synthetic scenario browser and transcript viewer; opt-in operator sign-in, scripted call start/resume, next turn, notes/fallback, fact and location confirmation, response decisions, record editing/approval and audit review as Rust-rendered HTML | Original styling and localisation; live workbench, recording controls and other operator screens; other showcase chapters, administrative and executive interfaces |
| Integrations and delivery | Local Cargo build and tests; bounded PostgreSQL connection pool over a private Unix socket; scripted snapshots, revisions, recordings, audit events and activity aggregation | Cloud database TLS, Fabric analytics views and DocumentDB; Azure providers, assurance, container and Azure deployment |

The preview uses Axum and HTML-escaping Askama templates. The read-only chapter
is rendered once at startup and serves no browser script or Wasm. Its content
security policy permits only the same-origin stylesheet. Keep server-rendered
HTML and CSS for read-only pages; consider Rust/WebAssembly for interactive
computation only where realistic browser benchmarks justify the cost.

The Rust catalogue embeds the authored scenarios and expansion recipes, then
expands those recipes natively at startup. No Node runtime is needed to serve
them. While both applications coexist, regenerate the data after a TypeScript
catalogue change and compare every response with the legacy catalogue:

```sh
npm exec -- tsx rust/tools/scenarios.ts export > rust/scenario-catalogue.json
# With the Rust preview running on port 3102:
npm exec -- tsx rust/tools/scenarios.ts verify 3102
```

For scripted session parity, run the replay example against the legacy state
machine. It compares all snapshots, excluding generated identifiers and
timestamps.

```sh
cargo run --locked --release --manifest-path rust/Cargo.toml --example replay \
  | npm exec -- tsx rust/tools/scenarios.ts verify-replay
cargo build --locked --release --manifest-path rust/Cargo.toml --example replay
npm exec -- tsx rust/tools/decisions.ts rust/target/release/examples/replay
```

### Optional scripted session API

Use a disposable local PostgreSQL database, never an application database.
Set `RUST_SESSION_DB_SOCKET` to an absolute Unix socket directory with mode `0700`,
and set `RUST_SESSION_DB_USER`, `RUST_SESSION_DB_NAME`, and optionally
`RUST_SESSION_DB_PORT` (default `5432`). The preview initializes the session
schema on the first successful database connection and requires
`AUTH_REQUIRE=true` when these routes are enabled. `GET /api/health/live`
remains public and independent of PostgreSQL. Authenticated `GET /api/health`
returns HTTP 503 with `status: "degraded"` while the database is unreachable.

Configure one bearer-token verifier:

- Local development: `AUTH_DEV_TOKENS=true` and a randomly generated
  `AUTH_DEV_HMAC_SECRET` of at least 32 characters. Supply an HS256 token
  with `sub`, `exp`, `dev: true`, and a `roles` array. The Rust preview
  does not issue tokens.
- Entra/OIDC: configure `AUTH_OIDC_ISSUER`, `AUTH_OIDC_AUDIENCE`, and
  `AUTH_OIDC_JWKS_URI`. Tokens must be RS256; issuer and signing key URLs
  must use HTTPS. The roles claim defaults to `roles` and can be set with
  `AUTH_OIDC_ROLES_CLAIM`. Hosted sign-in and deployment are not implemented.

Sessions require an `operator`, `dispatcher`, or `supervisor` role. Actions
that take a role require the token to grant that exact role. Live capture is
not accepted. Exports include the saved revisions and any existing recording
metadata, not audio bytes. All session routes, including deletion, exclude
non-scripted rows. New recordings require `ENABLE_SYNTHETIC_RECORDING=true`
and an explicit `syntheticOnly: true` on creation. Only approved synthetic
demo audio belongs in this preview. Upload chunks as `application/octet-stream`
(up to 1 MiB per chunk and 20 MiB per recording). Repeating an identical chunk
or the completion request is safe. The storage crate uses the existing PostgreSQL table and
audit hash formats. To exercise the database-backed tests, set `NORTHSTAR_TEST_PG`
to a disposable database connection string:

```sh
cargo test --locked --manifest-path rust/Cargo.toml -p northstar-store --test postgres \
  snapshots_revisions_and_audit_chain_commit_together -- --ignored
cargo test --locked --manifest-path rust/Cargo.toml -p northstar-web \
  authenticated_http_updates_persist_and_refusals_do_not -- --ignored
cargo test --locked --manifest-path rust/Cargo.toml -p northstar-web \
  operator_forms_use_an_opaque_session_and_require_same_origin -- --ignored
```

For the local operator UI, enable `RUST_OPERATOR_PREVIEW=true` with development
authentication, and visit `/operator` on the printed `http://127.0.0.1` address.
Sign in with a local development token, then start or resume a scripted call.
The browser sends native HTML forms; no JavaScript or WebAssembly is required.
Browser sign-in stays local to the process and does not authenticate JSON API
requests. This is not a hosted OIDC sign-in flow.

Authenticated `GET /api/analytics` aggregates only scripted PostgreSQL sessions,
including the latest 30 UTC dates. It deliberately omits live session data and
does not serve a configured Fabric report.

Before any cutover, run parity checks against the existing API and all supported
UI locales; replay the synthetic scenarios, refusal cases, human approvals
and audit verification; verify database compatibility and cloud-dependency
failure behavior; and measure accessibility, browser responsiveness, payload
size, startup and request latency. The existing app remains authoritative
until those gates are met.
