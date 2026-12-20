# notetaker

## 0.2.4

### Patch Changes

- 9ae92e9: Close the cycle-guard hole in PUT /notes (upsert): updating an existing note via upsert can no longer make it a child of
  itself or of any of its own descendants (422). Fresh inserts and valid reparents are unaffected.

## 0.2.3

### Patch Changes

- 8f4e2b1: Reject parent-child cycles on note create/update: a note can no longer be made a child of itself or of any of its own
  descendants (422 with a clear error). Valid reparenting, subtree moves, and detach (parentId null) are unaffected.

## 0.2.2

### Patch Changes

- Add reorganize scenario: 13-check user journey covering reparenting, explicit
  detach, subtree moves, and self-parent rejection. Also documents the gap that
  cycle attempts (A → B → A) are currently accepted at the storage layer.

## 0.2.1

### Patch Changes

- Fix: `GET /members` is now scoped to the requesting tenant via a
  `teams.tenant_id` link (migration `0004_team_tenant_link.sql`). `POST
  /register` links a team to its tenant when the team name matches a tenant
  slug; scenario/harness cleanup deletes auth tables in FK order.

## 0.2.0

### Minor Changes

- Add simple-auth registration: `POST /register` creates (or dedupes) a user in a
  team, with names normalized to lowercase alphanumerics. Backed by new
  `teams`/`team_members` tables (migration `0003_auth.sql`); `GET /members` now
  serves registered team members instead of note authors.

## 0.1.0

### Minor Changes

- Tenant identity is now a server-verified API key (`x-api-key`) resolved to a `tenantId`, replacing the
  self-declared `x-tenant` header. Keys are issued out-of-band with `bun run provision` and stored only as
  sha-256 hashes; tenant slugs are validated to `[a-z0-9-]`. RLS is parked as future hardening in
  `docs/future_deployment_plan.md`.

## 0.0.3

### Patch Changes

- Add note zod schemas, design doc, VS Code format/lint settings, and stricter type-aware oxlint rules.

## 0.0.2

### Patch Changes

- Add versioning tooling, agent skills, and initial source schemas
