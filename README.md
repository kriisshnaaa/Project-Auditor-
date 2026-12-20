# AI App Security Auditor
A work-in-progress application to review public GitHub repositories and (later) ownership-verified sites for security issues. **Development MVP: public repository secret, dependency vulnerability, missing/recent package and five static rule checks are implemented; not ready for public deployment.**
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
Set GITLEAKS_PATH and SEMGREP_PATH before evaluation. The benchmark uses six synthetic fixtures, real local Gitleaks and Semgrep, a captured OSV response snapshot and controlled registry outcomes. Live OSV and registry tests are separate (TEST_REAL_OSV=1, TEST_REAL_REGISTRY=1). Test values are generated in temporary directories from inert templates.
| Scanner | True positives | False positives | False negatives | Precision | Recall |
|---|---:|---:|---:|---:|---:|
| Secrets | 2 | 0 | 0 | 100% | 100% |
| OSV dependencies | 16 | 0 | 0 | 100% | 100% |
| Phantom packages | 1 | 0 | 0 | 100% | 100% |
| Semgrep | 5 | 0 | 0 | 100% | 100% |

Units are unique rule IDs per fixture; numbers are measured on this small controlled benchmark, not general accuracy. Clean fixture: zero findings. Rules intentionally target specific JavaScript/TypeScript, Python and environment-file patterns; aliasing, dataflow across files, complex SQL construction and authorization logic may be missed. Findings are review signals, not confirmed exploits.
