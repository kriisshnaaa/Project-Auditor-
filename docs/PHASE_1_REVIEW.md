# Phase 1 retrospective — 2026-12-19
Before closing Phase 1, review the existing gates rather than assume completion.
- Removed unsupported Vitest config; inspect installed framework docs/types first.
- pg-boss exports its transaction interface as Db; verify integration interfaces against installed declarations.
- Docker/psql unavailable; native PostgreSQL and SQL catalog queries were used. Docker smoke test remains pending.
- Earlier native PostgreSQL startup needed bundled symlinks and disabled Unix sockets; use loopback-only disposable DB for tests.
- Next dev server lock: start/stop one service per integration run, keep cleanup traps.
- Duplicate workers: atomic queued claim. Orphan rows: insert scan and pg-boss job in one transaction.
- Worker crash/lease recovery, total scan deadline, scanner isolation remain pending; do not expose public deployment yet.
- At review start, actual scanners, safe repository fetch, status API/UI and planted-secret report E2E were outstanding; all are now functionally verified.
- Future gates: write real behavior tests first, use fixture inputs and real services where safe, run targeted and full phase regressions, preserve logs and checkpoint. No fabricated service/eval results.
## Continuation findings
- Gitleaks latest release was resolved through GitHub's API, checksum verified; pinned test version v8.30.1. Tool dependency is explicit, not simulated.
- Real public Gitleaks source contains unsupported archive entry; reject safely rather than relax extraction guard. A purpose-built public synthetic fixture returned 16 redacted findings.
- Tests now include 57 passing checks with real CLI configured. Real public scan and report and local synthetic persistence tests complement mocked boundary tests.
- Browser wrapper exists but actual executable absent; preflight the executable before launching browser tests. Standard browser download returned a 403. Keep browser interaction and Docker verification distinct from validated API/SSR and native database checks.
- Production browser revealed the pre-hydration submission issue; regression test added and button safely disabled until hydrated. Full check 58/58 and actual browser scan passed. Test deployment-like builds early; browser executable can be provisioned separately from project dependencies.
- Phase 1 functional gate closed; Docker and hosted CI checks stay open, as do production hardening tasks.
