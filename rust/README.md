# Northstar 112 Rust preview

This is an isolated migration preview, not a replacement for the existing
TypeScript application. It has no database, credentials, Azure connections,
operator sessions, or dispatch endpoints. Do not deploy it as Northstar 112.

From the repository root, with a current stable Rust toolchain:

```sh
cargo test --locked --manifest-path rust/Cargo.toml --workspace
cargo run --locked --manifest-path rust/Cargo.toml -p northstar-web
```

Open [the preview](http://127.0.0.1:3102). The preview binds only to loopback;
set `PORT` to choose another local port.

| Area | Implemented | Not yet migrated |
|---|---|---|
| Domain | Seeded random/statistical helpers, geographic calculations, showcase arithmetic, compatible audit hash chaining, authored and expanded scenario catalogue, scripted session progression, manual fallback, fact and location confirmation, simulated response decisions, record editing and review | Live call state and evidence workflows |
| HTTP | `GET /api/health/live`, `GET /api/scenarios` and `GET /api/scenarios/:id` with the existing JSON bodies | Deep health, auth, sessions, reporting, voice and all other application APIs |
| UI | English read-only **Your numbers** showcase, synthetic scenario browser and transcript viewer as Rust-rendered HTML | Original styling and localisation; other showcase chapters; interactive operator, administrative and executive interfaces |
| Integrations and delivery | Local Cargo build and tests; PostgreSQL snapshots, revisions and audit events for scripted sessions | HTTP store integration, connection management and TLS, recordings, analytics and DocumentDB; resilience, Azure providers, assurance, container and Azure deployment |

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
timestamps. The Rust session state machine is not exposed over HTTP.

```sh
cargo run --locked --release --manifest-path rust/Cargo.toml --example replay \
  | npm exec -- tsx rust/tools/scenarios.ts verify-replay
cargo build --locked --release --manifest-path rust/Cargo.toml --example replay
npm exec -- tsx rust/tools/decisions.ts rust/target/release/examples/replay
```

The Rust storage crate uses the existing PostgreSQL table and audit hash formats.
It intentionally accepts only scripted sessions and is not connected to the web
preview. For real database tests, point `NORTHSTAR_TEST_PG` at a disposable
PostgreSQL database, never an application database:

```sh
cargo test --locked --manifest-path rust/Cargo.toml -p northstar-store --test postgres \
  snapshots_revisions_and_audit_chain_commit_together -- --ignored
```

Before any cutover, run parity checks against the existing API and all supported
UI locales; replay the synthetic scenarios, refusal cases, human approvals
and audit verification; verify database compatibility and cloud-dependency
failure behavior; and measure accessibility, browser responsiveness, payload
size, startup and request latency. The existing app remains authoritative
until those gates are met.
