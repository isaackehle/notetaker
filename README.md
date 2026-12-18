# Notetaker

See [docs/design_doc.md](docs/design_doc.md) for goals, API surface, schema, and implementation details.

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
self-bootstrapping: `scripts/ensure-db.ts` creates the database and applies every file in `supabase/migrations/`
(idempotent; manual alternative: `bun run db:apply`). The server listens on `PORT` (default 3000); if the port is
already taken, `run_me_local` leaves the running server alone and points you at it.

### Tenant identity

Tenant identity is a server-verified credential, not a self-declared header. Issue a key out-of-band:

```sh
bun run provision -- my-team "reviewer demo"
```

It creates the tenant (if new), prints the API key once, and stores only its sha-256 hash. Send the key on every request
as `x-api-key`; the server resolves `tenantId` from the matched key and rejects anything else with 401. Reviewers still
enter their own name via the `x-author` header (demo identity for notes/members).

### Smoke test

`bun run smoke` verifies the local stack end to end: it boots the real app against the real database on a random port,
provisions throwaway tenants with their own API keys, then checks health, the auth gate (missing/unknown key → 401),
note CRUD, parent rules, hierarchy (children listing, change/remove parent), duplicates, filters (search, author, tag,
date window), find last, tenant isolation, and delete semantics, then deletes every tenant and note it created — no test
data is left behind. Run it after any change to the schema, `src/lib/`, or `src/server.ts`. The `local-smoke-test` skill
in `.agents/skills/` documents it for agents.
