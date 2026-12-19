BEGIN;
CREATE TYPE scan_status AS ENUM ('queued', 'running', 'done', 'failed');
CREATE TYPE severity AS ENUM ('critical', 'high', 'medium', 'low', 'info');
CREATE TABLE scans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  repo_url text NOT NULL,
  status scan_status NOT NULL DEFAULT 'queued',
  error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE findings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scan_id uuid NOT NULL REFERENCES scans(id) ON DELETE CASCADE,
  scanner text NOT NULL,
  rule_id text NOT NULL,
  severity severity NOT NULL,
  title text NOT NULL,
  file text,
  line integer,
  evidence text,
  explanation text,
  fix text,
  confidence double precision NOT NULL,
  CONSTRAINT findings_confidence_range CHECK (confidence BETWEEN 0 AND 1),
  CONSTRAINT findings_line_positive CHECK (line IS NULL OR line > 0)
);
CREATE INDEX findings_scan_id_idx ON findings(scan_id);
COMMIT;
