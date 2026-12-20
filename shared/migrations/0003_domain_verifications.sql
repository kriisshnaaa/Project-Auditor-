BEGIN;
CREATE TABLE domain_verifications (
  account_id text NOT NULL,
  domain text NOT NULL,
  token_hash text NOT NULL CHECK (token_hash ~ '^[a-f0-9]{64}$'),
  expires_at timestamptz NOT NULL,
  PRIMARY KEY (account_id, domain)
);
COMMIT;
