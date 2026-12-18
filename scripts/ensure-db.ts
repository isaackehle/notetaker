// First-run DB bootstrap for run_me_local. Idempotent — safe on every start:
// 1. create the database from DATABASE_URL if it doesn't exist,
// 2. apply supabase/migrations/0001_init.sql if the schema is missing.
// Needs the `postgres` dependency (installed by bun install); no psql required.
import { join } from "node:path";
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

const target = new URL(connectionString);
const dbname = decodeURIComponent(target.pathname.replace(/^\//, ""));
if (!dbname || !/^[A-Za-z0-9_-]{1,63}$/.test(dbname)) {
  console.error(`DATABASE_URL must include a safe database name, got pathname: ${target.pathname}`);
  process.exit(1);
}

// Connect to the server's maintenance database to inspect/create the target.
const maintenance = new URL(connectionString);
maintenance.pathname = "/postgres";

// Keep bootstrap output quiet: hide NOTICE-level messages (e.g. the
// "drop trigger if exists" skip on a fresh database) from the console.
for (const url of [maintenance, target]) {
  url.searchParams.set("options", "-c client_min_messages=warning");
}

let created = false;
let maint: Sql | undefined;
try {
  maint = postgres(maintenance.toString(), { max: 1, prepare: false, ssl: sslFor(maintenance) });
  const rows = await maint<{ ok: number }[]>`
    select 1 as ok from pg_database where datname = ${dbname}
  `;
  if (rows.length > 0) {
    console.log(`database ${dbname} already exists`);
  } else {
    await maint.unsafe(`create database "${dbname}"`);
    created = true;
    console.log(`created database ${dbname}`);
  }
} finally {
  await maint?.end();
}

const sql = postgres(target.toString(), { max: 1, prepare: false, ssl: sslFor(target) });
try {
  // Sentinel check: the notes table ships with the initial migration.
  const sentinels = await sql<{ reg: string | null }[]>`
    select to_regclass('public.notes') as reg
  `;
  if (sentinels.length > 0 && sentinels[0].reg !== null) {
    console.log("schema already applied");
  } else {
    const migrationPath = join(import.meta.dir, "..", "supabase", "migrations", "0001_init.sql");
    const migration = await Bun.file(migrationPath).text();
    await sql.unsafe(migration);
    console.log(`applied ${created ? "fresh schema" : "missing schema"}: supabase/migrations/0001_init.sql`);
  }
} finally {
  await sql.end();
}
