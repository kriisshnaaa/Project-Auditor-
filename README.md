# AI App Security Auditor
A work-in-progress application to review public GitHub repositories and (later) ownership-verified sites for security issues. **Not a functional scanner yet.**
## Development
Requires Node 24 and pnpm 11.25.0.
```sh
pnpm install
pnpm dev
# http://localhost:3000
pnpm check
```
Follow MASTER_PLAN.md; docs/CLAUDE_PLAN.md preserves requirements, docs/TEST_LOG.md tracks verification, and docs/DECISIONS.md records choices.
## UI separation
The Next.js app renders pages with replaceable components/UI tokens. The shared package is for contracts, scanners and data services, and the worker handles scan execution. No visual component may import scanner code or direct database access; future API client adapters own transport and polling, so redesigns can be tested separately.

## Database and queue development
When a local Docker installation is available, create an ignored root `.env` from `.env.example`, choose a unique development password and run `docker compose up -d db`. The first boot initializes the scan schema. Export the matching `DATABASE_URL` into the terminal environment before `pnpm dev` (Next.js and the worker both inherit it). The database port is bound to loopback only (5433).
The initial SQL migration is applied by the container only on a fresh volume. Do not delete a data volume merely to retry a migration; later schema changes require explicit versioned migrations.
The default development tests run against PGlite with no external credentials. To verify the same persistence suite against native PostgreSQL, set `AUDITOR_TEST_DATABASE_URL` to a **disposable empty database** and run `pnpm --filter @auditor/shared test queries`. Never use a production database for tests.

The submission endpoint is available at `POST /api/scans` with a JSON body containing `repoUrl`. It atomically creates a queued scan and a pg-boss job. The worker currently tests lifecycle only; its scanner registry is empty until safe repository preparation and real scanners are implemented. Do not deploy or present this as a working security audit yet.
