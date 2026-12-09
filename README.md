# WealthySecret

Planning spec: `../WealthySecret_PRD_v1.3.pdf`. Compressed brief + rules: `CLAUDE.md`.

## Run
```bash
npm install
npm test            # all tests (embedded Postgres, no Docker needed)
npm run typecheck
npm run dev:web    # site + API on :3000 (API runs in-process at /api, embedded Postgres)
npm run dev:api    # optional: API alone on :3001
```
Set `PGLITE_DIR=.pglite` to persist local data, or `DATABASE_URL` for real Postgres (Supabase, ap-south-1).

## Layout
- `packages/domain` – pure rules: money (bigint paise), state machines, product gate, ledger, webhook checks, roles, disclosures, calculators.
- `packages/db` – SQL migrations + repository. Postgres enforces: append-only hash-chained audit log, append-only balanced ledger, immutable provider events, unique webhook ids, 1% plan cannot launch without legal opinion, dual-control approvals.
- `apps/web` – Next.js customer site: home, calculators, disclosures. No business logic: `app/api/[[...path]]/route.ts` runs the Fastify API in-process at `/api/*`. Picture credits in `apps/web/assets/credits.json` and the footer.
- `apps/api` – Fastify REST: `/health`, `/webhooks/payments/:provider` (signed, replay-safe), `/calculators/:type`.

## Deploy (Vercel)
One Vercel project, Next.js, with the API inside it as one function.
1. Import the repo on Vercel. Set **Root Directory** to `apps/web`. Leave the rest at the defaults; `apps/web/vercel.json` sets the build command and region (`icn1`, Seoul, next to the current Supabase database; use `bom1` with a Mumbai database).
2. Set `DATABASE_URL` for Production and Preview. With Supabase, use the **Transaction pooler** string (Connect → port 6543, IPv4), with the password filled in and `?sslmode=require` added. The direct connection is IPv6-only and won't connect from Vercel. Give Preview its own project or branch, because every build runs migrations. Migration `0003` turns on RLS and revokes the `anon`/`authenticated` grants, so Supabase's public Data API can't reach any table; the API connects as the owner.
3. Do not set `WEBHOOK_SECRET_PAYMENTS_SANDBOX` on Vercel: Vercel runs with `NODE_ENV=production`, and the API refuses the sandbox provider there.
4. Deploy. `npm run vercel-build` applies pending migrations (`packages/db/migrations`), then runs `next build --webpack`. A production build fails if `DATABASE_URL` is missing.

Builds use webpack, not Turbopack: the workspace packages import `.ts` files through NodeNext `.js` specifiers, and only webpack's `extensionAlias` maps those.

No live money: only a sandbox payment adapter exists, and it is refused in production.
