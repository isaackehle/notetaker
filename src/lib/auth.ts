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

/**
 * Normalize names: lowercase, remove spaces and special characters.
 * Used for both user names and team names.
 */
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

/**
 * Register a new user with a team.
 * If the team doesn't exist, it's created.
 * If the user already exists in the team, the existing record is returned.
 */
export async function registerUser(
  teamName: string,
  userName: string,
): Promise<{ id: string; teamId: string; name: string; teamName: string; createdAt: string } | null> {
  const normalizedTeam = normalizeName(teamName);
  const normalizedUser = normalizeName(userName);

  // Create the team if it doesn't exist; return it either way.
  const team = await sql<{ id: string; name: string }[]>`
    insert into teams (name)
    values (${normalizedTeam})
    on conflict (name) do update set name = excluded.name
    returning id, name
  `;
  if (team.length === 0) return null;
  const { id: teamId, name: teamDisplayName } = team[0];

  // Insert the member if new, else return the existing row (dedup).
  const members = await sql<
    {
      id: string;
      team_id: string;
      name: string;
      created_at: Date;
    }[]
  >`
    insert into team_members (team_id, name)
    values (${teamId}, ${normalizedUser})
    on conflict (team_id, name) do update set name = excluded.name
    returning id, team_id, name, created_at
  `;
  if (members.length === 0) return null;
  const member = members[0];

  return {
    id: member.id,
    teamId: member.team_id,
    name: member.name,
    teamName: teamDisplayName,
    createdAt: new Date(member.created_at).toISOString(),
  };
}
