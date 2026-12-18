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
- Storage - PostgreSQL hosted on Supabase
- Framework - Hono (v5)
- Schema - zod (v4)
- Endpoints - see Endpoints below
- Scope - backend-only REST service
- Package builder - bun

## Decisions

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
    - `noteIdParamsSchema` (route params)
    - `noteUpdateSchema` covers add/change/remove parent via `parentId`:
      - a uuid sets it
      - `null` removes it
      - absent leaves it unchanged.
  - TeamMember
    - `teamMemberSchema` (the stored/returned member shape)
- Multitenancy: `tenantId` is never accepted from clients;
  - it is resolved from auth context and injected server-side.
  - `parentId` must reference an existing note in the same tenant (enforced at storage).

### Endpoints (draft, mapped to goals)

- `POST /notes` — create
- `PUT /notes` — upsert (id present = update, absent = create)
- `PATCH /notes/:id` — partial update incl. hierarchy changes (`parentId`)
- `DELETE /notes/:id` — delete
- `POST /notes/:id/duplicate` — duplicate
- `GET /notes/:id` — find via id
- `GET /notes` — find many via date/tags/search, paginated (`limit`, `offset`);
  - last note via sort + limit 1
- `GET /notes?author=...` — find via author (query support TBD in schema)
- `GET /members` — find all team members (teamMemberSchema)

### Scope

- Backend-only REST service. No frontend in this repo (see `docs/future_frontend_plan.md`).
- Auth resolves tenant identity; endpoints enforce single-tenant access.
  - For this demo, Auth is a stretch goal;
  - a team of reviewers can simply enter in their names for uniqueness.
  - Names will be normalized: to lowercase, spaces removed, special characters removed.

### Deployment (Vercel + Supabase)

- Vercel has no first-party database: Vercel Postgres was retired (existing DBs moved to Neon, Dec 2024). New projects
  connect to external Postgres, so Supabase hosts the database and Vercel hosts the app.
- Connection: transaction-mode shared pooler (the only supported shape for serverless; direct connections are IPv6-only
  and session mode suits long-lived backends, not functions).
  - URL shape: `postgresql://postgres.[PROJECT-REF]:[PASSWORD]@[POOLER-HOST]:6543/postgres`
  - Copy from Supabase Dashboard → Connect → **Transaction pooler**; do not hand-compose the pooler host.
- Driver settings for serverless (most connection failures come down to these three):
  - `prepare: false` — prepared statements are unsupported in transaction mode.
  - App-side pool size ~1 per warm instance; raise only on evidence of queuing.
  - `sslmode=require` (use `verify-full` + root cert if MITM protection is ever needed).
- Environment variables on the Vercel project:
  - `DATABASE_URL` — the transaction-pooler connection string above (secret; set in Vercel project settings, never
    committed).
  - Optional: `SUPABASE_PROJECT_REF` / dashboard URL for operational references; no anon/service keys are needed because
    the backend talks raw SQL over TCP, not through Supabase's REST/auth layer.
  - Alternatively, link the Supabase↔Vercel integration, which injects connection strings automatically (their
    edge-runtime templates append `?workaround=supabase-pooler.vercel`).
- Migrations run outside the request path: apply schema changes via `supabase db push` / SQL migrations in-repo, not at
  deploy time from serverless code.
- Local dev connects to the same Supabase database over the session pooler (port 5432) when on an IPv4-only network, or
  direct connection on IPv6; both support prepared statements and cursors.

### Toolchain

- Package builder - bun (1.4); Node >= 24; runtime deps today: `hono` ^5, `zod` ^4. Planned: Postgres driver for
  Supabase — Postgres.js (`postgres`) per Supabase's serverless guidance (`prepare: false`, see Deployment above). Not
  installed yet; added when the storage layer lands.
- Deployment target: Vercel.
- Versions via changesets (`bun run bump:patch|minor|major|manual`); Conventional Commits enforced by lefthook.
- Formatting/linting: oxfmt + oxlint (line width 120), rumdl for markdown; PROMPTS.md excluded from formatting.
- Editor: `.vscode/settings.json` formats + lints md/ts on save via the `oxc.oxc-vscode` extension.
