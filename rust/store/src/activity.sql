WITH calls AS (
    SELECT snapshot->>'createdAt' AS created_at,
           snapshot->>'status' AS status,
           (snapshot->>'manualMode')::boolean AS manual_mode,
           (snapshot->>'dispatchApproved')::boolean AS dispatch_approved,
           (SELECT count(*) FROM jsonb_array_elements(COALESCE(snapshot->'gaps', '[]')) g
            WHERE g->>'status' = 'open') AS open_gaps,
           COALESCE(snapshot->'latency', '[]') AS latency
    FROM sessions
    WHERE snapshot->>'workflowMode' = 'scenario'
), samples AS (
    SELECT sample->>'stage' AS stage,
           (sample->>'durationMs')::double precision AS duration_ms,
           (sample->>'exceeded')::boolean AS exceeded
    FROM calls, LATERAL jsonb_array_elements(latency) sample
)
SELECT jsonb_build_object(
    'generatedAt', to_char(current_timestamp AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'dataMode', 'synthetic', 'source', 'postgresql',
    'totalSessions', count(*),
    'liveSessions', 0,
    'completedSessions', count(*) FILTER (WHERE status = 'completed'),
    'manualSessions', count(*) FILTER (WHERE manual_mode),
    'dispatchApprovedSessions', count(*) FILTER (WHERE dispatch_approved),
    'openGaps', COALESCE(sum(open_gaps), 0),
    'latencySamples', (SELECT count(*) FROM samples),
    'latencyExceededSamples', (SELECT count(*) FROM samples WHERE exceeded),
    'averageProcessingMs', (SELECT avg(duration_ms) FROM samples WHERE stage = 'transcript-processing'),
    'daily', (SELECT COALESCE(jsonb_agg(d ORDER BY d.date), '[]'::jsonb) FROM (
        SELECT substring(created_at, 1, 10) AS date, count(*) AS sessions,
               count(*) FILTER (WHERE status = 'completed') AS completed,
               count(*) FILTER (WHERE manual_mode) AS manual
        FROM calls
        WHERE created_at::timestamptz >=
              (date_trunc('day', current_timestamp AT TIME ZONE 'UTC') - interval '29 days') AT TIME ZONE 'UTC'
        GROUP BY substring(created_at, 1, 10)
    ) d)
) AS activity FROM calls
