import { emergencyResponseCentres, syntheticFleet, vehicleService } from "../../shared/fleet.js";
import { scenarios } from "./scenarios.js";

const literal = (value: string) => `'${value.replaceAll("'", "''")}'`;

export const analyticsViewStatements = [
  "CREATE SCHEMA IF NOT EXISTS analytics",
  `
  CREATE OR REPLACE VIEW analytics.scenario_reference AS
  SELECT * FROM (VALUES ${scenarios.map(scenario =>
    `(${literal(scenario.id)}, ${literal(scenario.language)}, ${literal(scenario.kind)})`).join(",")}
  ) AS s(scenario_id, scenario_language, scenario_kind)`,
  `
  CREATE OR REPLACE VIEW analytics.call_summary AS
  SELECT s.id AS session_id, s.snapshot->>'scenarioId' AS scenario_id,
    s.snapshot->>'createdAt' AS created_at, s.updated_at,
    s.snapshot->>'status' AS status,
    COALESCE(s.snapshot->>'workflowMode', 'scenario') AS workflow_mode,
    (s.snapshot->>'manualMode')::boolean AS manual_mode,
    (s.snapshot->>'dispatchApproved')::boolean AS dispatch_approved,
    (s.snapshot->>'dispatchRejected')::boolean AS dispatch_rejected,
    COALESCE((s.snapshot->>'callClosed')::boolean, false) AS call_closed,
    jsonb_array_length(s.snapshot->'transcript') AS transcript_lines,
    jsonb_array_length(s.snapshot->'audit') AS audit_events,
    (SELECT count(*)::int FROM jsonb_array_elements(COALESCE(s.snapshot->'gaps', '[]')) g
      WHERE g->>'status' = 'open') AS open_gaps,
    'synthetic'::text AS data_mode
  FROM public.sessions s`,
  `
  CREATE OR REPLACE VIEW analytics.latency_samples AS
  SELECT s.id AS session_id, l->>'id' AS sample_id,
    l->>'stage' AS stage, l->>'timestamp' AS sampled_at,
    (l->>'durationMs')::double precision AS duration_ms,
    (l->>'budgetMs')::double precision AS budget_ms,
    (l->>'exceeded')::boolean AS exceeded,
    'synthetic'::text AS data_mode
  FROM public.sessions s,
    LATERAL jsonb_array_elements(COALESCE(s.snapshot->'latency', '[]')) l`,
  `
  CREATE OR REPLACE VIEW analytics.centre_reference AS
  SELECT * FROM (VALUES ${emergencyResponseCentres.map(centre =>
    `(${literal(centre.id)}, ${literal(centre.city)}, ${centre.position[0]}, ${centre.position[1]})`).join(",")}
  ) AS c(centre_id, city, longitude, latitude)`,
  `
  CREATE OR REPLACE VIEW analytics.fleet_reference AS
  SELECT * FROM (VALUES ${syntheticFleet.map(vehicle =>
    `(${literal(vehicle.id)}, ${literal(vehicle.type)}, ${literal(vehicleService(vehicle))},
      ${literal(vehicle.city)}, ${vehicle.position[0]}, ${vehicle.position[1]}, ${literal(vehicle.status)})`).join(",")}
  ) AS f(vehicle_id, vehicle_type, responding_service, city, longitude, latitude, illustrative_status)`
];

export const analyticsViewsSql = analyticsViewStatements.join(";\n");

export const activityAnalyticsSql = `
  SELECT jsonb_build_object(
    'generatedAt', to_char(current_timestamp AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'dataMode', 'synthetic', 'source', 'postgresql',
    'totalSessions', count(*),
    'liveSessions', count(*) FILTER (WHERE workflow_mode = 'live'),
    'completedSessions', count(*) FILTER (WHERE status = 'completed'),
    'manualSessions', count(*) FILTER (WHERE manual_mode),
    'dispatchApprovedSessions', count(*) FILTER (WHERE dispatch_approved),
    'openGaps', COALESCE(sum(open_gaps), 0),
    'latencySamples', (SELECT count(*) FROM analytics.latency_samples),
    'latencyExceededSamples', (SELECT count(*) FROM analytics.latency_samples WHERE exceeded),
    'averageProcessingMs', (SELECT avg(duration_ms) FROM analytics.latency_samples WHERE stage = 'transcript-processing'),
    'daily', (SELECT COALESCE(jsonb_agg(d ORDER BY d.date), '[]'::jsonb) FROM (
      SELECT substring(created_at, 1, 10) AS date, count(*) AS sessions,
        count(*) FILTER (WHERE status = 'completed') AS completed,
        count(*) FILTER (WHERE manual_mode) AS manual
      FROM analytics.call_summary
      WHERE created_at::timestamptz >= date_trunc('day', current_timestamp AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' - interval '29 days'
      GROUP BY substring(created_at, 1, 10)
    ) d)
  ) AS activity FROM analytics.call_summary
`;
