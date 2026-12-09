# WealthySecret

Planning spec: `../WealthySecret_PRD_v1.3.pdf`. Compressed brief + rules: `CLAUDE.md`.

## Run
```bash
npm install
npm test            # all tests (embedded Postgres, no Docker needed)
npm run typecheck
cp .env.example .env && npm run dev:api   # API on :3001, embedded Postgres in memory
npm run dev:web                            # web on :3000 (needs the API running)
```
Set `PGLITE_DIR=.pglite` to persist local data, or `DATABASE_URL` for real Postgres (Supabase, ap-south-1).

## Layout
- `packages/domain` – pure rules: money (bigint paise), state machines, product gate, ledger, webhook checks, roles, disclosures, calculators.
- `packages/db` – SQL migrations + repository. Postgres enforces: append-only hash-chained audit log, append-only balanced ledger, immutable provider events, unique webhook ids, 1% plan cannot launch without legal opinion, dual-control approvals.
- `apps/web` – Next.js customer site: home, calculators, disclosures. No business logic: calculators call the API through the `/api/*` proxy (`API_URL`, server-side only). Picture credits in `apps/web/assets/credits.json` and the footer.
- `apps/api` – Fastify REST: `/health`, `/webhooks/payments/:provider` (signed, replay-safe), `/calculators/:type`.

No live money: only a sandbox payment adapter exists, and it is refused in production.
