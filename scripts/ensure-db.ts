// First-run DB bootstrap for run_me_local. Idempotent — safe on every start:
// 1. create the database from DATABASE_URL if it doesn't exist,
// 2. apply every supabase/migrations/*.sql in filename order, through the
//    shared scripts/apply-migrations.ts (the same code path as
//    `bun run db:apply`). All migrations are written to be idempotent
//    (create ... if not exists / create or replace), so re-applying an
//    already-applied schema is a no-op.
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
// apply-migrations.ts sets the same option for the migration connection.
maintenance.searchParams.set("options", "-c client_min_messages=warning");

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

// Apply the migrations through the shared script — always re-applied (they
// are idempotent) so new migrations land on existing databases without a
// manual step.
const applyMigrations = Bun.spawn(["bun", join(import.meta.dir, "apply-migrations.ts"), "--quiet"], {
  env: { ...process.env, DATABASE_URL: connectionString },
  stdout: "inherit",
  stderr: "inherit",
});
if ((await applyMigrations.exited) !== 0) {
  console.error("Applying migrations failed.");
  process.exit(1);
}
console.log(`migrations applied${created ? " (fresh database)" : ""}`);
