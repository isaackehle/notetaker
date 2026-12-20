// End-to-end smoke test for the local stack. Run: bun run smoke
//
// Boots the real app (src/server.ts) against the real database on a random
// port, exercises the API surface over HTTP, then deletes every tenant and
// note it created — the run leaves no test data behind. The schema bootstrap
// (scripts/ensure-db.ts) runs first, the same path run_me_local.sh uses.
//
// Prerequisite: a reachable PostgreSQL. DATABASE_URL comes from .env.local
// (Bun loads it automatically) or the environment.
// Exit code 0 = all checks passed, 1 = at least one failure.

if (process.env.DATABASE_URL === undefined || process.env.DATABASE_URL.length === 0) {
  console.error("DATABASE_URL is not set.");
  console.error("    Put it in .env.local (Bun loads it automatically) or export it, e.g.:");
  console.error("    DATABASE_URL=postgresql://localhost:5432/notetaker bun run smoke");
  process.exit(1);
}

// Imported after the env check so the friendly message above wins over the
// pool's module-level throw.
const { app } = await import("../src/server");
const { sql } = await import("../src/lib/db");
const { hashApiKey } = await import("../src/lib/auth");
const { join } = await import("node:path");

// --- bootstrap: the same first-start path run_me_local.sh uses -----------------

const bootstrap = Bun.spawn(["bun", join(import.meta.dir, "ensure-db.ts")], {
  stdout: "inherit",
  stderr: "inherit",
});
if ((await bootstrap.exited) !== 0) {
  console.error("Database bootstrap failed — fix PostgreSQL before smoke testing.");
  process.exit(1);
}

// --- check bookkeeping ----------------------------------------------------------

let passed = 0;
const failures: string[] = [];

function check(name: string, ok: boolean, detail = ""): void {
  if (ok) {
    passed += 1;
    console.log(`  ok   ${name}`);
  } else {
    failures.push(name);
    console.log(`  FAIL ${name}${detail === "" ? "" : ` — ${detail}`}`);
  }
}

// --- run the real server ---------------------------------------------------------

const stamp = Date.now();
const tenantA = `smoke-a-${stamp}`;
const tenantB = `smoke-b-${stamp}`;
const author = "Smoke Tester"; // exercises x-author normalization

const server = Bun.serve({ port: 0, fetch: app.fetch });
const base = `http://127.0.0.1:${server.port}`;

// Provision the throwaway tenants + API keys the same way `bun run provision`
// does (tenants row + sha-256 hash in api_keys). Plaintext keys stay local to
// this run; cleanup deletes the tenants and the keys cascade.
const keyA = `nt_smoke_a_${stamp}`;
const keyB = `nt_smoke_b_${stamp}`;
const tenantIdA = await provisionTenant(tenantA, keyA);
const tenantIdB = await provisionTenant(tenantB, keyB);

async function provisionTenant(slug: string, key: string): Promise<string> {
  const [tenant] = await sql<{ id: string }[]>`
    insert into tenants (slug)
    values (${slug})
    on conflict (slug) do update set slug = excluded.slug
    returning id
  `;
  await sql`
    insert into api_keys (tenant_id, key_hash, label)
    values (${tenant.id}, ${hashApiKey(key)}, 'smoke')
  `;
  return tenant.id;
}

interface ApiResult {
  status: number;
  json: unknown;
}

async function req(
  method: string,
  path: string,
  options: { apiKey?: string | null; body?: unknown; author?: string } = {},
): Promise<ApiResult> {
  const apiKey = options.apiKey === undefined ? keyA : options.apiKey;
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

function field<T>(value: unknown, key: string): T | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  return (value as Record<string, unknown>)[key] as T | undefined;
}

function rows(result: ApiResult): unknown[] {
  return Array.isArray(result.json) ? result.json : [];
}

try {
  console.log(`smoke: ${base} — tenants ${tenantA} / ${tenantB}\n`);

  // Health + auth gate.
  const health = await req("GET", "/health", { apiKey: null });
  check(
    "health reports db up",
    health.status === 200 && field<boolean>(health.json, "ok") === true,
    `status ${health.status}`,
  );

  const noKey = await req("GET", "/notes", { apiKey: null });
  check("missing x-api-key rejected", noKey.status === 401, `status ${noKey.status}`);

  const badKey = await req("GET", "/notes", { apiKey: "nt_not_a_real_key" });
  check("unknown x-api-key rejected", badKey.status === 401, `status ${badKey.status}`);

  // Create: parent, then child under it.
  const parent = await req("POST", "/notes", {
    body: { title: "Smoke parent", content: "parent note", tags: ["smoke"] },
    author,
  });
  const parentId = field<string>(parent.json, "id");
  check("create note", parent.status === 201 && typeof parentId === "string", `status ${parent.status}`);

  const child = await req("POST", "/notes", {
    body: { title: "Smoke child", content: "child note", parentId },
    author,
  });
  const childId = field<string>(child.json, "id");
  check(
    "create child note",
    child.status === 201 && field<string | null>(child.json, "parentId") === parentId,
    `status ${child.status}`,
  );

  // Read.
  const fetched = await req("GET", `/notes/${String(parentId)}`);
  check("get note by id", fetched.status === 200 && field<string>(fetched.json, "title") === "Smoke parent");

  // Update.
  const patched = await req("PATCH", `/notes/${String(parentId)}`, { body: { title: "Smoke parent v2" } });
  check("patch note", patched.status === 200 && field<string>(patched.json, "title") === "Smoke parent v2");

  // Parent rules: a note cannot parent itself; another tenant's note cannot be a parent.
  const selfParent = await req("PATCH", `/notes/${String(parentId)}`, { body: { parentId } });
  check("self-parent rejected", selfParent.status === 422, `status ${selfParent.status}`);

  const crossTenantParent = await req("POST", "/notes", {
    apiKey: keyB,
    body: { title: "B note", content: "b", parentId },
  });
  check("cross-tenant parent rejected", crossTenantParent.status === 422, `status ${crossTenantParent.status}`);

  // Duplicate.
  const dup = await req("POST", `/notes/${String(parentId)}/duplicate`, { author });
  check("duplicate note", dup.status === 201 && field<string>(dup.json, "title") === "Smoke parent v2 (copy)");

  // List + filters.
  const list = await req("GET", "/notes?limit=50");
  check("list notes", list.status === 200 && rows(list).length === 3, `got ${rows(list).length}`);

  const search = await req("GET", "/notes?search=child");
  check("search filter", search.status === 200 && rows(search).length === 1, `got ${rows(search).length}`);

  const byAuthor = await req("GET", "/notes?author=smoketester");
  check(
    "author filter (normalized)",
    byAuthor.status === 200 && rows(byAuthor).length === 3,
    `got ${rows(byAuthor).length}`,
  );

  // Hierarchy as its own goal: list children (filter + dedicated endpoint),
  // then change and remove the child's parent. Add/remove child is the same
  // PATCH semantics seen from the child's side; add-child is covered by
  // "create child note" above. The duplicate kept the parent's own (null)
  // parent, so it is a sibling — the parent has exactly one direct child here.
  const childrenByFilter = await req("GET", `/notes?parentId=${String(parentId)}`);
  check(
    "list children via parentId filter",
    childrenByFilter.status === 200 && rows(childrenByFilter).length === 1,
    `got ${rows(childrenByFilter).length}`,
  );

  const childrenEndpoint = await req("GET", `/notes/${String(parentId)}/children`);
  check(
    "children endpoint lists direct children",
    childrenEndpoint.status === 200 && rows(childrenEndpoint).length === 1,
    `got ${rows(childrenEndpoint).length}`,
  );

  const childrenOfMissing = await req("GET", "/notes/00000000-0000-4000-8000-000000000000/children");
  check("children of missing note 404s", childrenOfMissing.status === 404, `status ${childrenOfMissing.status}`);

  const secondParent = await req("POST", "/notes", { body: { title: "Second parent", content: "reparent target" } });
  const secondParentId = field<string>(secondParent.json, "id");
  check("create reparent target", secondParent.status === 201 && typeof secondParentId === "string");

  const moved = await req("PATCH", `/notes/${String(childId)}`, { body: { parentId: secondParentId } });
  check(
    "change parent via patch",
    moved.status === 200 && field<string | null>(moved.json, "parentId") === secondParentId,
    `status ${moved.status}`,
  );

  const afterMove = await req("GET", `/notes/${String(parentId)}/children`);
  const movedInto = await req("GET", `/notes/${String(secondParentId)}/children`);
  check(
    "children reflect the move",
    afterMove.status === 200 &&
      rows(afterMove).length === 0 &&
      movedInto.status === 200 &&
      rows(movedInto).length === 1,
    `old ${rows(afterMove).length}, new ${rows(movedInto).length}`,
  );

  const detached = await req("PATCH", `/notes/${String(childId)}`, { body: { parentId: null } });
  check(
    "remove parent via null (removes child link)",
    detached.status === 200 && field<string | null>(detached.json, "parentId") === null,
    `status ${detached.status}`,
  );

  // Upsert: update by id, create without id.
  const upsertUpdate = await req("PUT", "/notes", {
    body: { id: parentId, title: "Smoke parent v3", content: "upserted" },
  });
  check(
    "upsert updates by id",
    upsertUpdate.status === 200 &&
      field<string>(upsertUpdate.json, "id") === parentId &&
      field<string>(upsertUpdate.json, "content") === "upserted",
    `status ${upsertUpdate.status}`,
  );

  const upsertCreate = await req("PUT", "/notes", { body: { title: "Upsert created", content: "no id" }, author });
  check(
    "upsert creates without id",
    upsertCreate.status === 200 && typeof field<string>(upsertCreate.json, "id") === "string",
  );

  // Tenant isolation: B's key resolves to B's tenant and cannot see A's notes.
  const otherList = await req("GET", "/notes", { apiKey: keyB });
  const otherGet = await req("GET", `/notes/${String(parentId)}`, { apiKey: keyB });
  const otherChildren = await req("GET", `/notes/${String(parentId)}/children`, { apiKey: keyB });
  check(
    "tenant isolation",
    otherList.status === 200 && rows(otherList).length === 0 && otherGet.status === 404 && otherChildren.status === 404,
    `list ${rows(otherList).length}, get ${otherGet.status}, children ${otherChildren.status}`,
  );

  // List-query goals still open: find many via date (from/to), the tag filter, and
  // find last (limit=1 on the created_at desc ordering). The probe note is created
  // last, so it doubles as the "last" note. Date bounds are ±1 day out, so the
  // checks never depend on sub-millisecond clock or timestamp precision.
  const dayMs = 24 * 60 * 60 * 1000;
  const dayAgo = new Date(Date.now() - dayMs).toISOString();
  const dayLater = new Date(Date.now() + dayMs).toISOString();
  const probe = await req("POST", "/notes", {
    body: { title: "List-query probe", content: "date/tag/last probe", tags: ["smoketag"] },
  });
  const probeId = field<string>(probe.json, "id");
  check("create list-query probe", probe.status === 201 && typeof probeId === "string");

  const inWindow = await req("GET", `/notes?from=${encodeURIComponent(dayAgo)}&to=${encodeURIComponent(dayLater)}`);
  check(
    "date filter: note inside from/to window is found",
    inWindow.status === 200 && rows(inWindow).some((n) => field<string>(n, "id") === probeId),
    `status ${inWindow.status}`,
  );

  const beyondFrom = await req("GET", `/notes?from=${encodeURIComponent(dayLater)}`);
  check(
    "date filter: from after createdAt excludes the note",
    beyondFrom.status === 200 && !rows(beyondFrom).some((n) => field<string>(n, "id") === probeId),
    `status ${beyondFrom.status}`,
  );

  const beforeTo = await req("GET", `/notes?to=${encodeURIComponent(dayAgo)}`);
  check(
    "date filter: to before createdAt excludes the note",
    beforeTo.status === 200 && !rows(beforeTo).some((n) => field<string>(n, "id") === probeId),
    `status ${beforeTo.status}`,
  );

  const byTag = await req("GET", "/notes?tag=smoketag");
  check(
    "tag filter: matches the tagged note",
    byTag.status === 200 && rows(byTag).some((n) => field<string>(n, "id") === probeId),
    `status ${byTag.status}`,
  );

  const byOtherTag = await req("GET", "/notes?tag=nomatch");
  check(
    "tag filter: non-matching tag excludes the note",
    byOtherTag.status === 200 && !rows(byOtherTag).some((n) => field<string>(n, "id") === probeId),
    `status ${byOtherTag.status}`,
  );

  const lastNote = await req("GET", "/notes?limit=1");
  check(
    "find last: limit=1 on created_at desc returns the newest note",
    lastNote.status === 200 && rows(lastNote).length === 1 && field<string>(rows(lastNote)[0], "id") === probeId,
    `got ${JSON.stringify(rows(lastNote))}`,
  );

  // Delete: children detach, the note goes away, deleting again 404s.
  const delParent = await req("DELETE", `/notes/${String(parentId)}`);
  const childAfter = await req("GET", `/notes/${String(childId)}`);
  check(
    "delete detaches children",
    delParent.status === 204 && childAfter.status === 200 && field<string | null>(childAfter.json, "parentId") === null,
    `delete ${delParent.status}, child ${childAfter.status}`,
  );

  const delMissing = await req("DELETE", `/notes/${String(parentId)}`);
  check("delete missing note 404s", delMissing.status === 404, `status ${delMissing.status}`);

  // --- auth: register endpoint tests ------------------------------------------

  // Test successful registration
  const reg1 = await req("POST", "/register", {
    apiKey: null,
    body: { teamName: "Test Team", userName: "Test User" },
  });
  check(
    "register new user",
    reg1.status === 201 && field<string>(reg1.json, "id") != null && field<string>(reg1.json, "teamId") != null,
    `status ${reg1.status}`,
  );

  // Test deduplication - same user in same team should return existing record
  const reg2 = await req("POST", "/register", {
    apiKey: null,
    body: { teamName: "Test Team", userName: "Test User" },
  });
  check(
    "register deduplicates same user/team",
    reg2.status === 201 && field<string>(reg2.json, "id") === field<string>(reg1.json, "id"),
    `status ${reg2.status}, id match: ${field<string>(reg2.json, "id") === field<string>(reg1.json, "id")}`,
  );

  // Test team creation with new team
  const reg3 = await req("POST", "/register", {
    apiKey: null,
    body: { teamName: "New Team", userName: "Another User" },
  });
  check(
    "register with new team",
    reg3.status === 201 && field<string>(reg3.json, "teamId") !== field<string>(reg1.json, "teamId"),
    `status ${reg3.status}`,
  );

  // Test normalization: spaced/punctuated names collapse to the same record
  const regNorm = await req("POST", "/register", {
    apiKey: null,
    body: { teamName: "Test  Team!", userName: "Test-User" },
  });
  check(
    "register normalizes team and user names",
    regNorm.status === 201 &&
      field<string>(regNorm.json, "name") === "testuser" &&
      field<string>(regNorm.json, "id") === field<string>(reg1.json, "id"),
    `status ${regNorm.status}, name ${String(field<string>(regNorm.json, "name"))}`,
  );

  // Test team association: register under the smoke tenant's slug so the team
  // links to that tenant, then verify the member appears in GET /members.
  const _regScoped = await req("POST", "/register", {
    apiKey: null,
    body: { teamName: tenantA, userName: "Scoped User" },
  });
  const memberList = await req("GET", "/members");
  const listedNames = Array.isArray(memberList.json) ? memberList.json.map((m) => field<string>(m, "name")) : [];
  check(
    "team association: registered member listed in /members",
    memberList.status === 200 && listedNames.includes("scopeduser"),
    `status ${memberList.status}, names ${listedNames.join(",")}`,
  );

  // Clean up auth test data
  const teamId1 = field<string>(reg1.json, "teamId");
  const teamId3 = field<string>(reg3.json, "teamId");
  if (teamId1 != null && teamId3 != null) {
    const teamIds = [teamId1, teamId3];
    await sql`delete from team_members where team_id = any(${teamIds})`;
    await sql`delete from teams where id = any(${teamIds})`;
  }
} catch (err) {
  failures.push(`unexpected error: ${String(err)}`);
  console.error(err);
} finally {
  await server.stop();

  // --- auto-cleanup: remove every tenant and note this run created ---------------
  const tenantIds = [tenantIdA, tenantIdB];
  // Detach first so the self-referencing parent_id FK never dangles, then
  // notes before tenants (FK order). api_keys rows cascade with the tenants.
  await sql`update notes set parent_id = null where tenant_id = any(${tenantIds})`;
  await sql`delete from notes where tenant_id = any(${tenantIds})`;
  // Teams and team_members linked to these tenants must go before tenants.
  await sql`delete from team_members where team_id in (select id from teams where tenant_id = any(${tenantIds}))`;
  await sql`delete from teams where tenant_id = any(${tenantIds})`;
  await sql`delete from tenants where id = any(${tenantIds})`;
  const leftover = await sql<{ count: number }[]>`
    select count(*)::int as count from tenants where slug like ${"smoke-%"}
  `;
  const leftoverCount = leftover.length > 0 ? leftover[0].count : -1;
  check("auto-cleanup left no smoke tenants", leftoverCount === 0, `leftover ${leftoverCount}`);

  await sql.end();
}

// --- summary ---------------------------------------------------------------------

if (failures.length > 0) {
  console.log(`\nsmoke: ${passed} passed, ${failures.length} FAILED`);
  for (const name of failures) {
    console.log(`  - ${name}`);
  }
  process.exit(1);
}
console.log(`\nsmoke: ${passed}/${passed} checks passed`);
