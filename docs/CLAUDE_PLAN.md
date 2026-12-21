# Implementation Plan: Security Auditor for AI-Built Apps and Websites

**Goal:** A web app where a user pastes a public GitHub repo URL (or a verified live site) and gets a plain-English security report covering the mistakes AI-generated code commonly makes, with a suggested fix for each finding.

**Approach:** One pnpm monorepo: a Next.js (TypeScript) web app, a separate Node worker that runs scans from a Postgres-backed queue (pg-boss, so no Redis), and a shared package holding types and scanners. Every scanner implements one `Scanner` interface and returns normalized `Finding` objects, so new checks plug in without touching the UI. Repo code is only ever read, never executed, and the walking skeleton (Phase 1) is built first so every later task adds one working feature to a system that already runs.

> Save this file in the project as `.claude/plans/2026-11-22-ai-app-security-auditor.md`.

---

## Phase 1: Walking skeleton (paste URL, see a real finding)

## Task 1: Scaffold the monorepo

**Description:** Create a pnpm workspace with three packages (web, worker, shared), plus test, lint, and CI tooling. Everything later depends on this being green from day one.

**Acceptance criteria:**
- [ ] `pnpm install && pnpm dev` serves a placeholder home page at localhost:3000
- [ ] `pnpm test` runs one passing smoke test in each package
- [ ] CI workflow runs lint, typecheck, and test on every push

**Verification:**
- [ ] `pnpm test` — 3 smoke tests pass
- [ ] `pnpm typecheck && pnpm lint` pass
- [ ] Manual check: open localhost:3000 and see the placeholder page

**Interfaces:**
- Consumes: None
- Produces: workspace packages `@auditor/web`, `@auditor/worker`, `@auditor/shared`; root scripts `dev`, `test`, `lint`, `typecheck`

**Dependencies:** None
**Files:** `package.json`, `pnpm-workspace.yaml`, `web/` (Next.js app), `worker/src/index.ts`, `shared/src/index.ts`, `.github/workflows/ci.yml`
**Size:** S
**Owner:** agent

## Task 2: Define scan and finding schema

**Description:** Create the shared contract everything else builds on: the `Finding` type, the `Scanner` interface, and the Postgres tables for scans and findings. Doing this first lets scanners, queue, and UI be built independently.

**Acceptance criteria:**
- [ ] Migration creates `scans` and `findings` tables via `docker compose up db`
- [ ] A scan with 2 findings can be inserted and read back with identical values
- [ ] Types are exported from `@auditor/shared` and used by both web and worker

**Verification:**
- [ ] `pnpm --filter @auditor/shared test` — round-trip test passes
- [ ] Typecheck/lint passes
- [ ] Manual check: inspect tables with `psql` and confirm columns

**Interfaces:**
- Consumes: None
- Produces:
  - `type Severity = 'critical' | 'high' | 'medium' | 'low' | 'info'`
  - `type ScanStatus = 'queued' | 'running' | 'done' | 'failed'`
  - `interface Finding { id; scanId; scanner: string; ruleId: string; severity: Severity; title: string; file?: string; line?: number; evidence?: string; explanation?: string; fix?: string; confidence: number }`
  - `interface ScanContext { scanId: string; repoDir: string; owner: string; repo: string }`
  - `interface Scanner { id: string; run(ctx: ScanContext): Promise<Finding[]> }`
  - `createScan(repoUrl): Promise<string>`, `getScan(id)`, `setStatus(id, status, error?)`, `addFindings(scanId, findings)`

**Dependencies:** Task 1
**Files:** `shared/src/types.ts`, `shared/src/db/schema.ts`, `shared/src/db/queries.ts`, `shared/src/db/queries.test.ts`, `docker-compose.yml`
**Size:** M
**Owner:** me

## Task 3: Submit-scan endpoint

**Description:** Add `POST /api/scans` that validates a GitHub repo URL and creates a queued scan. Only public GitHub URLs are accepted in v1.

**Acceptance criteria:**
- [ ] Valid `https://github.com/owner/repo` returns 201 with `{ id }` and a `queued` row
- [ ] Non-GitHub, malformed, or extra-path URLs (`.../tree/main`) are normalized or rejected with 400 and a clear message
- [ ] Repeated submission of the same URL creates a new scan (no dedupe)

**Verification:**
- [ ] `pnpm --filter @auditor/web test` — endpoint tests for valid, invalid, and normalized URLs pass
- [ ] Typecheck/lint passes
- [ ] Manual check: `curl -X POST localhost:3000/api/scans -d '{"repoUrl":"..."}'` returns an id

**Interfaces:**
- Consumes: `createScan`
- Produces: `parseGithubUrl(url: string): { owner: string; repo: string } | null`, route `POST /api/scans`

**Dependencies:** Tasks 1, 2
**Files:** `shared/src/github.ts`, `shared/src/github.test.ts`, `web/app/api/scans/route.ts`
**Size:** S
**Owner:** me

## Task 4: Queue and worker lifecycle

**Description:** Connect the endpoint to a pg-boss queue and build the worker that picks up scans, runs a registry of scanners, and records success or failure. The registry starts empty; later tasks add scanners.

**Acceptance criteria:**
- [ ] Submitting a scan enqueues a job and the worker moves it `queued` to `running` to `done`
- [ ] A scanner that throws marks the scan `failed` with the error message and never crashes the worker
- [ ] One scanner failing does not discard findings from scanners that succeeded

**Verification:**
- [ ] `pnpm --filter @auditor/worker test` — lifecycle tests with stub scanners (pass, throw) pass
- [ ] Typecheck/lint passes
- [ ] Manual check: submit via curl and watch status change in the database

**Interfaces:**
- Consumes: `Scanner`, `ScanContext`, `setStatus`, `addFindings`
- Produces: `runScan(scanId: string): Promise<void>`, `SCANNERS: Scanner[]` in `worker/src/registry.ts`

**Dependencies:** Tasks 2, 3
**Files:** `worker/src/index.ts`, `worker/src/runScan.ts`, `worker/src/registry.ts`, `worker/src/runScan.test.ts`, `web/app/api/scans/route.ts` (modify)
**Size:** M
**Owner:** me

## Task 5: Safe repository fetch

**Description:** Download the repo as a tarball (no `git` commands, no code execution), enforce size limits, extract into a temp directory, and always clean up. This is the first line of defense because the repos are untrusted.

**Acceptance criteria:**
- [ ] A small public repo is extracted and `fileCount` is correct
- [ ] A repo over limits (50 MB archive, 5,000 files, or 60 s download) fails the scan with a readable reason such as "repo too large"
- [ ] The temp directory is deleted after both successful and failed scans, and symlinks/path traversal in archives are not followed

**Verification:**
- [ ] `pnpm --filter @auditor/worker test` — tests use a local fake server and a crafted archive with `../` entries
- [ ] Typecheck/lint passes
- [ ] Manual check: scan a real small repo and confirm no leftover temp dirs

**Interfaces:**
- Consumes: `ScanContext`
- Produces: `fetchRepo(owner: string, repo: string, destDir: string): Promise<{ dir: string; fileCount: number }>`, `LIMITS` constant

**Dependencies:** Task 4
**Files:** `worker/src/fetchRepo.ts`, `worker/src/fetchRepo.test.ts`, `worker/src/limits.ts`
**Size:** M
**Owner:** me

## Task 6: Secrets scanner

**Description:** Wrap the gitleaks CLI as the first real scanner, so the system finds exposed API keys. Findings never store the full secret.

**Acceptance criteria:**
- [ ] `fixtures/leaky-app` yields at least 3 findings with expected `ruleId`s
- [ ] `evidence` shows only the first 4 characters plus `***`, never the full secret
- [ ] A clean fixture yields 0 findings

**Verification:**
- [ ] `pnpm --filter @auditor/shared test secrets` — expected findings and redaction pass
- [ ] Typecheck/lint passes
- [ ] Manual check: confirm no full key appears anywhere in the database rows

**Interfaces:**
- Consumes: `Scanner`, `ScanContext`, `Finding`
- Produces: `secretsScanner: Scanner` (id `'secrets'`), `redact(secret: string): string`; registered in `SCANNERS`

**Dependencies:** Tasks 2, 5
**Files:** `shared/src/scanners/secrets.ts`, `shared/src/scanners/secrets.test.ts`, `fixtures/leaky-app/`, `fixtures/clean-app/`, `worker/src/registry.ts` (modify)
**Size:** M
**Owner:** me

## Task 7: Report page and status API

**Description:** Add `GET /api/scans/:id` and the UI: a home page form, then a report page that polls until the scan finishes and shows findings sorted by severity.

**Acceptance criteria:**
- [ ] Submitting a URL on the home page navigates to `/scan/:id`, which shows status and updates itself until done
- [ ] Findings are grouped and sorted by severity, with file and line shown; zero findings shows a clear "no issues found" state
- [ ] A failed scan shows its error message, and a nonexistent id shows a 404 page

**Verification:**
- [ ] `pnpm --filter @auditor/web test` — API and component tests pass
- [ ] Typecheck/lint passes
- [ ] Manual check: scan a repo containing a fake key and see it listed as critical

**Interfaces:**
- Consumes: `getScan`, `parseGithubUrl`, `Finding`
- Produces: route `GET /api/scans/:id` returning `{ scan, findings }`, pages `/` and `/scan/[id]`

**Dependencies:** Tasks 3, 6
**Files:** `web/app/page.tsx`, `web/app/scan/[id]/page.tsx`, `web/app/api/scans/[id]/route.ts`, `web/components/FindingCard.tsx`
**Size:** M
**Owner:** me

### Checkpoint 1: Walking skeleton
Paste a public repo URL known to contain a planted fake key; within seconds the report page shows a critical finding with redacted evidence. `pnpm test`, `pnpm typecheck`, and `pnpm lint` are all green.

---

## Phase 2: Core detection (what makes it AI-specific)

## Task 8: Vulnerable dependency scanner

**Description:** Parse dependency files and check them against the OSV database for known vulnerabilities, so outdated packages from AI-suggested boilerplate get flagged.

**Acceptance criteria:**
- [ ] `package-lock.json` and `requirements.txt` fixtures with a known-vulnerable version yield a finding with advisory id and fixed version
- [ ] Dependencies without an exact resolved version are skipped with one `info` finding, not a crash
- [ ] OSV network failure returns an `info` finding and the scan continues

**Verification:**
- [ ] `pnpm --filter @auditor/shared test deps` — tests mock the OSV API
- [ ] Typecheck/lint passes
- [ ] Manual check: scan a repo with an old `lodash` and see the advisory

**Interfaces:**
- Consumes: `Scanner`, `ScanContext`
- Produces: `depsScanner: Scanner` (id `'deps'`), `parseDependencies(dir): Dependency[]` where `Dependency = { ecosystem: 'npm' | 'PyPI'; name: string; version?: string }`

**Dependencies:** Tasks 2, 5
**Files:** `shared/src/scanners/deps.ts`, `shared/src/scanners/parseDependencies.ts`, `shared/src/scanners/deps.test.ts`, `fixtures/vulnerable-deps/`
**Size:** M
**Owner:** me

## Task 9: Hallucinated package scanner

**Description:** Check that every declared dependency actually exists on npm or PyPI. AI models invent plausible package names and attackers register them ("slopsquatting"), so a missing or brand-new package is a serious signal.

**Acceptance criteria:**
- [ ] A dependency that returns 404 from the registry yields a `critical` finding
- [ ] A package first published under 30 days ago yields a `medium` finding; well-known packages (e.g. `express`) yield none
- [ ] Private or scoped packages with a custom registry in `.npmrc` are skipped, and registry timeouts yield `info`, not a false alarm

**Verification:**
- [ ] `pnpm --filter @auditor/shared test phantom` — tests mock registry responses
- [ ] Typecheck/lint passes
- [ ] Manual check: add a made-up package name to a fixture and confirm it's flagged

**Interfaces:**
- Consumes: `parseDependencies`, `Scanner`
- Produces: `phantomPackagesScanner: Scanner` (id `'phantom-packages'`)

**Dependencies:** Task 8
**Files:** `shared/src/scanners/phantomPackages.ts`, `shared/src/scanners/phantomPackages.test.ts`, `fixtures/phantom-deps/`
**Size:** S
**Owner:** me

## Task 10: Fixture apps and eval script

**Description:** Build a small set of deliberately flawed apps with a labeled answer key, plus a script that reports precision and recall per scanner. This is the measurement tool for every later detection task and the source of real numbers for the README.

**Acceptance criteria:**
- [ ] 4 fixtures exist: Next.js with an exposed service key, Express with missing auth and SQL string concatenation, Flask with debug mode and a hardcoded secret, and one clean app
- [ ] `fixtures/expected.json` lists expected `ruleId`s per fixture and is validated against a schema
- [ ] `pnpm eval` prints a per-scanner precision/recall table and exits non-zero if the clean fixture produces any finding of `medium` or higher

**Verification:**
- [ ] `pnpm eval` — table prints, clean fixture has 0 findings of medium or higher
- [ ] Typecheck/lint passes
- [ ] Manual check: delete one planted flaw's expected entry and confirm the eval reports it as a false positive

**Interfaces:**
- Consumes: `SCANNERS`, `Scanner`, `Finding`
- Produces: `pnpm eval` script, `fixtures/expected.json` schema `{ [fixture: string]: { expected: string[] } }`

**Dependencies:** Tasks 6, 8, 9
**Files:** `fixtures/nextjs-exposed-key/`, `fixtures/express-no-auth/`, `fixtures/flask-debug/`, `fixtures/clean-app/` (modify), `fixtures/expected.json`, `scripts/eval.ts`
**Size:** M
**Owner:** me

## Task 11: Semgrep runner

**Description:** Run Semgrep with local rules as a subprocess and map its JSON output to findings. This is the engine for pattern-based checks; the rules themselves come next.

**Acceptance criteria:**
- [ ] A trivial test rule triggers on a planted file with the correct file and line
- [ ] A missing `semgrep` binary produces a clear scan failure message
- [ ] The subprocess is killed after 120 seconds and runs with `--metrics=off`

**Verification:**
- [ ] `pnpm --filter @auditor/shared test semgrep` — rule hit, missing binary, and timeout tests pass
- [ ] Typecheck/lint passes
- [ ] Manual check: run `semgrep --version` in the worker environment

**Interfaces:**
- Consumes: `Scanner`, `ScanContext`
- Produces: `semgrepScanner: Scanner` (id `'semgrep'`); rule metadata convention `metadata: { severity, fix }` in each rule YAML

**Dependencies:** Tasks 2, 5
**Files:** `shared/src/scanners/semgrep.ts`, `shared/src/scanners/semgrep.test.ts`, `rules/test-rule.yml`
**Size:** S
**Owner:** me

## Task 12: AI-mistake rule pack v1

**Description:** Write five Semgrep rules for mistakes AI-generated code commonly makes, each with a plain-English message and fix text, and tune them against the eval fixtures.

**Acceptance criteria:**
- [ ] Rules cover: secret key in a client-exposed env var (`NEXT_PUBLIC_`/`VITE_`), CORS wildcard with credentials, SQL built from string concatenation with request input, framework debug mode left on, and JWT decoded without verification
- [ ] Each rule has one positive and one negative test case
- [ ] `pnpm eval` shows at least 80% recall on rule-pack fixtures and 0 findings from the clean fixture

**Verification:**
- [ ] `semgrep --test rules/` — all rule tests pass
- [ ] `pnpm eval` — recall and clean-fixture criteria met
- [ ] Manual check: read each rule's message and confirm a beginner could understand it

**Interfaces:**
- Consumes: `semgrepScanner`, rule metadata convention
- Produces: `rules/*.yml` with ids `ai.client-exposed-secret`, `ai.cors-wildcard-credentials`, `ai.sql-concat`, `ai.debug-enabled`, `ai.jwt-no-verify`

**Dependencies:** Tasks 10, 11
**Files:** `rules/client-exposed-secret.yml`, `rules/cors-wildcard-credentials.yml`, `rules/sql-concat.yml`, `rules/debug-enabled.yml`, `rules/jwt-no-verify.yml`, `rules/tests/`
**Size:** M
**Owner:** pair

### Checkpoint 2: Detection works and is measured
`pnpm eval` shows planted flaws found across secrets, dependencies, phantom packages, and rules, with 0 false positives on the clean fixture. Record the numbers; they go in the README.

---

## Phase 3: LLM layer (explain, then reason about logic)

## Task 13: Plain-English explanation and fix

**Description:** For each finding, call the Anthropic API with the finding and a short code snippet, and store a beginner-friendly explanation and a fix suggestion. Secrets are redacted before anything is sent.

**Acceptance criteria:**
- [ ] The top 20 findings by severity get `explanation` and `fix` populated as structured JSON
- [ ] If the API call fails or times out, the scan still completes using the rule's static text
- [ ] A test proves no unredacted secret value appears in any prompt sent to the API

**Verification:**
- [ ] `pnpm --filter @auditor/shared test explain` — mocked API tests for success, failure, and redaction pass
- [ ] Typecheck/lint passes
- [ ] Manual check: view a report and judge whether the explanation makes sense to a non-expert

**Interfaces:**
- Consumes: `Finding`, `redact`, env `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL`
- Produces: `explainFindings(findings: Finding[], ctx: ScanContext): Promise<Finding[]>`

**Dependencies:** Task 12
**Files:** `shared/src/llm/explain.ts`, `shared/src/llm/explain.test.ts`, `shared/src/llm/client.ts`
**Size:** M
**Owner:** pair

## Task 14: LLM cost guard

**Description:** Add a per-scan token budget, a cache keyed on rule plus snippet hash, and a global daily spending cap so a public deployment cannot run up a surprise bill.

**Acceptance criteria:**
- [ ] A scan stops making LLM calls once its token budget is exhausted and falls back to static text
- [ ] An identical (ruleId, snippet) pair is served from cache on the second request
- [ ] When the daily cap is reached, all scans still complete without LLM output

**Verification:**
- [ ] `pnpm --filter @auditor/shared test budget` — budget, cache, and cap tests pass
- [ ] Typecheck/lint passes
- [ ] Manual check: set a tiny cap in env and confirm scans still finish

**Interfaces:**
- Consumes: `explainFindings`
- Produces: `class LlmBudget { canSpend(tokens: number): boolean; record(tokens: number): void }`, `cachedComplete(key: string, fn): Promise<string>`

**Dependencies:** Task 13
**Files:** `shared/src/llm/budget.ts`, `shared/src/llm/cache.ts`, `shared/src/llm/budget.test.ts`
**Size:** S
**Owner:** me

## Task 15: LLM access-control reviewer

**Description:** Pick API route handlers (Next.js `route.ts`, Express routers, Flask routes), ask the model whether each verifies who the caller is and whether the requested resource belongs to them, and report likely broken-authorization and IDOR issues. This is the logic-level check that pattern scanners cannot do.

**Acceptance criteria:**
- [ ] The `express-no-auth` fixture's unprotected invoice endpoint is reported as `high`
- [ ] The clean fixture produces no finding with confidence of 0.7 or above
- [ ] At most 15 files are reviewed per scan, within the token budget

**Verification:**
- [ ] `pnpm --filter @auditor/shared test authz` — mocked-model tests for picker and parser pass
- [ ] `pnpm eval` — authz recall on fixtures reported, clean fixture still clean
- [ ] Manual check: run once against the real model and read the reasoning for sanity

**Interfaces:**
- Consumes: `LlmBudget`, `cachedComplete`, `Scanner`
- Produces: `authzReviewer: Scanner` (id `'llm-authz'`), `pickRouteHandlers(dir): string[]`

**Dependencies:** Tasks 10, 14
**Files:** `shared/src/scanners/authz.ts`, `shared/src/scanners/pickRouteHandlers.ts`, `shared/src/scanners/authz.test.ts`, `fixtures/express-no-auth/` (modify)
**Size:** M
**Owner:** pair

### Checkpoint 3: LLM layer is useful and affordable
Reports include plain-English explanations. `pnpm eval` shows authz detection on the fixtures with a clean fixture still clean. Average LLM cost per scan is measured and recorded (target: a few cents).

---

## Phase 4: Live-site checks (ownership first)

## Task 16: Domain ownership verification

**Description:** Before any live site is scanned, the user must prove they control it. This is the safety gate that keeps the tool from becoming an attack tool.

**Acceptance criteria:**
- [ ] Requesting verification returns a random token and instructions to host it at `/.well-known/auditor-verify.txt`
- [ ] `checkVerification` passes only when the file content matches the token, and tokens expire after 24 hours
- [ ] Unverified domains cannot create a site scan (403)

**Verification:**
- [ ] `pnpm --filter @auditor/web test verify` — local test server for pass, mismatch, and expiry
- [ ] Typecheck/lint passes
- [ ] Manual check: verify a real domain you own

**Interfaces:**
- Consumes: DB client
- Produces: table `domain_verifications`, `createVerification(domain): Promise<{ token: string }>`, `checkVerification(domain): Promise<boolean>`, routes `POST /api/verify` and `POST /api/verify/check`

**Dependencies:** Task 7
**Files:** `shared/src/db/schema.ts` (modify), `shared/src/verify.ts`, `shared/src/verify.test.ts`, `web/app/api/verify/route.ts`, `web/app/api/verify/check/route.ts`
**Size:** M
**Owner:** me

## Task 17: Passive live-site scanner

**Description:** Add a site scan type that makes a small, fixed set of polite requests and reports missing security headers, insecure cookies, and exposed sensitive files. No fuzzing and no payloads, so it only observes.

**Acceptance criteria:**
- [ ] Against a local misconfigured test server, it reports missing CSP/HSTS/`X-Content-Type-Options`, cookies without `Secure`/`HttpOnly`, and a reachable `/.env` or `/.git/config`
- [ ] It refuses any domain that is not verified
- [ ] It never sends more than 15 requests per scan, at most 1 per second, with a User-Agent that identifies the tool

**Verification:**
- [ ] `pnpm --filter @auditor/shared test live` — request-count, rate, and finding tests pass
- [ ] Typecheck/lint passes
- [ ] Manual check: scan your own verified site and compare against a header-checking tool

**Interfaces:**
- Consumes: `checkVerification`, `Scanner`
- Produces: `liveScanner: Scanner` (id `'live'`), `scans.kind: 'repo' | 'site'` column, form on the home page for site scans

**Dependencies:** Task 16
**Files:** `shared/src/scanners/live.ts`, `shared/src/scanners/live.test.ts`, `shared/src/db/schema.ts` (modify), `web/app/page.tsx` (modify)
**Size:** M
**Owner:** me

### Checkpoint 4: Both scan types work
A repo scan and a verified-site scan each produce a report. An unverified site scan is refused. All tests, lint, and typecheck are green.

---

## Phase 5: Make it safe, live, and showable

## Task 18: GitHub login and scan history

**Description:** Add GitHub sign-in so users can see past scans and so site scans are tied to an account.

**Acceptance criteria:**
- [ ] Signing in with GitHub works and shows the user's name
- [ ] Scans created while signed in appear in `/dashboard`; site scans require sign-in
- [ ] Site-scan reports are visible only to their owner (others get 404)

**Verification:**
- [x] `pnpm --filter @auditor/web test auth` — authorization tests pass
- [x] Typecheck/lint passes
- [ ] Manual check: sign in, scan, and confirm a second account cannot open the report

**Interfaces:**
- Consumes: `createScan`, `scans.kind`
- Produces: `scans.userId` column, page `/dashboard`, `getSessionUser()`

**Dependencies:** Tasks 7, 17
**Files:** `web/auth.ts`, `web/app/dashboard/page.tsx`, `shared/src/db/schema.ts` (modify), `web/app/api/scans/route.ts` (modify)
**Size:** M
**Owner:** me

## Task 19: Abuse controls and scanner sandboxing

**Description:** Harden the public deployment: rate limits, hard timeouts, and scrubbed environments for scanner subprocesses, since the repos being scanned are untrusted.

**Acceptance criteria:**
- [ ] The 6th anonymous scan from one IP within an hour returns 429
- [ ] Scanner subprocesses cannot see `ANTHROPIC_API_KEY` or `DATABASE_URL` in their environment (tested)
- [ ] A scan exceeding 5 minutes is marked `failed` and its temp directory is cleaned

**Verification:**
- [ ] `pnpm test` — rate limit, env scrubbing, and timeout tests pass
- [ ] Typecheck/lint passes
- [ ] Manual check: run a scan inside the container as a non-root user

**Interfaces:**
- Consumes: `runScan`, `semgrepScanner`, `secretsScanner`
- Produces: `rateLimit(key: string): boolean`, `spawnScrubbed(cmd, args, opts)`

**Dependencies:** Tasks 11, 15, 17
**Files:** `web/lib/rateLimit.ts`, `worker/src/spawnScrubbed.ts`, `worker/src/runScan.ts` (modify), tests
**Size:** M
**Owner:** me

## Task 20: Containerize and deploy

**Description:** Package the web app and worker as containers (worker image includes gitleaks and semgrep) and deploy with managed Postgres.

**Acceptance criteria:**
- [ ] `docker compose up` starts the full stack locally and a scan completes end to end
- [ ] A public URL is live and completes a real scan
- [ ] No secrets are committed; all configuration comes from environment variables listed in `.env.example`

**Verification:**
- [ ] `docker compose up --build` then submit a scan — status reaches `done`
- [ ] Typecheck/lint passes
- [ ] Manual check: run a scan from the public URL on a phone

**Interfaces:**
- Consumes: all prior tasks
- Produces: `web/Dockerfile`, `worker/Dockerfile`, `.env.example`, a production URL

**Dependencies:** Task 19
**Files:** `web/Dockerfile`, `worker/Dockerfile`, `docker-compose.yml` (modify), `.env.example`
**Size:** M
**Owner:** me

## Task 21: README, architecture diagram, and demo

**Description:** Turn the project into something a recruiter or customer understands in two minutes, using the real numbers from `pnpm eval`.

**Acceptance criteria:**
- [ ] README includes the problem, a Mermaid architecture diagram, the eval results table with actual numbers, the auditor's own security model, and honest limitations
- [ ] A 90-second demo video is recorded and linked
- [ ] Aggregate stats (e.g. "scanned N public repos, found X with exposed keys") are published without naming repos or exposing any secret

**Verification:**
- [ ] Manual check: a friend not in tech understands what it does from the README's first paragraph
- [ ] Manual check: every number in the README matches current `pnpm eval` output
- [ ] Markdown renders correctly on GitHub

**Interfaces:**
- Consumes: eval output, production URL
- Produces: `README.md`, `docs/architecture.md`, demo link

**Dependencies:** Task 20
**Files:** `README.md`, `docs/architecture.md`
**Size:** S
**Owner:** me

### Final checkpoint: Ship
Production URL live, all tests green, eval numbers recorded, README and demo done, and the first 5 outreach messages to founders are sent.

---

## Parallelizable

After Task 4 (the `Scanner` contract and registry exist), these are independent and can be built concurrently or handed to an agent:
- Tasks 6, 8, 11 (secrets, dependencies, Semgrep runner) share no code
- Task 7 (UI) can proceed alongside any scanner
- Task 9 follows Task 8's `parseDependencies`
- Phase 4 (Tasks 16–17) is independent of Phase 3 (Tasks 13–15) once Task 7 is done

Define first: the `Finding`, `Scanner`, and `ScanContext` types (Task 2) and the rule metadata convention (Task 11).

## Risks

| Risk | Impact | Mitigation |
|---|---|---|
| Untrusted repo contents harm the worker (zip bombs, path traversal, malicious files) | Server compromise | Tarball only, never execute repo code, size and file limits, traversal checks (Task 5), scrubbed subprocess env (Task 19) |
| Live scanning misused against sites the user doesn't own | Legal and reputational harm | Mandatory ownership verification, passive-only requests, request cap and rate limit (Tasks 16–17) |
| Too many false positives destroy trust | Users ignore the tool | Eval harness with clean fixture gate (Task 10), confidence threshold for LLM findings (Task 15) |
| LLM cost spikes on a public site | Surprise bill | Token budgets, cache, daily cap (Task 14) |
| Secrets sent to the LLM | Privacy breach | Redact before prompting, with a test proving it (Tasks 6, 13) |
| Scope creep (MCP scanner, auto-fix PRs, billing) | Never ships | Explicit non-goals below; revisit after launch |

## Open Questions / Assumptions

**Assumptions (labeled because no spec or stack was given):**
- **Stack:** Next.js + TypeScript, Node worker, Postgres with pg-boss, Drizzle ORM, Vitest. Chosen to keep one language across the project. Swap if you prefer Python/FastAPI for the worker; the task boundaries stay the same.
- **Languages scanned in v1:** JavaScript/TypeScript and Python repos only.
- **Public GitHub repos only** in v1; private repo access (GitHub App) is out of scope.
- **Free tiers and your own API key** cover hosting and LLM costs during the MVP.
- **Scanners installed as CLIs:** gitleaks and semgrep are available in the worker container.

**Non-goals (v1):** auto-generated fix PRs, billing and payments, MCP/agent-tool scanning, private repos, languages beyond JS/TS/Python, active exploitation or fuzzing of live sites.

**Open questions for you:**
1. Do you want to keep the TypeScript stack, or use Python for the worker?
2. Which host do you want for deployment (Fly.io, Railway, or a VPS)?

## Spec coverage

| Requirement | Task(s) |
|---|---|
| Paste a public repo URL and get a report | 3, 4, 5, 7 |
| Find exposed secrets | 6 |
| Find vulnerable dependencies | 8 |
| Find hallucinated (nonexistent) packages | 9 |
| Find common AI-code mistake patterns | 11, 12 |
| Find broken access control with LLM review | 14, 15 |
| Plain-English explanation and fix per finding | 13 |
| Live-site check with ownership proof | 16, 17 |
| Accounts and scan history | 18 |
| Safe against abuse and untrusted code | 5, 19 |
| Measured accuracy | 10 |
| Deployed, documented, demoable | 20, 21 |
