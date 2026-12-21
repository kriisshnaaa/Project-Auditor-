CREATE TABLE oauth_flows (
 state_hash text PRIMARY KEY CHECK (state_hash ~ '^[a-f0-9]{64}$'),
 verifier_hash text NOT NULL CHECK (verifier_hash ~ '^[a-f0-9]{64}$'),
 expires_at timestamptz NOT NULL
);
CREATE INDEX oauth_flows_expiry_idx ON oauth_flows(expires_at);
CREATE TABLE auth_sessions (
 token_hash text PRIMARY KEY CHECK (token_hash ~ '^[a-f0-9]{64}$'),
 account_id text NOT NULL CHECK (account_id ~ '^github:[1-9][0-9]*$'),
 name text NOT NULL CHECK (length(name) BETWEEN 1 AND 200),
 expires_at timestamptz NOT NULL
);
CREATE INDEX auth_sessions_expiry_idx ON auth_sessions(expires_at);
