BEGIN;
CREATE TABLE llm_usage (
  scope text PRIMARY KEY,
  reserved_tokens integer NOT NULL CHECK (reserved_tokens >= 0)
);
CREATE TABLE llm_cache (
  cache_key text PRIMARY KEY,
  response jsonb NOT NULL
);
COMMIT;
