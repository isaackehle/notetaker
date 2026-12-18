import { createHash } from "node:crypto";
import { sql } from "./db";

// Tenant identity is a server-verified credential: the client sends its API key
// in the `x-api-key` header; the server looks up the key's sha-256 hash in
// api_keys and yields the tenant_id. Keys are issued out-of-band
// (`bun run provision`); a request can never name or create its own tenant.
// Reviewers still enter their own name via the `x-author` header (demo
// identity for notes/members). Names are normalized for uniqueness.

export interface AuthContext {
  tenantId: string;
  tenantSlug: string;
}

export function normalizeName(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** sha-256 hex of an API key — what api_keys.key_hash stores. */
export function hashApiKey(key: string): string {
  return createHash("sha256").update(key, "utf8").digest("hex");
}

/**
 * Resolve the tenant from the `x-api-key` credential. Returns null when the
 * header is missing or no api_keys row matches — the caller answers 401.
 */
export async function resolveContext(headers: Headers): Promise<AuthContext | null> {
  const key = headers.get("x-api-key")?.trim();
  if (key === undefined || key.length === 0) return null;

  const rows = await sql<{ id: string; slug: string }[]>`
    select t.id, t.slug
    from api_keys k
    join tenants t on t.id = k.tenant_id
    where k.key_hash = ${hashApiKey(key)}
  `;
  if (rows.length === 0) return null;
  return { tenantId: rows[0].id, tenantSlug: rows[0].slug };
}
