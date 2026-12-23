# Defensive audit workflow implementation plan

**Goal:** Improve usefulness of the two existing audit pipelines with offline report ingestion, actionable configuration guidance and usable private reports.
**Architecture:** Preserve the Next.js / shared / PostgreSQL / worker boundaries. Imported reports are separate terminal site records, normalized from user-provided JSON, and never create network or worker jobs. Existing reports and scanner contracts remain compatible.
**Tech stack:** Existing TypeScript, React, Drizzle, PGlite and Vitest. No new services or paid dependencies.

## Scope and feasibility
- [x] 1. Offline ZAP report import: reuse existing bounded normalizer; bind import to an existing completed, owner-owned site review; preserve source provenance even for empty imports; API with bounded upload, explicit consent, same-origin and quota; integrated upload form and report view. Tests: invalid/oversized input, wrong origin and owner, malformed/cross-site data, zero alerts, redaction, quota and no queue.
- [x] 2. Homepage configuration guidance: provide static remediation for the six existing configuration checks and a certificate expiry reminder from the existing verified TLS connection. No additional live requests or discovery. Test guidance on the shared analyzer and ensure existing scanner result behavior.
- [x] 3. Reporting productivity: printable report (browser Save as PDF), historical aggregate comparison of two completed reports with the same target/type/source; avoid implying absence of a finding is proof of remediation. Cover unauthorized and incompatible comparison, filter metadata, empty results and partial reports.
- [x] 4. Verification: targeted red/green tests; full lint/typecheck/test/build; production localhost smoke; review diff, update documentation and checkpoint GitHub after applicable CI.

## Boundaries
External active DAST, arbitrary crawling/probing and target reconnaissance are excluded. Existing bounded homepage review and isolated fixture remain unchanged. Imported data is user-supplied and not evidence of permission or independently verified execution. Production OAuth, real owned target and hosting require separate real-service verification. Do not claim a completed deployment without evidence.

## Review focus
Reject cross-account IDs, unbounded uploads and arbitrary target URLs; never retain raw imported payloads, cookies, credentials or query values. Report labels must distinguish imported alerts from first-party scans, including empty imports. Preserve repository worker isolation and private report access. Comparisons must avoid false 'fixed' claims and print must exclude interactive controls.

## Local verification
Red/green tests for upload, owner-scoped persistence, report rendering, remediation, certificate reminder, comparison and print controls. Full regression run: 198 passed, 16 environment-specific skips; the two subsequently added certificate tests are included in a fresh targeted run (8/8). Latest lint/typecheck and production build passed. Standalone localhost smoke: home/dashboard/sample 200 and anonymous POSTs to both scan routes and import 401. Native production HTTP import acceptance is in hosted CI. Browser print dialog and actual authorized website/OAuth not manually exercised.

Hosted verification: all four jobs passed in run 51333911617; main fast-forwarded to commit 1424e74a0213dca765add6d2548a2bef32999913, whose tree exactly matched local 738e77d. External real-service and manual print checks remain outside the verified release gate.
