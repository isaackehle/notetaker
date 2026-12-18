// Apply every supabase/migrations/*.sql in filename order. Idempotent — each
// migration is written to be safe to re-run, so re-applying an already-
// applied schema is a no-op. This is the single schema-apply code path:
// ensure-db.ts (bootstrap) and `bun run db:apply` (manual) both run it.
// Needs the `postgres` dependency (installed by bun install); no psql required.
// Usage: bun scripts/apply-migrations.ts [--quiet]
import { join } from "node:path";
import { readdir } from "node:fs/promises";
import postgres, { type Sql } from "postgres";

const connectionString = process.env.DATABASE_URL;
if (connectionString === undefined || connectionString.length === 0) {
  console.error("DATABASE_URL is not set");
  process.exit(1);
}

// Same sslmode contract as src/lib/db.ts: require/verify-full → SSL on,
// disable/absent → SSL off.
function sslFor(url: URL): "require" | "verify-full" | undefined {
  const sslmode = url.searchParams.get("sslmode");
  return sslmode === "require" || sslmode === "verify-full" ? sslmode : undefined;
}

const quiet = process.argv.includes("--quiet");

const dir = join(import.meta.dir, "..", "supabase", "migrations");
const files = (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort();
if (files.length === 0) {
  console.error(`no migrations found in ${dir}`);
  process.exit(1);
}

const url = new URL(connectionString);
// Keep output quiet when called from bootstrap (NOTICE-level "already
// exists, skipping" messages from idempotent re-runs).
if (quiet) url.searchParams.set("options", "-c client_min_messages=warning");

const sql: Sql = postgres(url.toString(), { max: 1, prepare: false, ssl: sslFor(url) });
try {
  for (const file of files) {
    const migration = await Bun.file(join(dir, file)).text();
    await sql.unsafe(migration);
    if (!quiet) console.log(`applied ${file}`);
  }
} finally {
  await sql.end();
}
