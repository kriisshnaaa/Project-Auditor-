# Owner measurement review
Scope: bounded offline aggregate evidence supplied by a website owner for up to 20 numbered pages. No URLs beyond existing report origin, no crawling, target discovery, live requests, probing, JavaScript execution, raw credentials, fingerprinting, or attack testing. Fixed review rules provide configuration and maintenance reminders rather than vulnerability/severity claims.
- [x] Define strict v2 snapshot input and automatically derive page coverage and remediation, keeping unknown and not applicable distinct.
- [x] Connect existing owned configuration import transaction, report source identification, coverage UI, upload template and PDF/history; distinguish v1 owner declarations from v2 evidence.
- [x] Test malformed/off-origin/private cases, coverage, source comparison, route and report rendering; full regression, build, hosted disposable production smoke, checkpoint.

## Verification
- Focused schema, database, report rendering and comparison tests green. Full pnpm check: 219 passed; 16 environment-specific skips; lint, typecheck and build succeeded.
- Local standalone smoke: three public pages 200, four anonymous submission endpoints 401.
- Hosted CI run 51351872136: all four jobs passed, including PostgreSQL-backed production v2 import, private retrieval, template/report rendering and prior route contracts. Tested runtime tree 2296aaeb3a9c09f4f02912905eddc6642ad3c753 promoted to main at fd206fd472279c58ce5706f48d73475c0b8016b9.
- This bounded release is complete. Actual credentials, interactive browser upload/print and owned-domain acceptance are not independently verified here. No external crawler, live active scanner or target request added.
