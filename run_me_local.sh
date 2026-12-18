#!/usr/bin/env bash
#
# run_me_local — run notetaker entirely locally. No Vercel, no Supabase.
#
# Usage:
#   ./run_me_local             # bun install (if needed), then start with --watch
#   NO_WATCH=1 ./run_me_local  # start without --watch
#   PORT=4000 ./run_me_local   # pick a port (default 3000)
#
# Local-only contract:
#   - Runtime is Bun (see package.json "packageManager"); nothing here touches
#     Vercel, Supabase, or any cloud resource.
#   - Storage is a local PostgreSQL instance. DATABASE_URL is REQUIRED and
#     must point at it, e.g. postgresql://localhost:5432/notetaker
#     (add ?sslmode=require for SSL/hosted databases; local Postgres needs
#     no sslmode). Provide it in the environment or in .env.local — bun
#     loads .env.local automatically.
#   - First start is automatic: scripts/ensure-db.ts creates the database if
#     it doesn't exist and applies every supabase/migrations/*.sql (idempotent).
#     (Manual alternative: bun run db:apply.) Issue tenant keys with:
#     bun run provision -- <tenant-slug>
#   - SQLite / in-memory stores are a stretch goal, not the local contract.
#   - If the port is already taken, a server is assumed to be running there:
#     this script leaves it alone and points you at it.

set -euo pipefail

cd "$(dirname "$0")"

say() { printf '==> %s\n' "$1"; }

# --- preflight ---------------------------------------------------------------

if ! command -v bun >/dev/null 2>&1; then
  say "bun not found on PATH."
  echo "    Install it first: brew install oven-sh/bun/bun  (or see https://bun.sh)" >&2
  exit 1
fi

if [ ! -d node_modules ]; then
  say "Installing dependencies (bun install)"
  bun install
fi

# --- DATABASE_URL is required --------------------------------------------------

have_url=0
if [ -n "${DATABASE_URL:-}" ]; then
  have_url=1
elif [ -f .env.local ] && grep -qE '^[[:space:]]*(export[[:space:]]+)?DATABASE_URL=.+' .env.local; then
  have_url=1
fi

if [ "$have_url" -eq 0 ]; then
  say "DATABASE_URL is not set."
  echo "    Storage is local PostgreSQL: provide the URL/IP of your instance," >&2
  echo "    e.g. postgresql://localhost:5432/notetaker" >&2
  echo "    Set it in .env.local or export it, then apply the schema:" >&2
  echo "      bun run db:apply" >&2
  exit 1
fi

# --- port check: leave an existing server alone -------------------------------

port="${PORT:-3000}"
if command -v lsof >/dev/null 2>&1 && lsof -nP -iTCP:"$port" -sTCP:LISTEN >/dev/null 2>&1; then
  say "Port $port is already in use — leaving the running server alone."
  echo "    Use it: http://localhost:$port" >&2
  echo "    (To run a second instance instead, pick another port: PORT=4000 ./run_me_local)" >&2
  exit 0
fi

# --- first start: create the db + apply the schema if needed ----------------------

say "Ensuring database and schema (idempotent)"
if ! bun scripts/ensure-db.ts; then
  echo "    Could not reach PostgreSQL or bootstrap the schema." >&2
  echo "    Check DATABASE_URL (host/port/user/dbname) and that your local" >&2
  echo "    PostgreSQL is running, then try again." >&2
  exit 1
fi

# --- run --------------------------------------------------------------------------

export PORT="$port"

say "Starting notetaker locally (no Vercel, no Supabase)"
echo "    entry: src/dev.ts"
echo "    env:   PORT=$port, DATABASE_URL from environment or .env.local"
echo "    stop with Ctrl-C"

if [ -f .env.local ]; then
  if [ "${NO_WATCH:-0}" != "1" ]; then
    exec bun run --watch --env-file=.env.local src/dev.ts
  else
    exec bun run --env-file=.env.local src/dev.ts
  fi
else
  if [ "${NO_WATCH:-0}" != "1" ]; then
    exec bun run --watch src/dev.ts
  else
    exec bun run src/dev.ts
  fi
fi