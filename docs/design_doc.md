# Notetaker Design

## Goals

- used and shared among several small teams
  - multitenant
- users need to have a place to capture and work with their notes
  - create
  - upsert
  - delete
  - duplicate
  - hierarchy
    - add parent
    - remove parent
    - change parent
    - add child
    - remove child
  - find via id
  - find many via date
  - find last
  - find via author
  - find all team members
  - search notes via text

## Particulars

- Language - Typescript
- Storage - local PostgreSQL (Supabase hosting is a future phase, see `docs/future_deployment_plan.md`)
- Framework - Hono (v5)
- Schema - zod (v4)
- Endpoints - see Endpoints below
- Scope - backend-only REST service
- Package builder - bun

## Decisions

### Deliverable

- A **runnable REST service** plus a **README**. That is the bar for this phase.
- "Runnable" means: clone, `bun install`, set `DATABASE_URL`, apply the schema, `bun run dev` — and the endpoints work.

### Why Hono

- Portable runtime: one codebase runs on Bun locally (dev) and on Vercel serverless (Node/Edge) in production.
- Express-style routing with full TypeScript inference of route params and handler inputs/outputs.
- Zod integration: validate request body/query/params against `src/schemas/` via `@hono/zod-validator` (or a thin
  middleware over `zod.parse`) before handlers run; handlers work in `z.input`/`z.infer` types throughout.
- Lightweight fit: this is a backend-only REST service, so NestJS's DI/decorators/module ceremony buys nothing, and
  plain Express lacks end-to-end typing and a clean serverless story.

### Schema layer (zod v4)

- Source of truth lives in `src/schemas/note.ts` (+ `index.ts` barrel export).
- Schemas defined:
  - Notes
    - `noteSchema` (the stored/returned note shape)
    - `noteCreateSchema` (POST)
    - `noteUpsertSchema` (PUT)
    - `noteUpdateSchema` (PATCH)
    - `noteListQuerySchema` (GET list filters/pagination)
    - `noteChildrenQuerySchema` (children endpoint pagination: `limit`, `offset`)
    - `noteIdParamsSchema` (route params)
    - `noteUpdateSchema` covers add/change/remove parent via `parentId`:
      - a uuid sets it
      - `null` removes it
      - absent leaves it unchanged.
  - TeamMember
    - `teamMemberSchema` (the stored/returned member shape)
- Multitenancy: `tenantId` is never accepted from clients;
  - it is resolved from the `x-api-key` credential (server-verified, see "Scope") and injected server-side.
  - `parentId` must reference an existing note in the same tenant (enforced at storage).

### Endpoints (draft, mapped to goals)

- `POST /notes` — create
- `PUT /notes` — upsert (id present = update, absent = create)
- `PATCH /notes/:id` — partial update incl. hierarchy changes (`parentId`)
- `DELETE /notes/:id` — delete
- `POST /notes/:id/duplicate` — duplicate
- `GET /notes/:id` — find via id
- `GET /notes/:id/children` — direct children of a note (404 if the note does not exist); same rows as
  `GET /notes?parentId=:id`, paginated (`limit`, `offset`)
- `GET /notes` — find many via date/tags/search, paginated (`limit`, `offset`);
  - last note via sort + limit 1
- `GET /notes?author=...` — find via author (query support TBD in schema)
- `GET /members` — find all team members (teamMemberSchema)

### Scope

- Backend-only REST service. No frontend in this repo (see `docs/future_frontend_plan.md`).
- Auth: tenant identity is a **server-verified credential**, not a self-declared header.
  - A tenant's API key is issued out-of-band (`bun run provision -- <slug>`); only its sha-256 hash is stored
    (`api_keys`, migration `0002_api_keys.sql`). Plaintext is never persisted.
  - Requests carry the key as `x-api-key`; `src/lib/auth.ts` resolves `tenantId` from the matched hash and everything
    else is rejected with 401. A request can never name or create its own tenant.
  - `x-author` remains a plain header for the demo identity (who wrote a note), not for tenant resolution.
  - Names will be normalized: to lowercase, spaces removed, special characters removed.

### Storage (local PostgreSQL now; Supabase later)

- This phase targets **local PostgreSQL** (dev machines run Postgres 18 via Homebrew). Other relational databases could
  work later, but PostgreSQL is the requirement for now.
- Driver: Postgres.js (`postgres`), parameterized queries only, no ORM.
- Connection comes from a single env var, `DATABASE_URL` — swapping to hosted Postgres later is a config change, not a
  code change.
- Schema lives in `supabase/migrations/` (SQL, applied out-of-band — `scripts/ensure-db.ts` on first start, `psql` via
  `bun run db:apply` manually, never from the request path). Migrations are idempotent and applied in filename order.
  The directory name is forward-looking: when Supabase hosting is picked up, `supabase db push` applies the same files.
  See `docs/future_deployment_plan.md`.
- SSL is required when `DATABASE_URL` points at a hosted database, and off for local Postgres: the driver options follow
  the connection string's `sslmode` (`require`/`verify-full` → SSL on; absent/`disable` → SSL off).

### Deployment — future phase

- Deploying to Vercel + Supabase is **deferred**. The research for it (pooler shapes, driver settings, env vars) is
  parked in `docs/future_deployment_plan.md` so it is not lost.
- Current deployment target: none — the service runs locally. `vercel.json` and `api/index.ts` exist so the Vercel path
  is wired but unexercised; treat them as scaffolding for the future phase, not verified infrastructure.

### Toolchain

- Package builder - bun (1.4); Node >= 24; runtime deps today: `hono` ^5, `zod` ^4, `postgres` ^4 (Postgres.js),
  `@hono/zod-validator`.
- Deployment target: none yet (local only) — see "Deployment — future phase" above.
- Versions via changesets (`bun run bump:patch|minor|major|manual`); Conventional Commits enforced by lefthook.
- Formatting/linting: oxfmt + oxlint (line width 120), rumdl for markdown; PROMPTS.md excluded from formatting.
- Editor: `.vscode/settings.json` formats + lints md/ts on save via the `oxc.oxc-vscode` extension.
