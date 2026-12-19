# AI App Security Auditor
A work-in-progress application to review public GitHub repositories and (later) ownership-verified sites for security issues. **Not a functional scanner yet.**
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
