// Power Query document for Fabric Dataflow Gen2.
// Configure pServer and pDatabase and authenticate the connection in Fabric.
section Northstar112;

shared pServer = "" meta [IsParameterQuery = true, Type = "Text", IsParameterQueryRequired = true];
shared pDatabase = "northstar112" meta [IsParameterQuery = true, Type = "Text", IsParameterQueryRequired = true];

shared CallSummary = let
    Source = PostgreSQL.Database(pServer, pDatabase, [
        Query = "SELECT *, to_char(current_timestamp AT TIME ZONE 'UTC', 'YYYY-MM-DD""T""HH24:MI:SS.MS""Z""') AS ingested_at_utc FROM analytics.call_summary",
        CreateNavigationProperties = false
    ])
in Source;

shared LatencySamples = let
    Source = PostgreSQL.Database(pServer, pDatabase, [
        Query = "SELECT *, to_char(current_timestamp AT TIME ZONE 'UTC', 'YYYY-MM-DD""T""HH24:MI:SS.MS""Z""') AS ingested_at_utc FROM analytics.latency_samples",
        CreateNavigationProperties = false
    ])
in Source;

shared ScenarioReference = PostgreSQL.Database(pServer, pDatabase, [
    Query = "SELECT * FROM analytics.scenario_reference",
    CreateNavigationProperties = false
]);

shared CentreReference = PostgreSQL.Database(pServer, pDatabase, [
    Query = "SELECT * FROM analytics.centre_reference",
    CreateNavigationProperties = false
]);

shared FleetReference = PostgreSQL.Database(pServer, pDatabase, [
    Query = "SELECT * FROM analytics.fleet_reference",
    CreateNavigationProperties = false
]);
