# Local release integration review
Scope: private owner-bound reports, existing website homepage review and offline evidence workflows; no new scanner, crawl or active external tests. Railway/public deployment remains deferred.
- [x] Inspect all 11 API route files (12 HTTP methods), all 4 application pages, web/session/DB adapters, worker startup/recovery boundaries, and local runtime configuration.
- [x] Repair mismatched anonymous development behavior and login readiness UI; preserve authenticated same-origin mutations, private reports and bounded existing audit scope.
- [x] Distinguish terminal report access failures from transient errors; bound polling retries.
- [x] Reconcile local launch documentation, confirm ownership consent is tied to the current scope and write complete route acceptance coverage (interactive consent reset awaits browser QA).
- [x] Run focused and regression gates, check production build and isolated localhost route smoke, publish verified checkpoint.
- Real credential, native Windows/WSL and owned-domain acceptance remain manual tests. Public hosting, billing and full production containment are separate gates. Never imply that any unexecuted check passed.

## Route review inventory

| Route/method | Connected consumer | Acceptance coverage |
|---|---|---|
| GET / | public overview | server render, workspace/sample navigation |
| GET /dashboard | sign-in and account workspace | configured/unconfigured OAuth, private history |
| GET /sample-report | illustrative report | server render |
| GET /scan/[id] | private report | owner-bound, not found, sign-out, polling |
| GET /api/auth/github | sign-in | fixture redirect only; real provider login later |
| GET /api/auth/github/callback | OAuth return | invalid/replayed flow and simulated exchange; real callback later |
| POST /api/auth/logout | sign-out | same-origin revocation |
| POST /api/scans | repository form | session, quota, atomic queue transaction |
| GET /api/scans/[id] | polling/comparison | owner-bound, invalid ID, missing report |
| POST /api/verify | challenge creation | session, origin, input validation |
| POST /api/verify/check | optional direct proof status API | session, origin, input validation; scope creation itself verifies proof |
| POST /api/scope | authorization form | session, origin, permission and proof boundary |
| DELETE /api/scope | revocation form | session, origin and owned authorization |
| POST /api/site-reviews | verified homepage form | grant and owner checks, no expanded live scope |
| POST /api/dast-imports | offline import form | input bounds and private persistence |
| POST /api/site-config-imports | owner evidence form | input bounds and private persistence |

Existing worker startup, recovery and isolation are unchanged; no scanner capability or external target execution was added.

## Verification — 2026-12-23
- Local full lint, TypeScript, production build and 212 tests passed (16 environment-specific skips).
- Standalone localhost smoke exercised four page routes and all twelve API methods, with expected unauthenticated/unconfigured denials. No real provider call or external website request.
- Hosted CI run 51348273488: all four jobs passed, including the expanded actual PostgreSQL-backed production HTTP boundary smoke. Code tree cf7f3a00b4d3daf5a3adf7354c4833b8df6f5688, main promoted to 87cef8eee36b7e258d6e05b36082c9ebe041832e.
- Remaining acceptance: actual user credentials and callback, Windows/WSL execution, real owned domain, browser interaction (including scope reset and retry UX), and real service/hosting/containment verification. No claim of general production readiness.
