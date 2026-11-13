# Azure Local alternative: synthetic POC

## Plan and status

1. Research AKS on Azure Local, Foundry Local, and DocumentDB and map the existing dependencies.
2. Provide separate VM and AKS application deployment assets without changing the existing cloud infrastructure.
3. Implement an opt-in MongoDB-wire-compatible DocumentDB store and an opt-in, review-only Foundry Local inference path; keep deterministic scenario processing and decision gates unchanged.
4. Verify the app, transactional store, configuration and rendered manifests. Validate actual infrastructure and database compatibility on the target environment.

**Status: implementation prepared, target-platform validation outstanding.**
The VM and AKS assets support an existing PostgreSQL server or a separately
provisioned, MongoDB-compatible DocumentDB server. The new DocumentDB store is
integration-tested against a local MongoDB replica set, **not** against
self-hosted DocumentDB; do not assume target compatibility until it passes the
tests below. The original Azure Container Apps deployment remains unchanged.

This is a synthetic-only POC that remains unauthenticated by default; opt-in
bearer-token authentication and role-binding (`AUTH_REQUIRE`, see
[README.md](../../README.md#resilience-scale-and-security-hardening)) are
available but not enabled by either deployment asset here. Neither these
assets nor Foundry Local make it suitable for real 112 calls, ERICA
integration, clinical guidance, or operational dispatch. The service must not
be reachable by untrusted users. Local Foundry output is unvalidated and may
contain unsafe or incorrect statements regardless of prompt instructions.

## Architecture and prerequisites

The application can run either as a systemd service on a Linux VM or as a
container on an existing AKS Arc cluster on Azure Local. Both connect to an
operator-provided PostgreSQL or DocumentDB server and, optionally, to a
separately deployed Foundry Local model endpoint over HTTPS. This does not
provision Azure Local, Kubernetes, the database, Foundry Local, a model, a
registry, certificates, backups or authentication.

- Use an isolated, access-controlled synthetic test environment with network
  paths restricted to the application, selected database and local model.
- Provision a database with trusted TLS, backups and tested recovery. Configure
  **exactly one** of `DATABASE_URL` (PostgreSQL URI) or `DOCUMENTDB_URI`
  (MongoDB URI). `DOCUMENTDB_DATABASE` is optional and defaults to `northstar`;
  use only letters, numbers, underscores and hyphens. A PostgreSQL user needs
  permissions to create tables, indexes and the `analytics` schema. A
  DocumentDB user needs permissions to create collections and indexes and to
  run multi-collection transactions. Do not put a MongoDB URI in
  `DATABASE_URL`; credentials must not be committed. Existing cloud data is
  not migrated.
- For Foundry Local, provision the Azure Local/AKS Arc platform, gateway,
  certificate management, identity and a model separately. Use its HTTPS
  data-plane base URL, a trusted CA and an API key. Choose the model ID
  returned by the authenticated model `/v1/models` endpoint, not the catalog
  asset ID. The integration currently supports the `api-key` authentication
  method only; Entra, Active Directory and service-account tokens are not
  implemented in the app. Rotate keys through the platform's secret workflow
  and restart the app after updating them.
- Live microphone transcription, translation and speech synthesis still use
  Azure AI Speech; Maps and Fabric may also use cloud services when configured.
  Leave those integrations unconfigured for a local-only synthetic scenario
  replay. The Foundry review does not replace those features, and no
  disconnected-operation claim is made for them.
- The app runs with `REQUIRE_EXTERNAL_DATABASE=true` in both alternatives, so
  missing database configuration fails startup rather than silently switching
  to local PGlite. The DocumentDB store performs a two-collection transaction
  probe at startup and fails if unsupported. This smoke check does not prove
  isolation, durability, failover or performance.

## VM deployment

On a Linux VM with systemd and Node.js 22 installed at `/usr/bin/node`, create
the unprivileged `northstar` account. Build the application from the same
source and package `dist`, `package.json` and `package-lock.json`; transfer
only those artifacts to `/opt/northstar`. In that directory install production
dependencies with `npm ci --omit=dev` using an approved registry or pre-staged
packages. Do not copy `.azure`, local databases or secrets.

Create `/etc/northstar/northstar.env` as a root-owned, mode-0600 systemd
environment file containing either `DATABASE_URL` or `DOCUMENTDB_URI`. Install
[`vm/northstar.service`](vm/northstar.service) in `/etc/systemd/system/`,
then run:

```sh
sudo systemctl daemon-reload
sudo systemctl enable --now northstar
sudo systemctl status northstar
curl --fail http://127.0.0.1:3001/api/health
```

The service binds loopback only. Access it using an approved authenticated
management tunnel. Do not expose it directly on a shared network.

## AKS Arc deployment

Build the existing root `Dockerfile` and publish an immutable image to a
registry accessible from the cluster. Ensure the cluster can pull it. Apply
[`aks/namespace.yaml`](aks/namespace.yaml), then create the required
`northstar-database` Secret in namespace `northstar-local` from a protected
operator-managed env file with either `DATABASE_URL` or `DOCUMENTDB_URI` and,
optionally, `DOCUMENTDB_DATABASE`, for example:

```sh
kubectl apply -f deploy/azure-local/aks/namespace.yaml
kubectl -n northstar-local create secret generic northstar-database \
  --from-env-file=/secure/operator-managed-database.env
```

Replace the placeholder image in
[`aks/kustomization.yaml`](aks/kustomization.yaml) with the actual registry
image and immutable tag in your deployment copy. Render and apply:

```sh
kubectl kustomize deploy/azure-local/aks
kubectl apply -k deploy/azure-local/aks
kubectl -n northstar-local rollout status deployment/northstar
kubectl -n northstar-local port-forward service/northstar 3001:80
```

In another terminal check `curl --fail http://127.0.0.1:3001/api/health`.
The service is ClusterIP only, not a secure boundary from other cluster
workloads. Restrict cluster and port-forward access; add a reviewed identity,
TLS and network policy layer before sharing it with anyone.

The manifests now include a `HorizontalPodAutoscaler`
([`aks/hpa.yaml`](aks/hpa.yaml), CPU/memory-based, 2-8 replicas; requires the
cluster's metrics-server, available by default on AKS enabled by Azure Arc)
and a `PodDisruptionBudget` ([`aks/pdb.yaml`](aks/pdb.yaml), keeps at least
one replica available during planned node maintenance). This is tested only
via `kubectl kustomize` rendering, not against a real multi-node Azure Local
cluster: it protects against planned disruption and CPU/memory-driven load,
not an unplanned node failure or a full regional outage. For scaling on the
application's own live-turn queue depth instead of CPU, install
[KEDA](https://keda.sh) on the cluster and add a `ScaledObject`; this is not
implemented here.

### Connection pool tuning

Set `DATABASE_POOL_MAX`/`DATABASE_POOL_MIN`/`DATABASE_POOL_IDLE_TIMEOUT_MS`
(PostgreSQL) or `DOCUMENTDB_POOL_MAX`/`DOCUMENTDB_POOL_MIN` (DocumentDB) in
the same secret/env file to size the connection pool for your expected
concurrency, especially when running multiple replicas behind the HPA above.
Defaults match the drivers' own conservative defaults and were not load-
tested against a representative six-centre workload.

### Centre-local offline mode (optional)

Set `OFFLINE_OUTBOX_DIR` to a writable, persistent local path (for example a
PersistentVolumeClaim mount on AKS Arc, or a local directory on the VM) to
buffer new-session creation and session deletion to a local durable file
when the configured database becomes unreachable, replaying it automatically
once connectivity returns (`OFFLINE_OUTBOX_RECONCILE_INTERVAL_MS`, default
30s). This covers only those two fully serializable operations: an in-
progress call's fact confirmations, dispatch decisions, and record edits
still fail fast with a clear error directing operators to the existing
manual-fallback workflow, because those are arbitrary mutations that cannot
be safely replayed later. See
[`src/server/data/offline-outbox.ts`](../../src/server/data/offline-outbox.ts).

### Backup, restore, and failover drill

[`scripts/backup-postgres.sh`](../../scripts/backup-postgres.sh) /
[`restore-postgres.sh`](../../scripts/restore-postgres.sh) and
[`backup-documentdb.sh`](../../scripts/backup-documentdb.sh) /
[`restore-documentdb.sh`](../../scripts/restore-documentdb.sh) wrap
`pg_dump`/`pg_restore` and `mongodump`/`mongorestore` with the RTO/RPO
assumptions documented in each script's header.
[`scripts/failover-drill.sh`](../../scripts/failover-drill.sh) chains the
PostgreSQL backup and restore scripts into one scripted drill and reports an
empirical recovery time. None of these scripts were executed against a real
database in this implementation pass (no local `pg_dump`/`mongodump`
binaries or second database instance were available); an automated
application-level export/recreate round-trip is verified instead in
[`src/server/data/backup-restore.test.ts`](../../src/server/data/backup-restore.test.ts),
which also documents what that mechanism does **not** restore (binary
recording audio, intermediate revision history).

## Optional Local Foundry review

Add these values to the VM's protected environment file or an optional
`northstar-foundry` Kubernetes Secret (created from a protected env file):

```text
LOCAL_FOUNDRY_ENABLED=true
LOCAL_FOUNDRY_BASE_URL=https://<local-gateway>/<deployment-name>
LOCAL_FOUNDRY_MODEL=<id-from-v1-models>
LOCAL_FOUNDRY_API_KEY=<secret>
```

The URL is the model data-plane base, without `/v1/chat/completions`. It must
be HTTPS and trusted by Node. For a private CA, mount its certificate and set
`NODE_EXTRA_CA_CERTS` before starting Node. Do not disable TLS validation.
Create the secret before restarting the VM service or rolling out the pod.

After creating and advancing a synthetic session through the existing
application, an authorized local evaluator can call:

```sh
curl --fail -X POST http://127.0.0.1:3001/api/sessions/<session-id>/local-foundry-review
```

The endpoint sends up to the latest 20 original transcript lines (at most
12,000 characters) to the configured endpoint. It returns a bounded,
**unvalidated, review-only** response and does not change or persist session
state. It is not integrated into the operator UI, shadow evaluation, audit
record, transcript processing, caller guidance or dispatch flow. It is disabled
unless explicitly configured and returns an error on provider failure.
An app setting cannot guarantee the endpoint is local: operators must verify
DNS, routing, certificates, endpoint ownership and egress controls.

## DocumentDB setup and verification

Microsoft's managed **Azure DocumentDB** is not the same deployment as the
open-source, self-hosted **DocumentDB** engine. The latter offers a
MongoDB-compatible interface and a Kubernetes operator; it is not the existing
SQL session store merely because its engine uses PostgreSQL. Install the
[DocumentDB Kubernetes operator](https://github.com/documentdb/documentdb-kubernetes-operator)
and a suitable cluster separately according to its supported platform and
version guidance. The operator's generic cloud AKS guide may use an external
load balancer and cloud-specific storage; do not assume those defaults apply to
AKS Arc on Azure Local. Select a private service, supported storage class,
trusted TLS and credentials for the actual environment. VM installations need
a separately managed MongoDB-compatible DocumentDB endpoint.

The DocumentDB store uses multi-collection transactions for snapshots,
append-only audit events, revisions, recordings and deletes. It serializes
mutations by updating the session document inside each transaction. It rejects
rewritten audit/shadow-review history and preserves recording chunks as
separate documents. It computes activity analytics from saved sessions; the
PostgreSQL `analytics` SQL views and their Fabric ingestion contract are
**not** available for DocumentDB.

Before deploying, run the integration suite against a dedicated, disposable
database on the exact DocumentDB version and topology:

```sh
DOCUMENTDB_TEST_URI='<protected test connection URI>' npm test -- src/server/data/documentdb-store.test.ts
```

Provide the URI through the approved secret workflow rather than shell history
in real use. The test creates and drops a randomly named database, so use a
test-only account and instance. It covers concurrent mutations from two
clients, failed writes, audit revisions, API use, and 20 MiB recording
round-trip. Repeat with process termination, network faults, backup/restore and
concurrency/load on the target. A passing run on MongoDB is not proof of
DocumentDB compatibility. Upstream DocumentDB has reported
[transaction behavior under concurrent stress](https://github.com/documentdb/documentdb/issues/717)
and [snapshot-read limitations in documentdb-local](https://github.com/documentdb/documentdb/issues/736);
check the selected release and do not claim operational readiness.

## Research references

- [Foundry Local on Azure Local deployment overview](https://learn.microsoft.com/en-us/azure/azure-sovereign-clouds/private/foundry-local/deploy-overview)
- [Foundry Local requirements](https://learn.microsoft.com/en-us/azure/azure-sovereign-clouds/private/foundry-local/concept-requirements)
- [Deploy a model and run inference](https://learn.microsoft.com/en-us/azure/azure-sovereign-clouds/private/foundry-local/deploy-run-first-model)
- [Foundry Local data-plane endpoint reference](https://learn.microsoft.com/en-us/azure/azure-sovereign-clouds/private/foundry-local/reference-inference-api-endpoints-payload)
- [Azure DocumentDB FAQ, including self-hosted DocumentDB](https://learn.microsoft.com/en-us/azure/documentdb/faq)
- [DocumentDB open-source architecture](https://learn.microsoft.com/en-us/azure/documentdb/oss)
- [DocumentDB Kubernetes operator](https://github.com/documentdb/documentdb-kubernetes-operator)

## Validation and outstanding work

The full suite passed with the local database integration enabled: 428 tests
across 41 files (418 passed / 10 skipped by default without
`DOCUMENTDB_INTEGRATION_TESTS=memory`). TypeScript checks, the production
build, `git diff --check` and Kubernetes manifest rendering (including the
new `hpa.yaml`/`pdb.yaml`) passed. Tests exercise the opt-in model
request with a mocked HTTPS provider, failure handling and no session mutation.
The DocumentDB integration suite passes against an isolated local MongoDB
replica set, not actual DocumentDB. The built server also passed a smoke test
against that replica set: startup, health, session creation and analytics.
The default test run skips the
database-integration suite; run it locally with
`DOCUMENTDB_INTEGRATION_TESTS=memory npm test`.
`kubectl kustomize` checks manifest rendering, not admission, scheduling,
networking or actual Azure Local compatibility. A VM, AKS Arc cluster, Foundry
Local model, self-hosted DocumentDB, external PostgreSQL, image registry and
operational identity infrastructure were not available for end-to-end testing
here. Validate those on the intended platform before using even a synthetic
demonstration.

The resilience/scale additions documented above (auth, resilience layer,
audit hash chain, incident reporting, API hardening, connection pooling,
offline outbox, bounded live-turn queue) are each covered by dedicated
automated tests — see
[docs/resilience-scale-roadmap.md §5](../../docs/resilience-scale-roadmap.md#5-implementation-record-this-increment)
for the full file/test map. The shell-based backup/restore and failover-drill
scripts were not executed in this environment (no local `pg_dump`/`mongodump`
binaries or second database instance available); only the application-level
export/recreate round trip was verified by an automated test.

`npm audit fix` was applied during this pass and resolved the five previously
reported dependency advisories (`npm audit` now reports zero). Re-run
`npm audit` periodically, since this is a point-in-time result, not a
continuous vulnerability-management process.
