# AI App Security Auditor — master checklist
Source: docs/CLAUDE_PLAN.md (preserved verbatim). Clean-room restart, 2026-12-19.
Status: [x] verified, [ ] open. No checkmark without recorded evidence. See docs/TEST_LOG.md.
Work sequentially. Never skip an acceptance criterion because a mock test passed; record real-service checks separately.

## Architecture and operating rules
- [x] Preserve Claude's 21 tasks and original acceptance criteria; user approved expanding T17 with authorized DAST.
- [x] Adopt separate Next.js web, Node worker, and shared TypeScript packages.
- [x] Define UI boundary: UI primitives + tokens; feature components consume stable DTOs via a client adapter; API handlers delegate to services, never to view components.
- [x] Documentation and test gate policy: build → unit tests → integration tests → previous-phase regression → manual verification → checkpoint.
- [x] Freeze API payloads with contract tests before the first report UI.
- [x] Provider abstraction for optional AI: static explanations by default; live free-plan model compatibility verified with an ephemeral user-authorized credential. Production keys only through local ignored .env or hosting secret storage.
- [ ] Never execute downloaded repo code, install its dependencies, or expose secrets. Treat repo content and LLM output as untrusted. Live sites require account-bound ownership, public-only network destinations, safe passive checks by default and hard limits; active DAST requires additional explicit scope and isolated execution. Harden before public launch.
- [ ] Maintain this checklist, test log, and decision log on every change; mark blocked separately. No invented test results, accuracy, cost, or implementation claims.

## Phase 1 — working vertical slice
- [x] T1: workspace scaffold, smoke tests, CI lint/typecheck/test, build and serve home.
- [x] T2 (native PostgreSQL roundtrip and Compose startup/schema inspection verified): versioned Postgres migration, shared Finding/Scanner/ScanContext DTOs, real DB roundtrip (two findings).
- [x] T3: POST /api/scans; strict public GitHub URL parsing; invalid and duplicate submissions tested.
- [x] T4: pg-boss lifecycle; queued/running/done/failed; preserve partial findings; failure recovery and queue integration tests.
- [x] T5: safe streaming tar download, archive/file/expanded byte limits, timeout, traversal/symlink rejection, guaranteed cleanup; fixture and real repo checks.
- [x] T6: Gitleaks adapter, redaction and scrubbed subprocess environment from day one; planted and clean fixtures; verify no full secret in persisted data.
- [x] T7: status API + home form + polling report UI. Contract, severity order, errors, not-found, zero findings, and end-to-end tests.
- [x] GATE 1 (functional; Docker startup and hosted CI remain environment-dependent): real public test repository → queue → worker → redacted finding → browser report; full suite, typecheck, lint, build.

## Phase 2 — measured detection
- [x] T8: OSV exact resolved dependency scanner; unsupported/versionless/network errors visibly reported.
- [x] T9: npm/PyPI missing and recent package signals; private/custom registry exclusion; no registry-supplied executable code.
- [x] T10: four synthetic fixtures, validated answer key, reproducible precision/recall evaluation, clean fixture gate.
- [x] T11: local Semgrep runner with timeout, metrics off, scrubbed environment, normalized findings.
- [x] T12: five AI mistake rules (client-exposed key, CORS, SQL concatenation, debug mode, JWT verification); positive/negative tests.
- [x] GATE 2 (local and hosted CI verified): rerun Phase 1 regression and eval; rule recall >=80% on fixture set; zero medium+ clean fixture findings; publish measured results only.

## Phase 3 — bounded AI layer
- [x] T13 (local and hosted CI; live provider structured response verified): static fallback plus optional provider adapter for structured plain-language fixes; top 20; redact before send; output validation; no tool access for model.
- [x] T14 (local and hosted CI; live request reservation/cache verified in PGlite; native multi-connection verified; invoice verification pending): per-scan and daily caps, atomic counters and cache; ensure cap is enforced before external requests.
- [x] T15 (bounded Express, Next.js and Flask implementation verified on fixtures; live Express classification verified): classify likely access control/IDOR issues; evidence and uncertainty; at most 15 route files, confidence thresholds and fixture eval.
- [ ] GATE 3 (live structured responses, usage and cache verified; user approved deferring native multi-connection budget and billing verification; native budget now verified on hosted CI, invoice and manual explanation review pending): mock and real provider checks, record measured costs and accuracy, fallback with no API key, prior regression clean.

## Phase 4 — ownership-gated live checks
- [ ] T16 (local core and authenticated API implemented; actual owned-domain verification and worker re-check integration pending): account-scoped, expiring domain proof; HTTPS and DNS/IP SSRF guard (including redirects/rebinding); re-check ownership before scanning.
- [ ] T17 (internal scanner implemented; site job/schema/form and authenticated worker wiring pending): passive response/header/cookie configuration checks and scoped exposure checks without retaining sensitive bodies; hard request cap, identified UA, per-scan pacing; unverified domains rejected.
- [ ] T17 expansion (within the original 21 tasks, not a new task): integrate URL-based DAST using a pinned ZAP engine; bounded same-origin discovery (internal exact approved-path crawler implemented; authenticated job wiring pending), SQL injection and reflected XSS policy first (fixed loopback lab configuration and positive/negative fixtures implemented; actual ZAP execution pending), additional rules only after safety review. Explicit active authorization and scan scope; separate opt-in for state-changing tests such as stored XSS. Report SQL injection, XSS, path traversal and other qualified findings; validate/report missing coverage. Test against disposable vulnerable and clean applications, then authorized HTTPS staging. Engine execution blocked until T18/T19 safeguards.
- [ ] GATE 4: repo and authorized local test site reports; unauthorized requests refused; regression suite green. No publicly accessible site scan until T18/T19 pass.

## Phase 5 — production readiness
- [ ] T18 (OAuth flow, opaque sessions, dashboard, authenticated verification routes and owner-scoped reports implemented; real OAuth/second-account test and active-scope grants pending): GitHub sign-in, dashboard, owner-only reports, authorization tests (account boundary foundation may be introduced earlier for T16); add account-bound, revocable, expiring grants for approved active scan scope and check them at job submission and execution.
- [ ] T19 (repository submission quota/native PostgreSQL verified; supervised repository deadline and scrubbed-tool controls implemented, hosted containment verification and production egress/crash recovery pending): global abuse/rate controls, non-root isolated scanner sandbox, network restrictions, scrubbed env, hard deadline and cleanup; security regression; enforce DAST exact scope and egress at the network boundary, pin DNS, cap requests and duration, prevent side effects by default, fail closed if containment unavailable.
- [ ] T20: containers, Docker Compose, secure config and deployment to verified affordable hosting; confirm no paid commitment without approval; run pinned ZAP against disposable vulnerable and clean fixtures under T19 controls and an explicitly authorized HTTPS staging target before enabling the advanced mode.
- [ ] T21: README, architecture diagram, actual eval metrics, limitations, demo. Outreach drafts only; ask before contacting recipients.
- [ ] GATE 5: end-to-end deployment and security gates; documented real results; no production-readiness claim until all pass.

## Deferred / not included in v1
Private repos, automatic fix PRs, payments, MCP/agent-tool scanning, extra languages, unrestricted active exploitation, indiscriminate fuzzing and testing outside approved scope. Authorized bounded DAST is now in scope, as the user requested. Additional features require explicit requirements, dependency analysis, and tests.

## Current checkpoint — 2026-12-20
Phase 2 complete and synchronized. Tasks 13 and 14 published to main 498932c after explicit user approval, tree 581eb77d matches verified local snapshot; hosted CI run 50617003993 passed. Task 15 local scope implemented: route discovery, narrow Express/Next.js/Flask direct-return single-ID signals, budgeted worker classification and parser failure reporting. No source, paths, identifiers or route strings sent to a model; downloaded code is never executed. The six-fixture gate passed with three authz true positives, zero false positives/negatives and zero clean findings using mocked classification. Real provider smoke verification passed for explanation and Express classification using the user-authorized ephemeral credential. Two completions, 587 actual provider-reported tokens (368 input, 219 output including reasoning where reported), 4,273 reserved units in the constrained 5,000-unit test budget; repeated classification served from cache. Account billing not accessible; user reports free tier. Native multi-connection budget verification, manual explanation review and invoice confirmation remain pending. No credential persisted, no ongoing AI enabled, and no full gate or production-readiness claim. New work is local only.

Task 16 local foundation: migration 0003, account+domain-scoped hash-only expiring challenges, fresh proof check with rotation/expiry recheck, bounded HTTPS/443 fixed-path fetch and DNS/IP pinning. Verification HTTP routes intentionally return 401 until authenticated account wiring, and site-scan submissions return 403; no public live scan or external domain request was made. User approved postponing PostgreSQL/billing verification to Task 20.

Task 17 local foundation: separate account-bound site scanner reuses the proof DNS/IP guard, pins one address for proof and scan, uses at most four requests including proof and pauses at least one second between each. No body inspection for site checks or raw header values persisted. Site job schema, worker integration, UI, global rate limiting and real authorized HTTPS testing remain pending; site submissions stay disabled.

Task 17 DAST expansion approved: retain the 21-task sequence and historical source plan. Internal traditional JSON report normalization for selected ZAP alert categories with scope validation, size limits, deduplication and redaction. Runtime execution, discovery, authorization grant, hard egress controls, vulnerable/clean fixture evaluation and live staging remain unimplemented.

Task 17 crawler foundation: separate internal account-bound static HTML inventory with fresh domain proof, pinned HTTPS address, exact approved path allowlist, five page attempts, depth two, one-second pacing, 128 KiB HTML cap and aggregate coverage counts. Uses trusted Python stdlib HTMLParser without executing scripts; no forms submitted, no query requests, redirects or unapproved paths. Site job/grant integration, browser-based discovery, ZAP runtime integration and real owned HTTPS testing remain pending.

Task 17 ZAP lab preparation — 2026-12-21: disposable loopback-only synthetic SQLite/HTML fixture with vulnerable and corrected routes, fixed Automation Framework plan allowing only SQL injection and reflected-XSS rule IDs, bounded single-thread scan settings, and a lab-only report scorer that rejects out-of-lab results. Local fixture HTTP behavior and plan seed/score contracts tested. ZAP and Docker unavailable in this environment; the plan is not runtime-validated, no scan launched, and no public job integration or actual detection accuracy claimed. T18/T19 containment prerequisites remain.

Task 17 checkpoint published to main b2197f8; exact tree 53bc6892, hosted Verify run 50798823156 passed. T18 local foundation: migration 0004 adds repo/site kind and nullable account ID (site requires valid owner); owner-scoped report and history queries; public reads permit only anonymous legacy repo rows until trusted sessions are wired. Repository worker refuses to claim site rows. No OAuth credential or session yet, no site submission activated.

Task 18 local OAuth checkpoint (2026-12-21): migration 0005 stores expiring, one-use OAuth challenges and hashed opaque sessions; GitHub identity via state + PKCE, same-origin logged-in mutations, owner-bound transactional repo submissions, dynamic dashboard, report API/page authorization, and account-bound domain verification endpoints. Mocked provider and route tests plus PGlite authorize/revoke/expiry checks passed. Full local check: lint, typecheck, 142 tests passed / 4 optional skipped, production build passed. Real OAuth credentials, native PostgreSQL, real second-account/owned-domain test and active-scope grant enforcement remain pending. No active site submission enabled, no new paid provider requests, no deployment.

Task 19 quota and native database CI checkpoint — 2026-12-21: repository submission quotas enforced transactionally before enqueue, shared-anonymous default, optional trusted-ingress IP scope; migration 0006. Local full check 149 passed / 8 external or native skips, lint/typecheck/build passed after limiting shared test file concurrency. Added separate hosted Compose/native database workflow to close T2/T14/T18 database verification and verify T19 quota on real PostgreSQL. Actual hosted result required; no active site jobs, no public deployment. T19 hard deadline and isolation still open.

Hosted native verification — 2026-12-21: branch verify/native-postgres-20261221, remote commit d2e1611d6b8417016a1c616ec28363457e1519ff matches tested local tree d1248a9102a9f49cdb6b27893467b684cc80950f. Actions run 50803422668 job 156783043346 native-db SUCCESS; Compose db healthy, all numbered migrations applied, psql listed tables, native integration four tests passed and disposable volume removed. T2 Docker/schema gate closed; T14 native multi-pool quota/cap transaction test closed; T18 native session/ownership/domain persistence and T19 native scan quotas verified. Actual provider invoice, live GitHub OAuth, owned HTTPS verification, active-scope controls, worker isolation/deadline and deployment are not completed. Main unchanged.

Task 19 supervised repository deadline checkpoint — 2026-12-21: trusted per-scan process group, parent-owned temporary workspace and terminal status, 290-second execution limit, group kill on timeout/shutdown/exit, Semgrep grouped containment, real tool-env fixture test. Full local check 155 passed / 10 optional skipped, lint/typecheck/build passed after serial shared tests. Native real coordinator/deadline and offline non-root container hosted gate added; production network isolation, full worker crash recovery and site scope integration remain open. No active website scan enabled.
