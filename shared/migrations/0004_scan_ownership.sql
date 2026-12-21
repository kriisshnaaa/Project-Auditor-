BEGIN;
CREATE TYPE scan_kind AS ENUM ('repo', 'site');
ALTER TABLE scans ADD COLUMN kind scan_kind NOT NULL DEFAULT 'repo';
ALTER TABLE scans ADD COLUMN account_id text;
ALTER TABLE scans ADD CONSTRAINT scans_site_owner_required CHECK (kind = 'repo' OR account_id IS NOT NULL);
ALTER TABLE scans ADD CONSTRAINT scans_account_id_valid CHECK (
  account_id IS NULL OR (length(account_id) BETWEEN 1 AND 128 AND account_id !~ '[[:space:]]')
);
CREATE INDEX scans_account_created_idx ON scans(account_id, created_at DESC);
COMMIT;
