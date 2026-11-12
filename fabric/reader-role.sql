-- Run once as the database owner. Provision authentication separately.
CREATE ROLE northstar_fabric_reader NOLOGIN;
GRANT USAGE ON SCHEMA analytics TO northstar_fabric_reader;
GRANT SELECT ON analytics.call_summary, analytics.latency_samples,
  analytics.scenario_reference, analytics.centre_reference,
  analytics.fleet_reference TO northstar_fabric_reader;
-- Grant this role to a dedicated Fabric connection identity using approved tooling.
-- Do not grant the connection identity SELECT on public.sessions or recording tables.
