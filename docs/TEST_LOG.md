# Verification log
Record commands, outcome, real vs mock, and limitations. Never infer success from code alone.
## Task 1 — 2026-12-19
- `pnpm install`: PASS; generated lockfile (pnpm 11.25.0).
- Initial check discovered unsupported Vitest esbuild option; removed redundant config.
- `pnpm check`: PASS (lint, all 3 package typechecks, 3/3 Vitest smoke tests, Next.js production build).
- `pnpm dev`: PASS; worker logs shared contract version; HTTP GET / returned 200 and the scaffold status in the same shell. An earlier server-lock issue was resolved by stopping the first dev process.
- GitHub Actions file present; hosted workflow has not been run (no remote repository).
- Visual browser inspection not performed; page is intentionally a scaffold.
## Task 2 — 2026-12-19
- Baseline: 3/3 original tests pass.
- RED: 4 scan persistence tests failed because the persistence functions were unimplemented.
- GREEN: 4/4 passed using PGlite, a local PostgreSQL engine; tested two-finding round trip, IDs, status, scan isolation and database constraints.
- `pnpm check`: PASS (7 tests, lint, typecheck, build).
- Native PostgreSQL 16.16 (temporary test binary, loopback only, disposable DB): same 4/4 tests pass through actual node-postgres driver and the migration. Required disabling Unix socket creation in this executor. No credentials or external service used.
- Docker Compose configuration included but Docker and psql executables unavailable; Docker launch and manual psql inspection not run. SQL-based integration validates the prerequisites for submission API, but deployment-specific checks remain open.
## Task 3 — 2026-12-19
- RED: 3 positive URL parser tests and 7 submit handler tests failed against unimplemented stubs (13 rejection tests passed).
- GREEN: URL tests pass, submit handler tests pass, including body-size guard and sanitized storage failure.
- Real HTTP integration: Next.js POST /api/scans returned 201 for a normalized repo, separate IDs for duplicate submissions, 400 for extra-path URL; native PostgreSQL row was confirmed queued with exact normalized URL. Catalog inspection confirmed scan and finding columns.
- Full regression: 31 tests passed (21 shared, 9 web, 1 worker), lint/typecheck and optimized production build passed. Queue worker is not yet connected.
## Task 4 — 2026-12-19
- RED: atomic scan claim test and three worker lifecycle tests failed for missing implementation.
- GREEN: 5/5 persistence tests and 3/3 worker lifecycle tests passed. Tests cover atomic single claim, normal completion, exception isolation, preservation of successful scanner findings, and duplicate-job skip.
- Initial typecheck caught the pg-boss type export alias (Db instead of IDatabase); verified against installed declarations and corrected.
- Native PostgreSQL 16.16 + Next.js + pg-boss + Node worker integration: forced enqueue error rolled back the scan; POST returned 201; scan and queue row both existed; worker processed the queued job to done with an empty registry. Actual scanning remains unavailable. Lifecycle transitions observed by unit tests plus atomic claim database test.
- Full `pnpm check`: PASS. Shared 22, web 9, worker 4 = 35 passing tests, lint, all typechecks, production build. `git diff --check`: PASS.
- Further phase gates: safe archive extraction, scanners, report UI, actual planted-secret end-to-end and Docker boot. Worker interruption/lease recovery and hard timeouts still need hardening.
