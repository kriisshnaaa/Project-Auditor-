# Decision log
- 2026-12-19: Clean restart at user's request; preserve source plan intact.
- Keep TypeScript throughout as proposed. Next.js/React presentation layer separate from services, shared data contracts and worker. CSS variables and components are replaceable; API is independent.
- Prefer free API and static fallback; defer choosing provider until Phase 3 and check current terms. No credentials required for initial scaffold. Deployment provider not chosen.
- Move safety controls needed for live-site ownership and scanner isolation earlier than final hardening where necessary. No public launch until authorization, SSRF and isolation gates pass.
- Task 2 ruling: Docker is unavailable here; use both PGlite for reproducible automated tests and a temporary native PostgreSQL 16 server for real driver/migration verification. Defer Docker startup and psql inspection to Phase 1 checkpoint/deployment environment. No production service chosen yet.
- Initialize local development branch (no remote) to preserve checkpoints; project is already isolated in scratch.
- Task 4: enqueue a job with the scan UUID inside the same node-postgres transaction. Use the documented pg-boss connection adapter; isolate worker claim with an atomic status update. A scanner exception stores only the scanner ID, not raw diagnostic text, to avoid leaking secrets; the scan reports failure and preserves other findings. Crash recovery, hard timeouts and scanner isolation remain part of the upcoming safety gates.
