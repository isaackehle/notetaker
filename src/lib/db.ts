import postgres from "postgres";

// One module-level pool per warm instance. Keep this at 1 connection when
// hosted behind a transaction-mode pooler (Vercel serverless); raise only on
// evidence of queuing — see docs/design_doc.md "Storage".
const connectionString = process.env.DATABASE_URL;
if (connectionString === undefined || connectionString.length === 0) {
  throw new Error("DATABASE_URL is not set");
}

// Hosted databases (e.g. Supabase pooler) require SSL; local Postgres does not.
// Follow the connection string's sslmode: require/verify-full → SSL on,
// disable/absent → SSL off (design doc, "Storage").
const url = new URL(connectionString);
const sslmode = url.searchParams.get("sslmode");
const ssl: "require" | "verify-full" | undefined =
  sslmode === "require" || sslmode === "verify-full" ? sslmode : undefined;

export const sql = postgres(connectionString, {
  // Transaction-mode poolers do not support prepared statements; keep this on
  // for every host so the same code runs locally and serverless.
  prepare: false,
  max: 1,
  ssl,
});
