# Owner measurement review
Scope: bounded offline aggregate evidence supplied by a website owner for up to 20 numbered pages. No URLs beyond existing report origin, no crawling, target discovery, live requests, probing, JavaScript execution, raw credentials, fingerprinting, or attack testing. Fixed review rules provide configuration and maintenance reminders rather than vulnerability/severity claims.
- [x] Define strict v2 snapshot input and automatically derive page coverage and remediation, keeping unknown and not applicable distinct.
- [x] Connect existing owned configuration import transaction, report source identification, coverage UI, upload template and PDF/history; distinguish v1 owner declarations from v2 evidence.
- [ ] Test malformed/off-origin/private cases, coverage, source comparison, route and report rendering; full regression, build, hosted disposable production smoke, checkpoint.
