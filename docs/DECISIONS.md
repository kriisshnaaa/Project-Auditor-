# Decision log
- 2026-12-19: Clean restart at user's request; preserve source plan intact.
- Keep TypeScript throughout as proposed. Next.js/React presentation layer separate from services, shared data contracts and worker. CSS variables and components are replaceable; API is independent.
- Prefer free API and static fallback; defer choosing provider until Phase 3 and check current terms. No credentials required for initial scaffold. Deployment provider not chosen.
- Move safety controls needed for live-site ownership and scanner isolation earlier than final hardening where necessary. No public launch until authorization, SSRF and isolation gates pass.
