# Future Deployment Plan — parked (Vercel + Supabase)

**Status: parked, not active.** The current deliverable is a runnable REST service against **local PostgreSQL** (see
`docs/design_doc.md`). This file preserves the Supabase/Vercel research from 2026-12-18 so it is not lost when hosting
is picked up.

Nothing here is deployed or verified. `vercel.json` and `api/index.ts` in the repo are unexercised scaffolding.

---

## Why this shape was researched

- Vercel has no first-party database: Vercel Postgres was retired (existing DBs moved to Neon, Dec 2024). New projects
  connect to external Postgres, so Supabase hosts the database and Vercel hosts the app.

## Connection

- Transaction-mode shared pooler (the only supported shape for serverless; direct connections are IPv6-only and session
  mode suits long-lived backends, not functions).
  - URL shape: `postgresql://postgres.[PROJECT-REF]:[PASSWORD]@[POOLER-HOST]:6543/postgres`
  - Copy from Supabase Dashboard → Connect → **Transaction pooler**; do not hand-compose the pooler host.

## Driver settings for serverless (most connection failures come down to these three)

- `prepare: false` — prepared statements are unsupported in transaction mode. **(Already set in `src/lib/db.ts`
  regardless of host.)**
- App-side pool size ~1 per warm instance; raise only on evidence of queuing. **(Already `max: 1`.)**
- `sslmode=require` (use `verify-full` + root cert if MITM protection is ever needed). **(Already handled:
  `src/lib/db.ts` follows the connection string's `sslmode` — require/verify-full turns SSL on, absent/disable leaves it
  off for local Postgres.)**

## Row-Level Security (RLS) — future hardening

Tenancy is enforced today at the query layer: every store query filters by `tenant_id` resolved from the verified
`x-api-key`. That is correct but single-layer — a future bug in one query could leak across tenants. When hosting is
picked up, add Postgres RLS as defense-in-depth:

- `alter table notes enable row level security;` with a policy comparing `tenant_id` to a per-request setting
  (`set local app.tenant_id = ...` inside each transaction, or a JWT claim when Supabase Auth lands).
- Same for `api_keys` (or keep it service-role-only, since only the server reads it).
- Keep the query-layer filter too — RLS is a second layer, not a replacement (see the supabase-postgres-best-practices
  RLS rules in `.agents/skills/`).

## Environment variables on the Vercel project

- `DATABASE_URL` — the transaction-pooler connection string above (secret; set in Vercel project settings, never
  committed).
- Optional: `SUPABASE_PROJECT_REF` / dashboard URL for operational references; no anon/service keys are needed because
  the backend talks raw SQL over TCP, not through Supabase's REST/auth layer.
- Alternatively, link the Supabase↔Vercel integration, which injects connection strings automatically (their
  edge-runtime templates append `?workaround=supabase-pooler.vercel`).

## Migrations

- Run outside the request path: apply schema changes via `supabase db push` / SQL migrations in-repo, not at deploy time
  from serverless code. The migration files already live in `supabase/migrations/`.

## Local dev against hosted Supabase (when it lands)

- Connect over the session pooler (port 5432) when on an IPv4-only network, or direct connection on IPv6; both support
  prepared statements and cursors.

---

## Known state in the repo as of parking

- `src/lib/db.ts` — single `DATABASE_URL`, `prepare: false`, `max: 1`, `ssl: "require"`.
- `api/index.ts` — Vercel serverless entry (exports the Hono app; Web-standard fetch contract).
- `vercel.json` — `vercel-bun` runtime for `api/index.ts`, bun install/build commands. Not verified against a real
  Vercel project.
- Supabase CLI is installed locally (v3.6.0); two existing projects belong to another app ("Conference Scheduler") — a
  dedicated notetaker project would be created fresh.

## If this is ever picked up

1. Make the SSL option conditional on the host (local Postgres has no SSL; Supabase pooler requires it).
2. Create the Supabase project, copy the transaction-pooler URL into Vercel env, and run a real deploy.
3. `supabase db push` the migration files to the new project.
4. Verify `/health` and one CRUD round trip against the hosted database.
