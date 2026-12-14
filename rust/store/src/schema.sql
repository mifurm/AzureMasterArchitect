CREATE TABLE IF NOT EXISTS session_schema (
  version INTEGER PRIMARY KEY CHECK (version = 1)
);
INSERT INTO session_schema VALUES (1) ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  snapshot JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_updated_at ON sessions (updated_at DESC, id);

CREATE TABLE IF NOT EXISTS session_events (
  session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  sequence INTEGER NOT NULL,
  event JSONB NOT NULL,
  PRIMARY KEY (session_id, sequence)
);
CREATE UNIQUE INDEX IF NOT EXISTS session_event_ids
  ON session_events (session_id, (event->>'id'));

CREATE TABLE IF NOT EXISTS session_revisions (
  session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL,
  snapshot JSONB NOT NULL,
  PRIMARY KEY (session_id, revision)
);

CREATE TABLE IF NOT EXISTS session_audit_chain (
  session_id TEXT PRIMARY KEY REFERENCES sessions(id) ON DELETE CASCADE,
  head TEXT NOT NULL,
  event_count INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS session_recordings (
  session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  summary JSONB NOT NULL,
  PRIMARY KEY (session_id, id)
);

CREATE TABLE IF NOT EXISTS session_recording_chunks (
  session_id TEXT NOT NULL,
  recording_id TEXT NOT NULL,
  sequence INTEGER NOT NULL CHECK (sequence >= 0 AND sequence < 1000),
  data BYTEA NOT NULL CHECK (octet_length(data) > 0 AND octet_length(data) <= 1048576),
  PRIMARY KEY (session_id, recording_id, sequence),
  FOREIGN KEY (session_id, recording_id)
    REFERENCES session_recordings(session_id, id) ON DELETE CASCADE
);
