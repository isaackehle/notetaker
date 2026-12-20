// Shared harness for the user-journey scenario tests. Run all: bun run scenarios
//
// Each scenario is a small script that boots the real app (src/server.ts)
// against the real database on a random port, walks a realistic user journey
// over HTTP, then deletes every tenant and note it created — the run leaves
// no test data behind. The schema bootstrap (scripts/ensure-db.ts) runs first,
// the same path run_me_local.sh uses.
//
// Prerequisite: a reachable PostgreSQL. DATABASE_URL comes from .env.local
// (Bun loads it automatically) or the environment.
// Exit code 0 = all checks passed, 1 = at least one failure.
//
// Throwaway tenant slugs and API keys carry the `scen-` / `nt_scen_` prefixes,
// so cleanup and the leftover check never collide with real data or with the
// smoke test's `smoke-` tenants.

if (process.env.DATABASE_URL === undefined || process.env.DATABASE_URL.length === 0) {
  console.error("DATABASE_URL is not set.");
  console.error("    Put it in .env.local (Bun loads it automatically) or export it, e.g.:");
  console.error("    DATABASE_URL=postgresql://localhost:5432/notetaker bun run scenarios");
  process.exit(1);
}

// Imported after the env check so the friendly message above wins over the
// pool's module-level throw.
const { app } = await import("../../src/server");
const { sql } = await import("../../src/lib/db");
const { hashApiKey } = await import("../../src/lib/auth");
const { join } = await import("node:path");

export interface ApiResult {
  status: number;
  json: unknown;
}

export interface ReqOptions {
  apiKey?: string | null;
  body?: unknown;
  author?: string;
}

export interface ScenarioContext {
  /** Scenario name, for the header line. */
  name: string;
  /** Base URL of the running server, e.g. http://127.0.0.1:51234. */
  base: string;
  /**
   * HTTP request helper. `apiKey` defaults to the first tenant this scenario
   * provisioned; pass `apiKey: null` to send no credential at all.
   */
  req: (method: string, path: string, options?: ReqOptions) => Promise<ApiResult>;
  /** Record one check. Failures print immediately and fail the scenario. */
  check: (name: string, ok: boolean, detail?: string) => void;
  /**
   * Create a throwaway tenant + API key the same way `bun run provision` does
   * (tenants row + sha-256 hash in api_keys). Plaintext keys stay local to the
   * run; cleanup deletes the tenants and the keys cascade. Returns the tenant
   * id. The first provisioned tenant becomes `req`'s default key.
   */
  provision: (slug: string, key: string) => Promise<string>;
}

/** Extract one field from a JSON response body, when it is an object. */
export function field<T>(value: unknown, key: string): T | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  return (value as Record<string, unknown>)[key] as T | undefined;
}

/** The rows of a list response (empty array when the body is not a list). */
export function rows(result: ApiResult): unknown[] {
  return Array.isArray(result.json) ? result.json : [];
}

/** Do any of the listed notes carry this id? */
export function hasId(result: ApiResult, id: string | undefined): boolean {
  if (id === undefined) return false;
  return rows(result).some((row) => field<string>(row, "id") === id);
}

/** Run one scenario end to end: bootstrap, server, journey, cleanup, summary. */
export async function runScenario(name: string, journey: (ctx: ScenarioContext) => Promise<void>): Promise<void> {
  // --- bootstrap: the same first-start path run_me_local.sh uses ---------------

  const bootstrap = Bun.spawn(["bun", join(import.meta.dir, "..", "ensure-db.ts")], {
    stdout: "inherit",
    stderr: "inherit",
  });
  if ((await bootstrap.exited) !== 0) {
    console.error("Database bootstrap failed — fix PostgreSQL before scenario testing.");
    process.exit(1);
  }

  // --- check bookkeeping --------------------------------------------------------

  let passed = 0;
  const failures: string[] = [];

  function check(checkName: string, ok: boolean, detail = ""): void {
    if (ok) {
      passed += 1;
      console.log(`  ok   ${checkName}`);
    } else {
      failures.push(checkName);
      console.log(`  FAIL ${checkName}${detail === "" ? "" : ` — ${detail}`}`);
    }
  }

  // --- run the real server -------------------------------------------------------

  const server = Bun.serve({ port: 0, fetch: app.fetch });
  const base = `http://127.0.0.1:${server.port}`;
  console.log(`scenario ${name}: ${base}\n`);

  const tenantIds: string[] = [];
  let defaultKey: string | undefined;

  async function provision(slug: string, key: string): Promise<string> {
    const [tenant] = await sql<{ id: string }[]>`
      insert into tenants (slug)
      values (${slug})
      on conflict (slug) do update set slug = excluded.slug
      returning id
    `;
    await sql`
      insert into api_keys (tenant_id, key_hash, label)
      values (${tenant.id}, ${hashApiKey(key)}, 'scenario')
    `;
    tenantIds.push(tenant.id);
    if (defaultKey === undefined) defaultKey = key;
    return tenant.id;
  }

  async function req(method: string, path: string, options: ReqOptions = {}): Promise<ApiResult> {
    let apiKey: string | null;
    if (options.apiKey === undefined) {
      if (defaultKey === undefined) {
        throw new Error("req() called before any tenant was provisioned — call provision() first");
      }
      apiKey = defaultKey;
    } else {
      apiKey = options.apiKey;
    }
    const headers = new Headers({ "content-type": "application/json" });
    if (apiKey !== null) {
      headers.set("x-api-key", apiKey);
    }
    if (options.author !== undefined) {
      headers.set("x-author", options.author);
    }
    const res = await fetch(`${base}${path}`, {
      method,
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
    const text = await res.text();
    let json: unknown = null;
    if (text !== "") {
      try {
        json = JSON.parse(text);
      } catch {
        json = null; // non-JSON body (e.g. 204)
      }
    }
    return { status: res.status, json };
  }

  try {
    await journey({ name, base, req, check, provision });
  } catch (err) {
    failures.push(`unexpected error: ${String(err)}`);
    console.error(err);
  } finally {
    await server.stop();

    // --- auto-cleanup: remove every scenario tenant (this run + any leftovers) ----
    // Detach first so the self-referencing parent_id FK never dangles, then
    // notes before tenants (FK order). api_keys rows cascade with the tenants.
    // Clean all scen-% tenants so a previous failed run never poisons the next one.
    const allScenTenants = await sql<{ id: string }[]>`
      select id from tenants where slug like ${"scen-%"}
    `;
    const allIds = allScenTenants.map((t) => t.id);
    if (allIds.length > 0) {
      await sql`update notes set parent_id = null where tenant_id = any(${allIds})`;
      await sql`delete from notes where tenant_id = any(${allIds})`;
      await sql`delete from team_members where team_id in (select id from teams where tenant_id = any(${allIds}))`;
      await sql`delete from teams where tenant_id = any(${allIds})`;
      await sql`delete from tenants where id = any(${allIds})`;
    }
    const leftover = await sql<{ count: number }[]>`
      select count(*)::int as count from tenants where slug like ${"scen-%"}
    `;
    const leftoverCount = leftover.length > 0 ? leftover[0].count : -1;
    check("auto-cleanup left no scenario tenants", leftoverCount === 0, `leftover ${leftoverCount}`);

    await sql.end();
  }

  // --- summary -------------------------------------------------------------------

  if (failures.length > 0) {
    console.log(`\nscenario ${name}: ${passed} passed, ${failures.length} FAILED`);
    for (const failure of failures) {
      console.log(`  - ${failure}`);
    }
    process.exit(1);
  }
  console.log(`\nscenario ${name}: ${passed}/${passed} checks passed`);
}
