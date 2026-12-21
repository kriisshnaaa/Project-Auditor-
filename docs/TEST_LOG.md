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
## Phase 1 continuation — 2026-12-19
- T5 RED: downloader/scoped lifecycle tests failed against stubs. GREEN: 10 archive tests + 4 lifecycle tests pass, including local HTTP, traversal, symlink, size/count/timeout, cleanup, controlled error reasons; real octocat/Hello-World extracted 1 file and temporary directory cleanup verified.
- T6 RED: redaction, mapping and real fixture detection failed with stub. GREEN: 5/5 tests (GITLEAKS_PATH points to verified v8.30.1 binary, downloaded release checksum matched). Three expected synthetic rule IDs; clean fixture 0; redaction and location checks passed. Scrubbed subprocess env, forced trusted config/ignore, bounded timeout/output, only normalized redacted findings persisted.
- T7 RED: 6 tests failed (GET handler and report renderer); GREEN: 15/15 web tests including status API, severity ordering, safe error/empty states and prior submit regression.
- Full `GITLEAKS_PATH=... pnpm check`: PASS (27 shared + 15 web + 15 worker = 57 tests, lint, TypeScript, production build).
- Native PostgreSQL + pg-boss + actual worker + Next.js HTTP integration: public octocat/Hello-World completed with zero findings, API and server-rendered report correct. Local synthetic fixture generated 3+ findings with real Gitleaks, actual DB rows and rendered report checked for redaction. Invalid ID API and page both returned HTTP 404.
- Public gitleaks/gitleaks fixture attempt safely failed due to unsupported archive entry. No safety weakening. Alternate purpose-built public synthetic fixture miravuong/twt-repo completed real queue → download → scanner → database → API → server-rendered report, 16 redacted findings observed. Not a benchmark of actual vulnerability prevalence.
- Browser interaction attempt failed before navigation because local Chromium executable was missing; Playwright download CDN returned 403. HTTP and SSR report checks passed, but browser interaction must not be claimed until executed.
- Hydration regression RED (server-rendered form could submit before React attached the handler); GREEN after disabling submission until hydration. Full pnpm check PASS: 58 tests (27 shared + 16 web + 15 worker), lint, typecheck, optimized build.
- Browser PASS on actual production Next server, native PostgreSQL, pg-boss and real Gitleaks: independent Chromium executable from temporary @sparticuz/chromium package; form enabled after hydration, click submitted, navigation and polling completed, 16 redacted findings, no uncaught page errors. Docker/hosted CI still pending.
## GitHub-safe fixture redesign — 2026-12-19
- GitHub's protection rejected the original provider-shaped synthetic fixture. Keep the original local history, reapply the Phase 1 milestone onto the remote history with the safe fixture design. No secret-protection bypass.
- Repository holds inert markers only. Test-only materializer generates independent generic hexadecimal samples in a temporary directory and cleans up even on failure. Real Gitleaks detects three generic-api-key findings, with exact four-character redaction and no complete values, and clean fixture zero. Provider identifier mapping is covered by unit tests; the former provider-format CLI fixture is not embedded in public source. Production scanner unchanged.
- Full Phase 1 regression: 60 tests (29 shared, 16 web, 15 worker), lint/typecheck and production build passed. Native worker + PostgreSQL with generated fixture: three redacted findings, no complete input in stored report. Staged source snapshot scanned with real Gitleaks: zero findings. CI now installs checksum-pinned Gitleaks to run the real scanner test.
## Phase 2 Task 8 — 2026-12-19
- RED: missing scanner/parser, then custom registry exclusion and report evidence label regressions. GREEN: dependency tests and report tests pass.
- First real OSV test hit the five-second network deadline; direct endpoint check returned HTTP 200, then retry with the executor's supported proxy setting (NODE_USE_ENV_PROXY=1) passed. No API credential required. Real lodash 4.17.11 returned six GHSA advisories, including a reported fix of 4.17.21.
- Full check with GITLEAKS_PATH, TEST_REAL_OSV=1, NODE_USE_ENV_PROXY=1: PASS, 33 shared + 17 web + 15 worker = 65 tests; lint, typecheck, optimized production build all pass.
- Real worker registry + native PostgreSQL + local synthetic vulnerable dependency fixture + actual OSV: scan marked done, stored 17 findings (including coverage info); six lodash GHSA IDs and fixed-version evidence verified. HTTP production report rendered lodash evidence, advisory ID and fixed version. Fixture checked directly through the real registry/lifecycle; not downloaded from a remote repository.
- Phase 1 browser regression with both scanners registered: real form click, navigation, polling, 16 redacted synthetic secrets, no uncaught page errors. PASS.
- Remaining limitations: capped OSV coverage, unsupported recursive requirements includes and package managers, exact pin parsing only, unscored advisory default medium, custom registry detection not exhaustive. T9 next; full Phase 2 detection evaluation not yet run.
## GitHub-safe Task 8 checkpoint regression — 2026-12-19
- Reapplied the already verified dependency milestone on the redesigned Phase 1 history. No scanner/worker logic changes relative to original Task 8.
- Full pnpm check with real Gitleaks and live OSV: PASS, 35 shared + 17 web + 15 worker = 67 tests; lint, typecheck and production build pass.
- Real report API returned the three redacted generated fixture findings. Production browser regression of the public synthetic repository passed with both scanners registered: form, navigation, polling, 16 redacted findings, no uncaught page errors.
## Task 9 — 2026-12-19
- Targeted RED: direct Python URL created an unintended lookup; oversized registry response was not capped. GREEN: 13 dependency/phantom tests including live OSV and npm registry, private registry exclusions, 403 and timeout info, recent publication tests; typecheck passed.
- Registry metadata cap 12 MB; only fixed public endpoints, 100 unique packages, four concurrent lookups, five-second timeout. No package code is executed. Scope/custom registry checks shared with OSV.
- Native DB attempt first failed because disposable old data directory had stale lock; initialized a fresh disposable native PostgreSQL instance with migration. Real registry + worker + persisted result PASS: phantom.missing critical for synthetic absent dependency, express not flagged; deps-unresolved info. No credentials required.
- Full pnpm check (including pending eval tests) PASS: 42 shared + 17 web + 15 worker + 2 eval = 76 tests; live OSV and registry, Gitleaks, lint/types and production build.
## Task 10 — 2026-12-19
- Four required synthetic app fixtures plus phantom-deps and vulnerable-deps, schema validation, fixture-level unique-rule precision/recall, medium+ clean-fixture gate. Live Gitleaks; captured OSV responses for exact fixture versions and controlled registry outcomes; live API integration verified separately. No provider-shaped credential literals in repository.
- Baseline pnpm eval PASS: secrets TP 2 FP 0 FN 0; deps TP 16 FP 0 FN 0; phantom TP 1 FP 0 FN 0; Semgrep not active, TP 0 FP 0 FN 5 (expected before T11/T12). Clean fixture medium+ 0. These are small controlled-fixture metrics, not real-world accuracy.
- Manual answer-key mutation (removed phantom.missing from temporary copy) produced FP 1, precision 0%, confirming evaluation detects unexpected findings without altering source answer key. Two eval schema/scoring tests pass; included in 76-test full check.
## Task 11 — 2026-12-19
- Semgrep 1.190.0 installed in temporary venv; CLI version verified. RED unimplemented scanner tests; GREEN real rule on line 2 despite repo .semgrepignore and nosemgrep, missing binary and actual 50 ms subprocess timeout, output mapping and traversal rejection (4 tests). Copy only bounded eligible files to isolated temporary root; no repo-owned config or ignore files. Subprocess group killed on timeout/output limit; metrics and version checks disabled; sanitized environment; no raw source/stdout stored.
- Controlled ScannerToolError reason surfaces missing binary in report while preserving other findings; previous generic raw error suppression unchanged. Real Semgrep test installed in CI. Full pnpm check PASS (79 automated tests passed, 2 optional external API tests skipped; previously live verified), lint/types/build. Runner-only test rule is temporary until T12 and production gate remains open.

## Task 12 / Phase 2 local gate — 2026-12-20
- Restored checksum-verified Gitleaks 8.30.1 and Semgrep 1.190.0. Manually reviewed all five trusted rule messages and fixes for clarity; rule scope and false-negative limitations documented in README.
- `semgrep --test --config rules rules/tests`: PASS, 6/6 rule groups including runner control, positive and negative cases.
- `pnpm check`: PASS, 78 tests passed, 4 optional real integrations skipped in baseline, lint/typecheck/optimized production build. Rerun `pnpm test` with both pinned scanner paths, TEST_REAL_OSV=1 and TEST_REAL_REGISTRY=1: PASS, 82/82 (46 shared, 17 web, 16 worker, 3 evaluation), zero skipped. Added regression test for incomplete Semgrep coverage bypassing evaluation gate.
- `pnpm eval:gate`: PASS, real local scanners plus OSV snapshot and controlled registry outcomes, secrets 2 TP, deps 16 TP, phantom 1 TP, Semgrep 5 TP; zero FP/FN on all four; clean fixture zero total findings. Small synthetic benchmark only. Gitleaks staged source snapshot: zero leaks. Git diff check clean.
- Prior Phase 1 browser/native PostgreSQL checks are recorded above; not repeated in the restored environment. Docker startup remains pending.

## Phase 2 hosted gate / Task 13 start — 2026-12-20
- GitHub CI `Verify` run 50615204445: completed successfully for the exact Task 12 tree.
- Task 13 initial RED: three explain tests failed against stub (no enrichment, prompt, or fallback); client success integration test failed against stub. GREEN: 6/6 explanation and provider adapter tests (injected transport only) passed. Raw evidence, source path and repo identity absent from outbound test request. Invalid, oversized and HTTP error responses retain static guidance. No actual external inference.
- Full `pnpm test` with Gitleaks and Semgrep paths: 86 passed, 2 optional live OSV/registry tests skipped (verified live during T12). Worker persistence and report integration for AI output still pending.
- Final targeted rerun after correcting test typings: 6/6 passed; workspace typecheck and lint passed. No new production build since the Phase 2 hosted build; the new module is not imported by production worker yet.

## Task 13 local integration — 2026-12-20
- RED: missing scoped update API; worker did not enrich top 20 across scanners or attempt optional persistence. GREEN: 6 DB tests, 7 worker lifecycle tests and 5 SSR report tests passed, including cross-scan rollback, static fallback after update failure and escaped AI text.
- Full pnpm check with pinned Gitleaks/Semgrep: PASS (90 tests, two optional live OSV/registry tests skipped; lint, typecheck, production build). No new native PostgreSQL, browser interaction or live model verification. Provider explicitly not enabled in worker pending T14.

## Task 14 local gate — 2026-12-20
- RED: missing budget module and then stub failed reservation, cache, and failed-attempt tests; worker opt-in stub failed enabled factory test. GREEN: 4 PGlite budget/guard tests and 2 worker opt-in tests passed, including concurrent reservation attempts, rollback on scan-cap rejection, cache reuse across scans, exhausted-budget static fallback, invalid-response reservation retention, and fail-closed store failure before transport.
- Workspace typecheck/lint passed. Full pnpm test with real pinned Gitleaks/Semgrep: 96 passed, 2 optional live OSV/registry skipped; pnpm build passed. No model requests or credentials used. Native multi-connection Postgres concurrency and Docker migration application not yet exercised.

## Tasks 13/14 hosted gate and T15 foundation — 2026-12-20
- GitHub CI run 50617003993 PASS for remote main 498932c; exact tested tree equality verified. Three newly published commits scanned by Gitleaks, zero leaks.
- T15 RED: bounded route picker and local/mock classifier failed against stubs; GREEN: 4/4 tests passed (Express/Next/Flask discovery, symlink/comment exclusions, 15-file cap, static evidence plus validated mocked model decision, guarded and owner-scoped negative, invalid model static fallback). Pinned compiler resolved using normal pnpm add and supply-chain verification. Workspace typecheck/lint passed. No real model call or worker activation.
- Full regression with real pinned Semgrep and Gitleaks: 100 tests passed, two optional live dependency tests skipped. T15 remains a local foundation, not a complete scanner gate; no new production build required for unregistered module, hosted integration build is pending.

## Task 15 worker integration and fixture gate — 2026-12-20
- RED: four new tests failed against the previous implementation (separate schema, shared budget with cache isolation, worker registry, evaluation scoring). GREEN: 19/19 targeted tests passed including classifier transport, PGlite token reservations, cache isolation, guarded route exclusion, and medium fallback when budget is exhausted; injected mock produced high on the synthetic invoice route.
- Full regression with pinned Gitleaks and Semgrep: 104 passed (61 shared, 18 web, 21 worker, 4 evaluation), two optional live dependency tests skipped. Workspace lint and typecheck passed.
- `pnpm eval:gate`: PASS across six synthetic fixtures (real local Gitleaks/Semgrep, OSV snapshot, controlled registry outcomes, deterministic mock AI). Access-control 1 TP, 0 FP, 0 FN; secrets 2 TP, dependencies 16 TP, phantom 1 TP, Semgrep 5 TP, no FP/FN for any scanner. Clean fixture zero total findings. These are small controlled benchmark results, not general accuracy or actual provider performance.
- No real AI requests. Provider schema compatibility, cost measurements, native multi-connection budget verification, and broader framework/logic coverage remain pending. No public deployment or new GitHub publication.
- Optimized production build passed. Gitleaks staged diff scan reported zero leaks; git diff check passed.

## Task 15 multi-framework local gate — 2026-12-20
- RED: Next.js/Flask direct-return findings and invalid Flask syntax coverage were missing (2 failed, 5 passed). GREEN: all 7 access-control tests passed, including positive Next.js and Flask routes, scoped/guarded negatives, string literals, and parser failure. Flask source deliberately containing a top-level exception was still analyzed successfully without execution.
- `pnpm eval:gate`: PASS; real pinned local Gitleaks/Semgrep plus advisory snapshot, controlled registry responses, and mock AI. Three authz TP (Express, Next.js, Flask), 0 FP/FN; other scanner metrics unchanged (2/16/1/5 TP, no FP/FN). Clean fixture returned zero findings. Synthetic benchmark only, not general model accuracy.
- Full suite: 107 passed (64 shared, 18 web, 21 worker, 4 eval); two optional live dependency checks skipped. Lint and typecheck passed. No live AI calls, native DB concurrency, or invoice verification; these remain Phase 3 gate prerequisites.
- Production build and staged Gitleaks diff scan passed; zero leaks detected.

## Phase 3 live-provider smoke check — 2026-12-20
- User authorized a minimal live test. Used ephemeral stdin only; no key written to files or repo, no enabled worker configuration persisted. Exact same worker factory, Groq adapter, budget guard and PGlite migration as implementation; fixed trusted prompts only.
- Two HTTP 200 completions using openai/gpt-oss-20b: structured explanation accepted (161 prompt + 165 completion = 326 tokens); real Express invoice classifier returned high severity, confidence 0.8 (207 prompt + 54 completion = 261 tokens). Total 587 provider-reported tokens. Strict validation accepted both, two cache entries persisted in disposable PGlite, identical repeat classification served from cache with no new request. Per-scan and daily reservation 4,273 units, within deliberately reduced 5,000 caps; no retries.
- Groq documentation lists this model in free plan limits; user reports free-tier account. No billing/account statement accessible, so actual dollar charge not independently verified. Explanation strings passed structural validation; semantic/manual review not performed. Native multi-connection PostgreSQL budget contention remains untested. No general accuracy inference from single live classifier result; prior synthetic benchmark and full regression remain as recorded.

## Task 16 local domain verification foundation — 2026-12-20
- RED: new verification tests failed for missing module and explicit site-scan rejection test failed (400 instead of 403). GREEN: six shared verification tests including normalization, IPv4/IPv6 restrictions, mixed DNS rejection and pinned request options, actual PGlite challenge migration/account isolation/rotation/expiry, local HTTP response reader (200, redirect rejection, bounded oversized response). The local server tests only the reader; no live external HTTPS/TLS destination test was performed. Two web verification tests and nine submission tests passed, including spoofed identity rejection and 403 site submission.
- Full regression: 116 tests passed (70 shared, 21 web, 21 worker, 4 eval), two optional live dependency tests skipped. Lint and typecheck passed. Real pinned Gitleaks and Semgrep enabled. No AI requests.
- New verification routes intentionally return 401 until Task 18 supplies trusted account session; service-level operations exercised in tests only. No live site scanning or owned-domain proof performed. Actual native Postgres migration/concurrency, TLS/owned-domain proof, worker fresh verification gate, authentication activation, egress isolation, CSRF/rate controls, and deployment remain pending.
- Optimized production build passed including both disabled verification API routes; staged Gitleaks scan detected zero leaks.

## Task 17 local passive scanner foundation — 2026-12-20
- RED: four new scanner tests failed because the module did not exist. GREEN: all four passed, including absent/wrong-account proof, unsafe DNS answers, fixed HTTPS pinned connection options, and controlled loopback HTTP fixture using actual bounded proof reader and header reader (injected test transport only). Fixture recorded four requests including proof, at least 1 second between requests, no redirect follow; missing CSP/HSTS/nosniff, two cookie flag signals, qualified sensitive-path signal without inspecting file contents, and an informational incomplete finding for redirect. Secured root and HTML fallback produce no corresponding findings; transport failure is visible and raw error, header and cookie values are absent from findings.
- Full pnpm check PASS: 118 tests passed (72 shared, 21 web, 21 worker, 4 evaluation unit tests), 4 optional live/CLI tests skipped (OSV, registry, Gitleaks and Semgrep). Lint, typecheck and optimized production build passed. Temporary CLI binaries from prior session are unavailable; no new real scanner CLI or full fixture benchmark verification. No external requests to target websites or AI calls made. Actual owned-domain HTTPS/TLS transport, site DB/job/API/UI integration, per-domain/global abuse controls and worker/report authorization remain pending.

## Task 17 expanded DAST report foundation — 2026-12-20
- Original 21-task plan retained with authorized DAST expansion and integration gates assigned within T17–T20. ZAP's official traditional JSON documentation consulted. Runtime not installed; no active scan executed.
- RED: new report adapter tests failed on missing module. GREEN: four tests passed for SQL injection, reflected/persistent XSS, path traversal and parameter-tampering report mapping, no raw URL/payload/evidence retention, exact HTTPS origin checks, malformed and oversized input rejection, duplicate/false-positive handling, unsupported-category coverage note and valid empty report. These are synthetic report-contract tests, not scanner detection tests.
- RED: updated local HTTP fixture failed because the missing anti-framing-header check was absent. GREEN: same fixture now reports qualified clickjacking header risk, while the secured CSP fixture does not; four-request limit unchanged. This is not proof of exploitable clickjacking.
- Full pnpm check PASS: 122 tests passed (76 shared, 21 web, 21 worker, 4 eval), 4 skipped optional live OSV/registry and real Gitleaks/Semgrep tests. Lint, typecheck and production build passed. No target website or LLM calls. No dependencies added. Real ZAP fixture detection, runtime isolation, active scan authorization, live integration and coverage evaluation pending.

## Task 17 scoped static crawler — 2026-12-20
- RED: initial four crawler tests failed on missing module; GREEN: all four passed using a real local HTTP fixture/HTML parser and injected proof/DNS/test transport. Rejected wrong account/invalid scope and private pinned address; crawled three approved HTML pages in breadth-first order, counted two forms without submitting them, refused redirect, ignored out-of-scope and query links, deduplicated fragment variants, and rejected oversized HTML/base navigation.
- Added boundary tests for five-page budget and actual streamed response size/content-encoding rejection. Full pnpm check PASS: 128 tests (82 shared, 21 web, 21 worker, 4 eval), four optional live/CLI tests skipped. Lint, typecheck, optimized production build passed. No dependencies added, no external target or LLM calls. Actual HTTPS verification, authenticated approved-path grants, public job integration and ZAP runtime detection not exercised.

## Task 17 ZAP lab preparation — 2026-12-21
- RED: four new lab-contract tests failed on missing fixture module. GREEN: four passed on the live loopback app with in-memory SQLite; ordinary queries return the synthetic record, vulnerable and corrected handling differ for an apostrophe and inert HTML markup, other methods/paths are rejected. All four plan seed requests returned 200; the config is fixed to loopback and the two intended rule IDs. Synthetic report scoring catches missing alerts, duplicates, clean-route false positives and malformed/out-of-lab reports. This is a fixture and plan contract verification, not an OWASP ZAP detection test.
- First full check: lint/typecheck passed; 85 shared tests passed, four optional tests skipped, one existing crawl request-budget test timed out at its 10-second test deadline under concurrent suite load. Its five required 1.05-second delays and five real parser subprocesses can legitimately exceed that deadline. Raised only that test's deadline to 30 seconds, preserving all assertions and production request/pacing/time limits. Targeted rerun passed in 6.11 seconds.
- ZAP/Docker unavailable; no active scan, target-website requests or LLM requests. Actual ZAP report format/runtime and detection metrics remain unverified.
- Full rerun after the test-only deadline correction: pnpm check PASS, 132 tests passed (86 shared, 21 web, 21 worker, 4 eval), four optional live/CLI tests skipped; lint, typecheck and optimized production build all passed. No dependencies added and production scope unchanged.

## Task 18 ownership foundation — 2026-12-21
- RED: persistence suite failed while loading missing migration 0004. GREEN: initial eight persistence tests passed in PGlite, including private owned repo/site records, cross-account and anonymous read rejection, report DTO exclusion of account IDs, bounded owner-specific history, ownerless site/invalid account rejection, and repository worker non-claim of site rows. Added upgrade fixture inserting an old anonymous report before migration; preserved its existing read behavior.
- Full pnpm check PASS: 135 tests passed (89 shared, 21 web, 21 worker, 4 eval); four optional live/CLI tests skipped. Lint, typecheck and optimized production build passed. No native PostgreSQL or OAuth provider calls, no website scan executed. Public web report wrapper now uses scoped anonymous-only reads; real session wiring and dashboard remain pending.

## Task 18 OAuth checkpoint — 2026-12-21
- Local full check at 692dba4: 142 passed, 4 optional live/CLI skips; lint/typecheck and production build passed. Mocked GitHub transport plus PGlite OAuth replay/expiry, revocation, owner-scoped report routes and authenticated verification route tests. No real OAuth, native PostgreSQL or site execution.

## Task 19 submission quotas and native CI — 2026-12-21
- RED: three quota persistence tests failed for missing method; route test returned 201 instead of 429 on submission six. GREEN: three quota tests and four auth-route tests passed. Additional trusted-ingress normalization, spoofing and quota-store outage tests passed (7 web targeted tests).
- First full check: lint and typecheck passed, but PGlite initialization exceeded existing 30-second limits in verify, queries, rate-limit, budget and auth-expiry test files (69 passing, 1 failing, 32 skipped after hook failures). Reduced shared Vitest worker concurrency to two; no assertions or timeout values weakened. Rerun in progress.
- Native integration workflow added: fresh Compose PostgreSQL, all migrations, psql table listing, two pools for budget and quota checks, OAuth/session/ownership storage, native queue submission/claim/report roundtrip. Not runnable locally; hosted workflow result required.
- Rerun after worker limit: `pnpm check` exit 0, 149 local tests passed (94 shared, 30 web, 21 worker, 4 eval); 8 skipped (4 actual native PostgreSQL cases plus prior 4 optional CLI/live tests). Lint, typecheck and production build passed. No AI requests, website probes or deployment.
