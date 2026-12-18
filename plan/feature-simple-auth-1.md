---
goal: Implement simple auth method for user registration and team association
version: 1.0
date_created: 2026-12-18
last_updated: 2026-12-18
owner: Notetaker Team
status: "Implemented"
tags: ["feature", "auth", "users", "teams"]
---

# Introduction

![Status: Implemented](https://img.shields.io/badge/status-Implemented-brightgreen)

This plan implements the simple auth method for the Notetaker REST service, allowing users to register with a team name
and personal name, with automatic normalization, deduplication, and database persistence.

## 1. Requirements & Constraints

- **REQ-001**: Provide a REST endpoint for user registration with team association
- **REQ-002**: Normalize user names by converting to lowercase, removing spaces and special characters
- **REQ-003**: Normalize team names using the same normalization rules as user names
- **REQ-004**: Implement deduplication - if a user with the same normalized name already exists in the same team, return
  the existing record
- **REQ-005**: Create new team records when a new team name is provided
- **REQ-006**: Associate users with their team via team ID in the database
- **SEC-001**: No sensitive data storage - this is a demo auth system
- **CON-001**: Must use existing PostgreSQL database schema patterns
- **CON-002**: Must maintain compatibility with existing note creation flow
- **GUD-001**: Follow existing code patterns in src/lib/auth.ts and src/lib/store.ts
- **PAT-001**: Use Postgres.js parameterized queries only, no ORM

## 2. Implementation Steps

### Implementation Phase 1: Database Schema

- GOAL-001: Add teams and team_members tables to support the auth flow

| Task     | Description                                                           | Completed | Date       |
| -------- | --------------------------------------------------------------------- | --------- | ---------- |
| TASK-001 | Create supabase/migrations/0003_auth.sql with teams table             | ✅        | 2026-12-18 |
| TASK-002 | Add team_members table with foreign keys to teams and users           | ✅        | 2026-12-18 |
| TASK-003 | Add unique constraint on (team_id, normalized_name) for deduplication | ✅        | 2026-12-18 |
| TASK-004 | Add indexes for team lookups and user lookups                         | ✅        | 2026-12-18 |

### Implementation Phase 2: Schema Definitions

- GOAL-002: Define Zod schemas for auth requests and responses

| Task     | Description                                            | Completed | Date       |
| -------- | ------------------------------------------------------ | --------- | ---------- |
| TASK-005 | Add auth request schema to src/schemas/auth.ts         | ✅        | 2026-12-18 |
| TASK-006 | Add team member response schema to src/schemas/auth.ts | ✅        | 2026-12-18 |
| TASK-007 | Update src/schemas/index.ts to export auth schemas     | ✅        | 2026-12-18 |

### Implementation Phase 3: Business Logic

- GOAL-003: Implement auth logic with normalization and deduplication

| Task     | Description                                             | Completed | Date       |
| -------- | ------------------------------------------------------- | --------- | ---------- |
| TASK-008 | Update src/lib/auth.ts with team normalization function | ✅        | 2026-12-18 |
| TASK-009 | Implement user registration logic in src/lib/store.ts   | ✅        | 2026-12-18 |
| TASK-010 | Implement team creation logic in src/lib/store.ts       | ✅        | 2026-12-18 |
| TASK-011 | Implement deduplication check in src/lib/store.ts       | ✅        | 2026-12-18 |

### Implementation Phase 4: REST Endpoint

- GOAL-004: Create the registration endpoint

| Task     | Description                                              | Completed | Date       |
| -------- | -------------------------------------------------------- | --------- | ---------- |
| TASK-012 | Add POST /register endpoint to src/server.ts             | ✅        | 2026-12-18 |
| TASK-013 | Wire up Zod validation with @hono/zod-validator          | ✅        | 2026-12-18 |
| TASK-014 | Return appropriate HTTP status codes and response format | ✅        | 2026-12-18 |

### Implementation Phase 5: Testing

- GOAL-005: Verify the auth flow works correctly

| Task     | Description                                | Completed | Date       |
| -------- | ------------------------------------------ | --------- | ---------- |
| TASK-015 | Add smoke test for successful registration | ✅        | 2026-12-18 |
| TASK-016 | Add smoke test for deduplication           | ✅        | 2026-12-18 |
| TASK-017 | Add smoke test for team creation           | ✅        | 2026-12-18 |
| TASK-018 | Add smoke test for team association        | ✅        | 2026-12-18 |

## 3. Alternatives

- **ALT-001**: Use a dedicated users table instead of team_members - rejected because team association is central to the
  multitenant model
- **ALT-002**: Keep using the existing x-tenant/x-author headers - rejected because we need persistent user/team records
- **ALT-003**: Use a session-based auth system - rejected because the design doc specifies this is a demo auth system

## 4. Dependencies

- **DEP-001**: Existing PostgreSQL database with tenants table from 0001_init.sql
- **DEP-002**: Existing Postgres.js connection setup in src/lib/db.ts
- **DEP-003**: Existing Zod schemas in src/schemas/note.ts
- **DEP-004**: Existing Hono app setup in src/server.ts

## 5. Files

- **FILE-001**: supabase/migrations/0003_auth.sql - New migration for auth tables
- **FILE-002**: src/schemas/auth.ts - New file for auth schemas
- **FILE-003**: src/lib/auth.ts - Updated with team normalization
- **FILE-004**: src/lib/store.ts - Updated with auth logic
- **FILE-005**: src/server.ts - Updated with registration endpoint
- **FILE-006**: scripts/smoke-test.ts - Updated with auth tests

## 6. Testing

- **TEST-001**: Verify successful registration creates new team and user
- **TEST-002**: Verify deduplication returns existing user for same normalized name/team
- **TEST-003**: Verify team name normalization works correctly
- **TEST-004**: Verify user name normalization works correctly
- **TEST-005**: Verify HTTP status codes and response format

## 7. Risks & Assumptions

- **RISK-001**: Existing x-tenant/x-author headers may conflict with new auth system
- **RISK-002**: Team name collisions between different teams with similar names
- **ASSUMPTION-001**: Users will provide valid team names that normalize uniquely
- **ASSUMPTION-002**: The existing database schema is stable and will not change
- **ASSUMPTION-003**: No authentication/authorization beyond the demo level is needed

## 8. Related Specifications / Further Reading

[docs/design_doc.md](../docs/design_doc.md) - Original design document [src/schemas/note.ts](../src/schemas/note.ts) -
Existing schema definitions [src/lib/auth.ts](../src/lib/auth.ts) - Current auth implementation
