CREATE TABLE scan_rate_limits (
 scope text PRIMARY KEY,
 attempts integer NOT NULL CHECK (attempts > 0),
 expires_at timestamptz NOT NULL
);
CREATE INDEX scan_rate_limits_expiry_idx ON scan_rate_limits(expires_at);
