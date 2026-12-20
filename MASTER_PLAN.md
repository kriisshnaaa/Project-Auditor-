# AI App Security Auditor — master checklist
Source: docs/CLAUDE_PLAN.md (preserved verbatim). Clean-room restart, 2026-12-19.
Status: [x] verified, [ ] open. No checkmark without recorded evidence. See docs/TEST_LOG.md.
Work sequentially. Never skip an acceptance criterion because a mock test passed; record real-service checks separately.

## Architecture and operating rules
- [x] Preserve Claude's 21 tasks, acceptance criteria, dependencies, and non-goals.
- [x] Adopt separate Next.js web, Node worker, and shared TypeScript packages.
- [x] Define UI boundary: UI primitives + tokens; feature components consume stable DTOs via a client adapter; API handlers delegate to services, never to view components.
- [x] Documentation and test gate policy: build → unit tests → integration tests → previous-phase regression → manual verification → checkpoint.
- [x] Freeze API payloads with contract tests before the first report UI.
- [ ] Provider abstraction for optional AI: use static explanations by default; verify available free-tier provider and model when Phase 3 starts; no surprise paid calls. Keys only through local ignored .env or hosting secret storage.
- [ ] Never execute downloaded repo code, install its dependencies, or expose secrets. Treat repo content and LLM output as untrusted. Live sites require account-bound ownership, public-only network destinations, passive safe requests and hard limits. Harden before public launch.
- [ ] Maintain this checklist, test log, and decision log on every change; mark blocked separately. No invented test results, accuracy, cost, or implementation claims.

## Phase 1 — working vertical slice
- [x] T1: workspace scaffold, smoke tests, CI lint/typecheck/test, build and serve home.
- [ ] T2 (implementation and native DB tests verified; Docker startup and manual psql check pending): versioned Postgres migration, shared Finding/Scanner/ScanContext DTOs, real DB roundtrip (two findings).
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
- [x] T13 (local and hosted CI; mock transport, live provider gate pending): static fallback plus optional provider adapter for structured plain-language fixes; top 20; redact before send; output validation; no tool access for model.
- [x] T14 (local and hosted CI; PGlite/mock transport, native multi-connection and real billing verification pending): per-scan and daily caps, atomic counters and cache; ensure cap is enforced before external requests.
- [ ] T15 (bounded Express implementation integrated; broader framework/logic coverage and live provider verification pending): classify likely access control/IDOR issues; evidence and uncertainty; at most 15 route files, confidence thresholds and fixture eval.
- [ ] GATE 3: mock and real provider checks, record measured costs and accuracy, fallback with no API key, prior regression clean.

## Phase 4 — ownership-gated live checks
- [ ] T16: account-scoped, expiring domain proof; HTTPS and DNS/IP SSRF guard (including redirects/rebinding); re-check ownership before scanning.
- [ ] T17: passive response/header/cookie configuration checks and scoped exposure checks without retaining sensitive bodies; hard request cap, identified UA, rate limit; unverified domains rejected.
- [ ] GATE 4: repo and authorized local test site reports; unauthorized requests refused; regression suite green. No publicly accessible site scan until T18/T19 pass.

## Phase 5 — production readiness
- [ ] T18: GitHub sign-in, dashboard, owner-only reports, authorization tests (account boundary foundation may be introduced earlier for T16).
- [ ] T19: global abuse/rate controls, non-root isolated scanner sandbox, network restrictions, scrubbed env, hard deadline and cleanup; security regression.
- [ ] T20: containers, Docker Compose, secure config and deployment to verified affordable hosting; confirm no paid commitment without approval.
- [ ] T21: README, architecture diagram, actual eval metrics, limitations, demo. Outreach drafts only; ask before contacting recipients.
- [ ] GATE 5: end-to-end deployment and security gates; documented real results; no production-readiness claim until all pass.

## Deferred / not included in v1
Private repos, automatic fix PRs, payments, MCP/agent-tool scanning, extra languages, active exploitation and fuzzing, as in Claude's plan. Additional features require explicit requirements, dependency analysis, and tests.

## Current checkpoint — 2026-12-20
Phase 2 complete and synchronized. Tasks 13 and 14 published to main 498932c after explicit user approval, tree 581eb77d matches verified local snapshot; hosted CI run 50617003993 passed. Task 15 foundation started locally: bounded route discovery (JS/TS Express and Next candidates, basic Flask decorator recognition) using locally parsed JS/TS syntax; narrow Express single-ID direct-return ORM signal and mock-model decision validation; no source, paths, identifiers, or route strings sent to model. T15 budgeted classifier schema and worker registry are integrated; synthetic fixture gate passed with one authz true positive, zero false positives and zero false negatives, clean fixture zero total findings; classification uses a mock. T15 remains open for broader framework/logic coverage and real-provider review with explicit authorization. No provider requests or production-readiness claim.
