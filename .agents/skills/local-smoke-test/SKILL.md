---
name: local-smoke-test
description: End-to-end verification of the notetaker local stack (Postgres bootstrap + HTTP API). Use after changing supabase/migrations, src/lib/db.ts, src/lib/store.ts, src/server.ts, or run_me_local.sh, or when asked whether the local app/database is working or initialized correctly. Do not hand-roll curl-based smoke tests.
---

# Local smoke test

## What it is

`scripts/smoke-test.ts`, run via `bun run smoke`. It boots the real app
(`src/server.ts`) against the real database on a random port, exercises the API
surface over HTTP, then removes everything it created. Exit code 0 = all checks
passed, 1 = at least one failure.

## Requirements

- A reachable PostgreSQL, named by `DATABASE_URL` (from `.env.local` — Bun loads
  it automatically — or the environment).
- Nothing else: the script first runs `scripts/ensure-db.ts`, the same
  idempotent bootstrap `run_me_local.sh` uses, so a missing database or schema
  is created before the checks run.

## What it covers

1. health + DB connectivity
2. auth gate — missing and unknown `x-api-key` are rejected (401); tenants and keys are provisioned via SQL the same way `bun run provision` does
3. note create (parent + child), get by id, patch
4. parent rules — self-parent and cross-tenant parent are rejected (422)
5. duplicate, list, search filter, author filter (name normalization), tag filter, date-window filter (`from`/`to`),
   find last (`limit=1` on `created_at desc`), members view
6. hierarchy — children via `parentId` filter and `GET /notes/:id/children`, change parent, remove parent via
   `parentId: null`
7. upsert — update by id, create without id
8. tenant isolation — another tenant sees no notes and gets 404 on another's id and another's children
9. delete — children detach, the note is gone, deleting again 404s
10. auto-cleanup verification — no `smoke-%` tenants remain

## Cleanup guarantee

Each run provisions throwaway tenants `smoke-a-<timestamp>` / `smoke-b-<timestamp>`
with their own API keys, then deletes their notes and tenants in a `finally`
block (api_keys cascade with the tenants), so cleanup happens even when checks
fail or the run crashes mid-way. Real tenants are never touched.

## When to run it

- After any change to the schema/migrations, `src/lib/db.ts`, `src/lib/store.ts`,
  `src/server.ts`, `src/schemas/note.ts`, or `run_me_local.sh`.
- Before committing local-run changes, or whenever someone asks whether the local
  stack works or the database initialized properly.

## Reading the output

Each check prints `ok` or `FAIL` (with a detail on failure); the summary line
reads `N/N checks passed`. When a check fails, fix the cause and rerun — adjust
the check itself only when the check is wrong, and say so in the commit.