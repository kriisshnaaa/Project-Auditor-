BEGIN;
CREATE TABLE scope_authorizations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 account_id text NOT NULL,
 domain text NOT NULL,
 proof_hash text NOT NULL CHECK (proof_hash ~ '^[a-f0-9]{64}$'),
 paths jsonb NOT NULL CHECK (jsonb_typeof(paths) = 'array' AND jsonb_array_length(paths) BETWEEN 1 AND 20),
 created_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL,
 revoked_at timestamptz,
 CHECK (expires_at <= created_at + interval '1 hour'),
 FOREIGN KEY (account_id, domain) REFERENCES domain_verifications(account_id, domain) ON DELETE CASCADE
);
CREATE INDEX scope_authorizations_owner_idx ON scope_authorizations(account_id, domain);
COMMIT;
