# Private report lifecycle
Scope: owner-only administration of existing reports and jobs; no extension of scanner targets, GitHub acquisition, external crawling, exploitation, or scanner rules.
- [x] Versioned migration; owner-bound review labels, queued/running cancellation and terminal deletion. Atomic status and ownership checks, metadata exclusion, cancellation-aware writes and worker process termination.
- [x] Bounded same-origin API; persisted finding review controls, search and severity/review filtering, truthful status and deletion confirmation. Keep original evidence immutable and distinguish user-reviewed labels from verified fixes.
- [ ] Tests for cross-account denial, cancellation/claim race, late writes, report deletion, metadata protection, child termination and UI; full regression, local smoke, native production CI and verified checkpoint.
