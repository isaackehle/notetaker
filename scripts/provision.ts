// Issue a tenant API key out-of-band. Usage:
//
//   bun run provision -- <tenant-slug> [label]
//
// Creates the tenant if it doesn't exist, generates a fresh API key, stores
// only its sha-256 hash in api_keys, and prints the key ONCE. The plaintext
// is not recoverable from the database afterwards — lose it and you must
// provision a new key. Clients send the key as the `x-api-key` header; the
// server resolves tenant_id from the matched hash (src/lib/auth.ts).
import { randomBytes } from "node:crypto";
import { hashApiKey } from "../src/lib/auth";
import { sql } from "../src/lib/db";

if (process.argv.length <= 2) {
  console.error("usage: bun run provision -- <tenant-slug> [label]");
  process.exit(1);
}
const slug = process.argv[2].trim().toLowerCase();
// Slugs name tenants in URLs/logs and stay tidy: lowercase letters, digits, dashes.
if (!/^[a-z0-9][a-z0-9-]{0,62}$/.test(slug)) {
  console.error("tenant slug must be 1-63 chars of lowercase letters, digits, and dashes (a-z0-9-)");
  process.exit(1);
}
const label = process.argv.slice(3).join(" ").trim();

const tenants = await sql<{ id: string; slug: string }[]>`
  insert into tenants (slug)
  values (${slug})
  on conflict (slug) do update set slug = excluded.slug
  returning id, slug
`;
const tenant = tenants[0];

const key = `nt_${randomBytes(24).toString("hex")}`;
await sql`
  insert into api_keys (tenant_id, key_hash, label)
  values (${tenant.id}, ${hashApiKey(key)}, ${label})
`;

console.log(`tenant:  ${tenant.slug} (${tenant.id})`);
console.log(`api key: ${key}`);
console.log("");
console.log("Use it:");
console.log(`  curl -H "x-api-key: ${key}" http://localhost:3000/notes`);
console.log("");
console.log("The key is shown once; only its sha-256 hash is stored.");

await sql.end();
