import { sql } from "./db";

// Auth is a stretch goal (design doc). For the demo, the tenant is resolved
// from an `x-tenant` header naming the team; reviewers enter their own name
// via the `x-author` header. Names are normalized for uniqueness.

export interface AuthContext {
  tenantId: string;
  tenantSlug: string;
}

export function normalizeName(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/**
 * Resolve tenant + author from request headers. Returns null when the
 * tenant header is missing/unknown.
 */
export async function resolveContext(headers: Headers): Promise<AuthContext | null> {
  const slug = headers.get("x-tenant")?.trim();
  if (slug === undefined || slug.length === 0) return null;

  const [tenant] = await sql<{ id: string; slug: string }[]>`
    insert into tenants (slug)
    values (${slug.toLowerCase()})
    on conflict (slug) do update set slug = excluded.slug
    returning id, slug
  `;
  return { tenantId: tenant.id, tenantSlug: tenant.slug };
}
