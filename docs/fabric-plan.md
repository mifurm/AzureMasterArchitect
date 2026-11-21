# Microsoft Fabric integration plan and deployment

## Status and scope

Approved approach: scheduled Lakehouse ingestion and Power BI. No Fabric
workspace or report was available during implementation. The application has
**not** provisioned Fabric capacity, published a report, or sent data to Fabric.
The deployment assets below still need tenant-side configuration and validation.
The Executive workspace displays measured PostgreSQL activity until an authorized
Power BI report is configured. This is explicitly labelled, not a Fabric emulator.

## Architecture

```text
Synthetic call workflows -> PostgreSQL sessions / audit / latency
                                   |
                       read-only analytics views
                                   |
              Fabric Data Factory / Dataflow Gen2 (scheduled)
                                   |
                    OneLake Lakehouse snapshot tables
                                   |
                    Power BI semantic model and report
                                   |
                   authenticated Executive report frame
```

PostgreSQL stays the transactional system of record. Ingestion, reports and
Fabric outages must not gate call handling, human approvals or evidence writes.
Azure Maps remains the operational map, not an embedded Power BI map.
Consider Eventstream/Eventhouse only when a real telemetry source and a
seconds-level latency requirement exist; this POC has neither a live fleet feed
nor a validated operational event stream.

## Data contract

The application installs these views transactionally at startup:

| PostgreSQL view | Lakehouse table | Grain and content |
|---|---|---|
| `analytics.call_summary` | `CallSummary` | One current row per session: opaque ID, scenario ID, timestamps, workflow/status, approval flags, manual-mode flag, transcript/audit counts and open-gap count |
| `analytics.latency_samples` | `LatencySamples` | One sample per session/sample ID: stage, timestamp, duration, budget and exceeded flag |
| `analytics.scenario_reference` | `ScenarioReference` | Scenario ID, catalog language and kind |
| `analytics.centre_reference` | `CentreReference` | Six official mainland centre cities, approximate city coordinates |
| `analytics.fleet_reference` | `FleetReference` | Synthetic vehicle ID, service, city, coordinates and illustrative status |

No transcript text, clinical facts, caller details, recordings, contact addresses,
audit detail/evidence or incident coordinates are exported by these views. Opaque
session IDs are still linkable identifiers: restrict access and approve retention.
Do not treat the data as anonymous merely because free text is excluded.

Centre and fleet tables are **independent reference datasets**, not actual call
attribution or operational ownership. Do not join calls to their nearest centre
or infer which centre handled a call. `scenario_language` is a scenario-catalog
attribute, not measured caller language; live recognition may use another language.
Manual-mode counts describe current state, not the number of historic fallback
events. No response-time, call-answering SLA, clinical accuracy, financial savings
or handling-duration metric is inferred from session timestamps.

## Deploy in Fabric

1. Have the tenant administrator approve region/residency, capacity, viewer
   licensing, restricted workspace membership, network access and retention.
   No paid capacity is created by the application's Bicep.
2. Deploy the application once so the views exist. As database owner, apply
   [reader-role.sql](../fabric/reader-role.sql) **once**, then grant that role to
   a dedicated connection identity using your approved credential workflow.
   Do not use the application administrator connection for ingestion.
   Provision the login/Entra database principal separately; no credentials belong
   in this repository. Grant only the five views, not raw tables.
3. Create a capacity-backed Fabric workspace and Lakehouse. Create a Fabric
   PostgreSQL connection using TLS and the restricted identity. Use the approved
   gateway/network route where required; do not broaden database access to all
   internet clients.
4. Create a Dataflow Gen2 in Fabric Data Factory. [dataflow.pq](../fabric/dataflow.pq)
   contains a Power Query section document: **it is not a `.pqt` import file**.
   Add `pServer` and `pDatabase` parameters, then paste each shared query's expression
   into its own Advanced Editor query. Keep credentials in the Fabric connection.
   Bind each output to its matching Lakehouse table above.
5. Use **Replace**, not append, for each destination. This POC deliberately copies
   complete current snapshots: retries do not duplicate calls or latency samples,
   updates replace prior state, and deleted sessions disappear after refresh.
   Enable fixed destination schemas and verify empty-source refreshes replace
   previous rows too. Do not enable incremental append without a deletion/change
   contract. Use an all-success Dataflow completion before refreshing the model.
6. Put the Dataflow Gen2 activity in a Data Factory pipeline. Start with a
   **15-minute** schedule, one concurrent run, retry limits and failure alerts.
   Confirm the actual refresh duration and capacity usage before reducing the
   interval. These are scheduled snapshots, not real-time data. Independently
   extracted views are not a cross-table transactional snapshot.
7. Test a first run and a repeated run. Compare source/destination row counts,
   unique session/sample keys, null latency behavior and a deleted synthetic call.
   Verify that ingesting zero rows clears the prior snapshot. Only after these
   checks should the schedule be enabled.

## Power BI model and visual design

Create a semantic model from the Lakehouse tables. Import mode is the conservative
starting point: refresh it only after successful ingestion. Direct Lake can be
evaluated separately against tenant capacity and governance constraints.

Relationships: `ScenarioReference[scenario_id]` -> `CallSummary[scenario_id]`
(one-to-many), `CallSummary[session_id]` -> `LatencySamples[session_id]`
(one-to-many), single-direction filters. CentreReference/FleetReference remain
disconnected; there is no valid call-to-centre relationship today.

Use [measures.dax](../fabric/measures.dax) as individual measures. Convert
`created_at`/`sampled_at` to UTC date/time and add a calendar date dimension for a
continuous trend axis. Keep missing latency blank, never zero. Put a prominent
**Synthetic POC data** label and ingestion timestamp on every page. For empty
CallSummary, show **No sessions / check latest Dataflow run** instead of interpreting
a blank ingestion timestamp as fresh data.

Suggested pages:

1. **Activity**: saved/completed/live/manual session cards; daily creation trend;
   workflow/status stacked columns; catalog-language slicer explicitly labelled.
2. **Assurance**: human dispatch approval counts; unresolved gaps; latency average
   and distribution by stage; budget-exceeded rate with sample denominator.
3. **Reference geography**: six centre city points; synthetic fleet split by EMS,
   Police and Fire and Rescue. Label this reference data, not live performance.

The executive view above the gathered activity is built from published figures, a
transparent model and replay-measured safety (see the README section "Executive and
evaluation evidence"). It is a scenario illustration with provenance badges, not
observed performance or a Fabric data source.

## Connect the report to the application

Publish the report to the approved workspace. Give viewers explicit report access
and apply RLS/OLS where needed. Secure embedding does not grant access and does
not replace application authentication. Never use **Publish to web**.

Set all three nonsecret IDs through the active azd environment and redeploy:

```bash
azd env set FABRIC_WORKSPACE_ID "<workspace UUID>"
azd env set FABRIC_REPORT_ID "<report UUID>"
azd env set FABRIC_TENANT_ID "<tenant UUID>"
azd deploy web --no-prompt
```

All three must be absent or valid UUIDs; partial configuration fails startup.
Bicep forwards the IDs into Container Apps. The app builds only the official
`https://app.powerbi.com/reportEmbed` URL. It never issues embed tokens or puts
Fabric credentials in the browser. The iframe requires an authorized Power BI
sign-in and appropriate viewer licensing/capacity. A separate **Open Power BI
report** link supports browsers where iframe sign-in is blocked.

Configured means **IDs configured**, not that connectivity, permission, report
freshness or a successful Fabric refresh has been verified. Report freshness must
come from ingestion metadata inside Power BI, not the local database snapshot.

## Acceptance and outstanding tenant validation

- Automated: live database counts/update/delete behavior, excluded raw content,
  empty latency, configuration validation, setup/error states, map filters,
  centre focus, distinct service symbols, fallback, types and build.
- Tenant-dependent and **not yet run**: connection authorization, Dataflow/M
  execution, Lakehouse destination replacement (including empty snapshots),
  scheduling, model/DAX validation in Power BI, viewer permissions/licensing,
  iframe sign-in and report freshness.
- Before operational use: authentication, RBAC, network isolation, retention and
  deletion propagation (including Lakehouse history/backup retention), residency,
  legal/security review and independent clinical/operational approval.

## Sources

- [Fabric PostgreSQL copy connector](https://learn.microsoft.com/en-us/fabric/data-factory/connector-azure-database-for-postgresql-copy-activity)
- [PostgreSQL Power Query connector](https://learn.microsoft.com/en-us/power-query/connectors/postgresql)
- [Fabric Real-Time Intelligence](https://learn.microsoft.com/en-us/fabric/real-time-intelligence/overview)
- [Secure Power BI embedding and licensing](https://learn.microsoft.com/en-us/power-bi/collaborate-share/service-embed-secure)
