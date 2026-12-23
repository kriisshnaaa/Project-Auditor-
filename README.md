# AI App Security Auditor
A private workspace for reviewing repository reports and ownership-verified HTTPS homepage configuration. Offline owner configuration and ZAP report imports are supported. **Local acceptance is separate from validated production hosting. External active scanning and arbitrary external crawling are excluded.**
## Development
Requires Node 24 and pnpm 11.25.0. Flask authorization analysis also requires a Linux worker with system Python 3 at `/usr/bin/python3`; if it is missing or parsing fails, the report shows incomplete coverage.
```sh
pnpm install
pnpm --filter @auditor/web dev
# http://localhost:3000 (sign-in configuration required)
pnpm check
```
Follow MASTER_PLAN.md; docs/CLAUDE_PLAN.md preserves requirements, docs/TEST_LOG.md tracks verification, and docs/DECISIONS.md records choices.
## UI separation
The Next.js app renders pages with replaceable components/UI tokens. The shared package is for contracts, scanners and data services, and the worker handles scan execution. No visual component may import scanner code or direct database access; future API client adapters own transport and polling, so redesigns can be tested separately.

## Database and queue development
When a local Docker installation is available, create an ignored root `.env` from `.env.example`, choose a unique development password and run `docker compose up -d db`. The first boot initializes the scan schema. Export the matching `DATABASE_URL` into the terminal environment before `pnpm dev` (Next.js and the worker both inherit it). The database port is bound to loopback only (5433).
Install Gitleaks v8.30.1 from its official release and verify the published checksum. Set GITLEAKS_PATH to the absolute executable path (or put it in the fixed system binary path). If missing, scans fail safely rather than reporting a false clean result.

The initial SQL migration is applied by the container only on a fresh volume. Do not delete a data volume merely to retry a migration; later schema changes require explicit versioned migrations.
The default development tests run against PGlite with no external credentials. To verify the same persistence suite against native PostgreSQL, set `AUDITOR_TEST_DATABASE_URL` to a **disposable empty database** and run `pnpm --filter @auditor/shared test queries`. Never use a production database for tests.

The submission endpoint is available at `POST /api/scans` with a JSON body containing `repoUrl`. It atomically creates a queued scan and a pg-boss job. The worker downloads public repo archives without running code, bounds compressed/expanded sizes and file count, rejects symlinks and traversal, and removes temporary files. It runs Gitleaks with a trusted config and scrubbed environment. The worker also checks exact npm lockfile and pinned Python requirements versions using OSV (public endpoint, no API key). It skips unresolved/private or custom-registry dependencies when identifiable; at most 100 version queries per scan, four concurrent, five seconds each. Failed checks and caps appear as informational coverage findings. Current limitations: no full package-manager resolution, recursive Python includes, arbitrary manifests, or CVSS score mapping; fixed versions are advisory-reported candidates, not tested upgrades. Only package names and exact versions are sent, never source code. Opt into the live OSV test with TEST_REAL_OSV=1; network failure is reported rather than a false clean result. The report UI shows statuses and redacted secret findings, plus ordinary dependency evidence. Run real scanner tests with GITLEAKS_PATH set; otherwise the real CLI integration test is skipped. Do not publicly deploy until authorization, abuse, isolation, and runtime hardening gates pass.


## Detection evaluation
Install Semgrep 1.190.0 in a dedicated Python virtual environment and set SEMGREP_PATH to its absolute executable path. The worker copies bounded supported source files into a temporary scan root, runs only five trusted local rules with telemetry disabled, maps findings without storing matched source, and cleans up. Package registry checks are bounded and do not install packages; missing and recently published packages are signals, not proof of malicious intent.
Run the reproducible evaluation and rule tests:
```sh
pnpm eval:gate
semgrep --test --config rules rules/tests
```
Set GITLEAKS_PATH and SEMGREP_PATH before evaluation. The benchmark uses six synthetic fixtures, real local Gitleaks and Semgrep, a captured OSV response snapshot and controlled registry outcomes, and deterministic mock access-control classification. Live OSV and registry tests are separate (TEST_REAL_OSV=1, TEST_REAL_REGISTRY=1). Test values are generated in temporary directories from inert templates.
| Scanner | True positives | False positives | False negatives | Precision | Recall |
|---|---:|---:|---:|---:|---:|
| Secrets | 2 | 0 | 0 | 100% | 100% |
| OSV dependencies | 16 | 0 | 0 | 100% | 100% |
| Phantom packages | 1 | 0 | 0 | 100% | 100% |
| Semgrep | 5 | 0 | 0 | 100% | 100% |
| Access-control (mock AI) | 3 | 0 | 0 | 100% | 100% |

Units are unique rule IDs per fixture; numbers are measured on this small controlled benchmark, not general accuracy. Clean fixture: zero findings. Rules intentionally target specific JavaScript/TypeScript, Python and environment-file patterns; aliasing, dataflow across files, complex SQL construction and authorization logic may be missed. Findings are review signals, not confirmed exploits.

## Optional AI explanations and authorization triage (development only)

By default the worker uses static guidance and makes **no AI requests**. Before opting in, confirm that your Groq account and model are available on the intended free plan. Set `AUDITOR_AI_ENABLED=1` and `GROQ_API_KEY` in the worker's environment (do not commit keys). T13 sends only trusted finding-category text, never repository source, raw evidence, or repository identity. Model suggestions are labeled and supplement the original guidance. The access-control reviewer runs local analysis even without AI. It flags narrow direct-return patterns: Express inline GET handlers using a single-ID ORM lookup, Next.js App Router `[id]` GET handlers destructuring awaited route params and performing a single-ID ORM lookup, and Flask GET/default route handlers using `Model.query.get(id)` followed by `jsonify(item.to_dict())`. The Flask parser uses Python AST only, isolated with a timeout and bounded output; it never imports or executes the downloaded source. Global middleware, indirect handlers, other query patterns, aliases and cross-file authorization are not verified. An absence of findings therefore does not imply secure authorization. Optional AI classification receives fixed structural facts, not source, and can raise a qualified medium signal to high when its validated verdict agrees.

Fresh database volumes apply `0002_llm.sql` automatically. For an existing development database, back it up and apply the versioned migration **once**, without deleting the volume:

```sh
docker compose exec -T db psql -v ON_ERROR_STOP=1 -U auditor -d auditor < shared/migrations/0002_llm.sql
```

Both caps must be reserved atomically in PostgreSQL before each uncached request: `AUDITOR_AI_SCAN_TOKEN_CAP` (maximum 12000) and `AUDITOR_AI_DAILY_TOKEN_CAP` (maximum 50000, UTC day). Set either to 0 to prevent new requests. Repeated trusted prompts use a SHA-256-keyed structured response cache; failed or invalid responses are not cached. Reservations conservatively estimate input and reserve max completion tokens; attempts are never refunded. These are local token reservation ceilings, not a guaranteed provider invoice cap or exact provider usage. Missing tables, unavailable budget store, exhausted caps or API failure fall back to static guidance. Hosted AI inference and multi-connection native database testing remain pending.

## Domain ownership foundation (Task 16)
The internal verification service issues a random 256-bit token for an exact DNS hostname and trusted account ID. Host the token at `https://<domain>/.well-known/auditor-verify.txt`; its SHA-256 hash is stored for 24 hours using database time. A check always fetches the current proof, rejects stale/rotated challenges and does not authorize another account or subdomain. No proof body is persisted. Verification routes now require a trusted GitHub session and same-origin mutation; unauthenticated requests return 401. Site scan submissions remain disabled (403). Rate and egress hardening and a real owned-domain proof test are still required before public launch.

The proof client permits only public DNS names, checks every resolved A/AAAA result, connects directly to a validated IP while preserving the hostname for TLS and the Host header, uses GET on HTTPS/443, refuses redirects, and caps DNS and request time, response headers and body. It never scans arbitrary URLs or follows user-supplied redirects. Network-level egress isolation remains a deployment requirement. Do not use third-party domains for verification testing without ownership/authorization.

Fresh Docker volumes apply `0003_domain_verifications.sql` automatically. Existing development databases must be backed up and migrated once:
```sh
docker compose exec -T db psql -v ON_ERROR_STOP=1 -U auditor -d auditor < shared/migrations/0003_domain_verifications.sql
```

## Verified homepage review

From the signed-in dashboard, enter the exact HTTPS homepage URL or hostname, publish the ownership challenge at the displayed URL, confirm written permission and approve the exact root path `/`. Select **Review homepage security headers**. The API checks the owner-bound, unexpired, unrevoked grant and fresh proof, resolves only public IPs and pins the proof and one HTTPS HEAD request to the same validated address. No redirects, additional paths, response bodies, cookies, or raw headers are retained. The report checks CSP, HSTS, nosniff, anti-framing headers and cookie flags if present in the homepage response. Findings include static remediation guidance and a certificate renewal reminder when the existing TLS connection exposes an expiry within 30 days. The report is saved transactionally in the private history. A failed or non-2xx HEAD is an incomplete report, not a clean result. This limited review is not full DAST or a guarantee of security. The older internal scanner and crawler are not reachable from the application.

### Import authorized ZAP reports (offline)

Open a completed website review in your private workspace. Choose **Import ZAP report**, select a traditional JSON export (up to 1 MiB), and confirm you have permission to retain it. The importer accepts a single matching HTTPS origin, stores only supported normalized alert summaries and static remediation hints, and discards uploaded payloads, evidence, query values and raw URLs. Unsupported categories are disclosed. Every import creates a separate private, terminal report including an explicit imported-source marker, even if the export has no alerts. The import does not run ZAP, make requests to the website or enqueue a job. Reports are user-supplied and do not independently prove scan execution, permission or completeness.

### Owner-supplied multi-page configuration review

Open the completed homepage report and use **Page configuration checklist**. Record up to 20 pages, identified by page number rather than URL. For each of ten configuration and operational controls, choose owner-confirmed, needs review, not checked or not applicable; unknown is the default. Confirm permission and save. The authenticated endpoint accepts only the exact target origin and fixed evidence fields, applies the same import quotas, and stores a separate terminal private report. It provides per-page and aggregate coverage counts and actionable review reminders, not an automated vulnerability classification or security score. It sends no requests to any website and saves no raw URLs, cookies, or credentials. Use the original homepage report to create another configuration snapshot. Compare only same-source reports and remember that coverage may differ.

### Automated offline review of owner-supplied measurements (version 2)

From a completed owned homepage report, use **Import owner measurement snapshot** and download its JSON template. Duplicate the page object for up to 20 ordinal pages. Enter only owner-supplied aggregate observations: booleans for policy review/enforcement, certificate days remaining at the time of observation, counts of insecure resources, and total/covered counts for cookie policy, sensitive form transport, applicable resource integrity, and dependency/script/link review coverage. Use null for unknown; do not include paths, URLs, raw headers, cookie values, credentials, scripts or page content.

The existing authenticated configuration endpoint validates the exact origin, fixed fields and bounded counts, then evaluates 12 review criteria and saves a terminal private report. Review items are informational. A criterion met means only that the submitted evidence satisfied that limited criterion; an empty applicable inventory is not applicable, unknown is not clean, and completed review coverage does not prove security. Certificate age is interpreted from the submitted snapshot, not independently refreshed. No external request, target discovery, source execution, TLS probe or vulnerability validation occurs. Manual version 1 checklist reports and version 2 measurement reports remain distinct sources for comparison. Both support private history and browser print/PDF.

### Report productivity

The dashboard allows comparison of two completed reports from the same target and source. The severity counts may change because of coverage, tool settings or false positives; a decrease is not confirmation of a repair. Open a saved terminal report and select **Print / Save as PDF** to use your browser's print dialog. The print layout hides navigation and import controls. No additional PDF server or paid dependency is needed.

### Static website discovery (internal)
The crawler requires a matching fresh domain proof and a trusted, explicitly approved path list (including the root). It follows discovered same-origin navigation links only when the exact path is approved; up to five page attempts, depth two, at least one second between requests, and 128 KiB per HTML response. It uses the existing Python 3 runtime and standard-library HTMLParser, not a browser: scripts are not executed, forms are counted but not submitted, queries and redirects are not requested, and pages with a base URL are not followed. Only aggregate coverage counts are returned. It is not wired to public submissions or ZAP yet; the approved path list must be supplied by the authenticated authorization layer, not a self-asserted client header.

### DAST benchmark preparation (development only)
`fixtures/dast-lab/` contains a disposable loopback-only test fixture, deliberately paired vulnerable/corrected SQL and output-encoding endpoints, and an OWASP ZAP Automation Framework lab plan. The fixture uses only synthetic read-only in-memory SQLite data and is never deployed with web or worker. The plan has a fixed loopback origin and four fixed seed requests, with only the SQL injection and reflected-XSS rules enabled. The lab report scorer expects both planted signals and no false positives on corrected routes; it rejects malformed or out-of-lab results. Plan configuration comes from the official ZAP Automation Framework documentation. It has not been executed with ZAP in this workspace (runtime unavailable). Actual engine execution requires an isolated disposable network and hard request/time bounds; plan settings alone are not an egress or resource boundary. No public active scanning endpoint is enabled.

## Task 18: GitHub sign-in and scan ownership
Migration `0004_scan_ownership.sql` adds the scan kind and account owner while preserving existing repository reports as unowned. Site rows require an owner and cannot be claimed by the existing repository worker. Owner-scoped storage queries return private reports only to the matching trusted account and provide bounded scan history; web report routes expose only the matching signed-in owner’s reports; legacy anonymous rows remain stored but are not exposed. Internal account identifiers do not appear in report DTOs. GitHub OAuth, trusted sessions and dashboard are implemented. Active website jobs are still disabled pending isolation and scope-grant enforcement. Never take account identity from request-supplied headers or JSON.
Fresh Docker volumes apply migration 0004 automatically. Back up existing databases and apply it once before starting the updated application:
```sh
docker compose exec -T db psql -v ON_ERROR_STOP=1 -U auditor -d auditor < shared/migrations/0004_scan_ownership.sql
```

Fresh volumes also apply migration 0005. For existing databases, apply after 0004:

```sh
docker compose exec -T db psql -v ON_ERROR_STOP=1 -U auditor -d auditor < shared/migrations/0005_auth.sql
```

Register a GitHub OAuth app with callback `<AUDITOR_APP_ORIGIN>/api/auth/github/callback`. Configure the server-only `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` and canonical `AUDITOR_APP_ORIGIN` in your ignored environment. Production requires HTTPS; local development can use `http://localhost:3000`. The OAuth flow uses browser-bound single-use state, PKCE, and a seven-day opaque session with server-side revocation. No GitHub access token is stored and no repository access scope is requested. Repository submissions and report reads require an authenticated owner in both development and production. Legacy unowned reports are not exposed through the web application. Real sign-in and second-account isolation still require an OAuth app and native PostgreSQL. Do not publish the service before T19 deployment safeguards pass.

## Native PostgreSQL CI and repository submission quotas
The `native-db` GitHub Actions job starts a fresh disposable Compose database, applies all numbered migrations, inspects tables, executes multi-pool token budget, session, ownership, quota and transactional queue tests, then removes its temporary volume. For local reproduction use a **fresh disposable** Compose database and explicitly set `AUDITOR_NATIVE_TEST_DATABASE_URL` before running `pnpm --filter @auditor/shared test native-postgres`. Never point that test at production data.

Repository submissions now reserve an hourly quota in PostgreSQL before creating a queue job: 10 per signed-in account and 60 total across all principals (the internal legacy anonymous quota is retained but not exposed through web submissions). A denied principal reservation rolls back the global reservation. Windows start on the first accepted attempt; a database failure refuses the submission. Failed enqueue attempts still consume quota. Anonymous requests share one bucket by default, so arbitrary forwarded HTTP headers cannot bypass the limit. An isolated, non-bypassable reverse proxy that strips and overwrites `x-auditor-client-ip` may explicitly enable `AUDITOR_TRUST_PROXY_IP=1`; otherwise leave it disabled. The web application no longer permits anonymous submissions, including in development. Production proxy enforcement and other endpoint limits still require verification. Repository worker supervision supplies a hard 290-second deadline and defensive cleanup.

Existing databases must apply the following migration once after 0005 (back up first):
```sh
docker compose exec -T db psql -v ON_ERROR_STOP=1 -U auditor -d auditor < shared/migrations/0006_rate_limits.sql
```

## Repository scan execution deadline
The queue worker now claims a repository job and runs the trusted scan coordinator in a separate POSIX process group. The supervising worker enforces a 290-second execution limit (below the queue's 300-second expiry), terminates the group on timeout or shutdown, removes the job-owned temporary directory, then persists the terminal outcome. Existing partial findings remain stored. The coordinator receives only selected service configuration; scanner binaries and trusted parsing helpers have separate scrubbed environments. Semgrep is kept in the supervisor's process group and a fatal tool timeout/output limit terminates that scan group. Linux/container or WSL is required for the supervised worker; native Windows execution fails closed.

The process-group deadline is not a full security sandbox: it does not prevent a compromised tool from creating a new session, does not guarantee cleanup if the supervising worker itself is killed, and cannot guarantee a terminal database update during a database outage. The hosted integration suite exercises the deadline against native PostgreSQL and runs harmless fixture subprocess/credential tests inside a read-only, network-disabled, non-root container. Production network enforcement and worker crash recovery remain required. No site scanner jobs are activated.

### Repository scanner host requirements

The worker requires a non-root Linux host with a working fixed `/usr/bin/unshare` user/network namespace launcher; startup probes a separate network namespace and fails closed if unavailable. Gitleaks, Semgrep and the Flask AST parser run without the host network namespace inside the coordinator, with bounded output and scrubbed credentials. The trusted coordinator still needs database and approved external repository/registry access. Namespace separation is not a filesystem sandbox, does not isolate Unix sockets, and does not establish a production egress allowlist. Do not grant privileged container mode or disable host security to make this work. Production deployment remains gated on an appropriate isolation boundary.

Temporary repository jobs now use a private per-UID root in the worker temporary directory. Each job directory records its parent worker PID in its name. Startup and periodic cleanup remove only aged (at least ten minutes) private directories from dead PIDs, skipping symlinks, unrelated paths and live or indeterminate PIDs. Use a private non-shared worker temporary filesystem per PID namespace; PID reuse can delay reclamation. Earlier workspace names are not automatically migrated or deleted.

### Website scope authorization and lab testing

Sign in and open the dashboard. Create a proof challenge for the exact hostname, ask the owner to publish it at the indicated HTTPS URL, enter the exact approved paths and confirm that you have written permission. A scope record expires no later than one hour after creation, can be revoked using its ID, and is invalidated when ownership proof is rotated, removed or expires. Domain proof is technical evidence of control, not a substitute for written permission. Scope recording does not submit a scan; use the separate homepage review button for the bounded header assessment. Active execution remains isolated to the lab. Existing Compose databases require migration 0007 to be applied before using this feature (do not remove existing database volumes).

The dedicated GitHub Actions lab job runs the fixed disposable fixture in a container with no external network and runs ZAP in the same isolated network namespace. It has no target inputs or credentials. Only aggregate synthetic fixture evaluation counts are retained. Runtime success depends on the hosted check; the lab is not a production active scanning service.

## Production packaging (revised scope)

Integrated live active scanning was removed from the project scope. The isolated ZAP fixture test remains available separately. Repository scans, owner-bound authorization records and verified homepage reviews are supported. Production web submissions require sign-in; reports are readable only by the owning account, including denial of legacy anonymous reports. Development now enforces the same authentication and ownership boundary. Website proof issuance, scope creation and homepage reviews share the existing account/global quota.

The production web image uses the Next standalone output, excludes local environment and credential files from the build context, runs as a non-root user and is exposed on loopback through the opt-in Compose web profile. Set `POSTGRES_PASSWORD`, `AUDITOR_WEB_DATABASE_URL` (database host `db:5432` on the Compose network), `AUDITOR_APP_ORIGIN` (canonical HTTPS origin), `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` in local ignored configuration or runtime secret storage. Do not pass real secrets as Docker build arguments. On a disposable fresh database, run `docker compose --profile web up -d --build --wait db web`; the web listener is on 127.0.0.1:3000 and must be behind a properly secured HTTPS reverse proxy before external access. The CI production-web job uses synthetic signed-in sessions, actual PostgreSQL, queue submission, report access denial and static asset verification without contacting OAuth or scanning any target.

The worker must run separately as a dedicated non-root Linux service on a host that supports its mandatory network namespace probe. `deploy/auditor-worker.service` is an example service unit, not an installed or verified production deployment. Install the pinned scanner tools and frozen Node dependencies on the host; configure the worker-only database connection in a restricted environment file. Do not grant privileged Docker mode or weaken namespace restrictions. The web profile does not by itself process scans. Full production worker isolation and egress rules, real OAuth configuration, hosting setup, and external service verification are still required.


### Railway preparation (private preview only)

Do not enable public access until the production security and integration gates pass.
Railway can host the web service and a new dedicated PostgreSQL database; worker
namespace support and the full production isolation boundary must be verified
separately. No hosting has been provisioned by this project.

1. Add a fresh PostgreSQL service (name it `Postgres`) and the repository as a
   separate web service, using the repository root.
2. In the web service variables set `RAILWAY_DOCKERFILE_PATH=Dockerfile.web`
   and reference the private database URL with `DATABASE_URL=${{Postgres.DATABASE_URL}}`.
   Configure `AUDITOR_APP_ORIGIN`, `GITHUB_CLIENT_ID`, and
   `GITHUB_CLIENT_SECRET` as private runtime settings for the intended HTTPS origin.
3. Set the pre-deploy command to `node shared/src/db/migrate.ts`.
   It applies numbered migrations in a single transaction, serializes simultaneous
   deployments with a database lock, and checks migration checksums before changes.
   A failed migration exits nonzero and stops deployment. No credentials are printed.
4. Keep the web service private until OAuth, the external owner boundary, worker
   containment, and full production integration are verified. Keep the database
   private; do not enable public database TCP access just to connect a worker.
   Do not remove the worker's mandatory namespace probe.

The migration runner is for an empty dedicated database or a database previously
initialized by that runner. Compose's existing init scripts remain unchanged.
Do not use the runner to adopt an existing Compose/production database with no
migration ledger; back up the database and reconcile its schema separately.
Never edit previously applied SQL files. Add new, sequential, transactional SQL
migrations without internal transaction control statements.

Railway references: [Dockerfile path](https://docs.railway.com/builds/dockerfiles),
[pre-deploy migrations](https://docs.railway.com/deployments/pre-deploy-command).


## Local Windows / VS Code acceptance (no Railway)
Use the VS Code WSL extension for the Linux-specific worker and a dedicated local PostgreSQL database. The web interface itself can run on Windows or WSL. Install the pinned Node and pnpm versions, use a fresh dedicated database and provide the root ignored `.env` from `.env.example`. Do not share OAuth secrets in chat or Git.
- Use a GitHub OAuth app configured for `http://localhost:3000` and the callback `http://localhost:3000/api/auth/github/callback` in **development**. Do not use the HTTP origin for an ordinary production deployment.
- The web process listens on loopback by default. In VS Code's terminal, explicitly load the root `.env` before starting the web package (the two workspace processes do not automatically share root env files). From the repository root, use `node --env-file=.env --run dev:web` to load the ignored root configuration and start the loopback web interface. Run with a configured database and OAuth app; missing sign-in settings are explained in the workspace. Existing database migration instructions above apply; the ledger runner is for a fresh dedicated database or a database it initialized, not an untracked Compose schema.
- The Linux worker's existing fail-closed host isolation requirements are unchanged. Windows-native execution is not supported for that worker. Do not bypass the isolation probe.
- Verify private login, owner report visibility, logout, failure states and UI in your own local environment before claiming real-service acceptance. Use the isolated fixture or owner-approved evidence for review tests. No deployment or real provider credential is required to run the automated test suite.

### Private report management

Completed and failed reports can be searched by finding title and filtered by severity or review status. Review labels (open, marked resolved, user-reviewed false positive, accepted risk) are private owner annotations, not evidence of successful remediation. The original finding evidence and severity are not changed. Printing a filtered report includes the visible finding count. Completed and failed reports may be permanently deleted, including their findings, after confirmation.

Queued repository jobs can be cancelled before a worker claims them. Running repository jobs expose a cancellation request and remain running until the supervisor terminates the process group and finishes cleanup, or recovery records a failure. Cancellation does not expand scan scope. Existing database installations must apply migration 0008 before starting this version; use the migration runner only with a dedicated ledger-managed database. For an older Compose database, back up and apply the pending migrations through the existing schema upgrade process; do not delete a database volume to upgrade.

### Workspace privacy and account controls

Sign-in challenge creation has a database-backed global limit of 120 initiations per ten minutes, independent of audit quotas. The shared limit deliberately fails closed if the database is unavailable and may temporarily limit legitimate logins under sustained abuse; production ingress rate limiting is still required. It does not request broader GitHub OAuth permissions.

The signed-in workspace supports **Sign out all devices**, which revokes existing Auditor sessions for that account (not GitHub sessions), and **Revoke all website access**, which removes its ownership proofs and linked authorizations without deleting existing reports. Both require a same-origin authenticated request and explicit confirmation in the UI. A request already in progress is not forcibly interrupted; the existing proof/grant checks at report persistence still apply.

The app sends frame, referrer, MIME-sniffing, permissions and partial CSP protections. Private pages and API routes are marked non-cacheable and noindex. Configure production TLS/HSTS and a stronger deployment-specific CSP separately; the partial CSP is not a full script policy. Recent report filters operate on the existing most recent 50 entries; owner review progress is not a vulnerability or security score.
