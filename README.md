# Notetaker

## Design Decisions

### Database, deployment, hosting

I started with vercel/supabase with the thought that I needed to provide a working url. But the deliverable is a link to
my GitHub repo: <https://github.com/isaackehle/notetaker>. So I pivoted, noting how I would deploy this as a future
deployment, working PoC. For now, the assumption is to have a working Postgresql server on the local machine.

## Local development

Run the whole app locally — no Vercel, no Supabase:

```sh
./run_me_local
```

Requirements: [Bun](https://bun.sh) and a local PostgreSQL. `DATABASE_URL` is required; put it in `.env.local` (e.g.
`DATABASE_URL=postgresql://localhost:5432/notetaker`) — Bun loads that file automatically. First start is
self-bootstrapping: `scripts/ensure-db.ts` creates the database and applies `supabase/migrations/0001_init.sql` when the
schema is missing (manual alternative: `bun run db:apply`). The server listens on `PORT` (default 3000); if the port is
already taken, `run_me_local` leaves the running server alone and points you at it.

### Smoke test

`bun run smoke` verifies the local stack end to end: it boots the real app against the real database on a random port,
checks health, auth, note CRUD, parent rules, hierarchy (children listing, change/remove parent), duplicates, filters
(search, author, tag, date window), find last, tenant isolation, and delete semantics, then deletes every tenant and
note it created — no test data is left behind. Run it after any change to the schema, `src/lib/`, or `src/server.ts`.
The `local-smoke-test` skill in `.agents/skills/` documents it for agents.
