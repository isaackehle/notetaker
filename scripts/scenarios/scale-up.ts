// Scenario 5 — Scale-up. Run: bun scripts/scenarios/scale-up.ts
// (or `bun run scenarios` for the whole suite)
//
// The journey: a team's board outgrows a handful of notes. Two authors fill
// it with tagged and untagged notes, then they lean on the read side — paging
// through the board, combining filters (tag + author, parentId, date bounds),
// and hitting the limits the API enforces. On the write side they use upserts
// (fresh insert, update-in-place, cross-tenant collision, cycle attempt) and
// duplicate a note into a sibling.

import { field, hasId, rows, runScenario } from "./harness";

const stamp = Date.now();

await runScenario(`scale-up (tenant scen-scale-${stamp})`, async (ctx) => {
  const { req, check } = ctx;
  await ctx.provision(`scen-scale-${stamp}`, `nt_scen_scale_${stamp}`);

  // A second tenant, used to prove upsert can't touch foreign notes.
  await ctx.provision(`scen-scale-other-${stamp}`, `nt_scen_scale_other_${stamp}`);

  const SAM = "Sam Rivera";
  const ADA = "Ada Chen";

  // --- Batch A: a root with four children, plus two top-level notes -----------

  const roadmap = await req("POST", "/notes", {
    body: { title: "Roadmap", content: "Q1 planning root.", tags: ["planning"] },
    author: SAM,
  });
  const roadmapId = field<string>(roadmap.json, "id");

  const childIds: (string | undefined)[] = [];
  for (const title of ["Hire", "Pricing", "Onboarding", "Docs audit"]) {
    const child = await req("POST", "/notes", {
      body: { title, content: `Child of Roadmap: ${title}.`, tags: ["planning"], parentId: roadmapId },
      author: SAM,
    });
    childIds.push(field<string>(child.json, "id"));
  }

  // Small pause so the date-boundary probe below can separate the batches.
  await Bun.sleep(50);
  const boundary = new Date().toISOString();

  const batchB = await req("POST", "/notes", {
    body: { title: "Budget review", content: "Top-level, untagged.", tags: [] },
    author: ADA,
  });
  const batchBId = field<string>(batchB.json, "id");
  const batchB2 = await req("POST", "/notes", {
    body: { title: "Offsite ideas", content: "Top-level, untagged.", tags: [] },
    author: ADA,
  });
  const batchB2Id = field<string>(batchB2.json, "id");

  check(
    "two authors seed the board (1 root + 4 children + 2 top-level)",
    roadmap.status === 201 &&
      childIds.every((id) => id !== undefined) &&
      batchBId !== undefined &&
      batchB2Id !== undefined,
    `roadmap ${roadmap.status}`,
  );

  // --- Paging through the board ---------------------------------------------------

  const seen = new Set<string>();
  let pageCount = 0;
  let complete = true;
  for (let offset = 0; offset < 20; offset += 2) {
    const page = await req("GET", `/notes?limit=2&offset=${offset}`);
    if (page.status !== 200) {
      complete = false;
      break;
    }
    const pageRows = rows(page);
    if (pageRows.length === 0) break;
    pageCount += 1;
    for (const row of pageRows) seen.add(field<string>(row, "id") ?? "");
  }
  check(
    "limit/offset pages cover the whole board exactly once",
    complete && seen.size === 7 && pageCount === 4,
    `pages ${pageCount}, unique ${seen.size}`,
  );

  const childrenPaged = await req("GET", `/notes/${String(roadmapId)}/children?limit=2&offset=2`);
  check(
    "children endpoint pages too (offset 2, limit 2 of 4)",
    childrenPaged.status === 200 && rows(childrenPaged).length === 2,
    `status ${childrenPaged.status}, got ${rows(childrenPaged).length}`,
  );

  const overLimit = await req("GET", "/notes?limit=101");
  check("limit above the max (101) is rejected", overLimit.status === 400, `status ${overLimit.status}`);

  // --- Combining filters -----------------------------------------------------------

  const tagged = await req("GET", "/notes?tag=planning");
  check(
    "tag filter returns only tagged notes",
    tagged.status === 200 && rows(tagged).length === 5,
    `got ${rows(tagged).length}`,
  );

  const taggedBySam = await req("GET", "/notes?tag=planning&author=Sam%20Rivera");
  const planningIds = new Set([roadmapId, ...childIds]);
  const taggedBySamIds = new Set(rows(taggedBySam).map((row) => field<string>(row, "id")));
  check(
    "tag + author combine (Ada's untagged notes stay out)",
    taggedBySam.status === 200 &&
      taggedBySamIds.size === planningIds.size &&
      [...planningIds].every((id) => taggedBySamIds.has(id)),
    `got ${taggedBySamIds.size}`,
  );

  const adaOnly = await req("GET", "/notes?author=Ada%20Chen");
  check(
    "author filter alone returns Ada's two notes",
    adaOnly.status === 200 && rows(adaOnly).length === 2,
    `got ${rows(adaOnly).length}`,
  );

  const sinceBoundary = await req("GET", `/notes?from=${encodeURIComponent(boundary)}`);
  const sinceIds = new Set(rows(sinceBoundary).map((row) => field<string>(row, "id")));
  check(
    "date lower bound (from) returns only the later batch",
    sinceBoundary.status === 200 && sinceIds.size === 2 && sinceIds.has(batchBId) && sinceIds.has(batchB2Id),
    `got ${sinceIds.size}`,
  );

  const byParent = await req("GET", `/notes?parentId=${String(roadmapId)}`);
  check(
    "parentId filter lists exactly the root's children",
    byParent.status === 200 && rows(byParent).length === 4 && childIds.every((id) => hasId(byParent, id)),
    `got ${rows(byParent).length}`,
  );

  // --- Upserts ----------------------------------------------------------------------

  const freshId = "f47ac10b-58cc-4372-a567-0e02b2c3d479";
  const fresh = await req("PUT", "/notes", {
    body: { id: freshId, title: "Upserted fresh", content: "Inserted with a client-chosen id.", tags: ["planning"] },
    author: ADA,
  });
  check(
    "PUT with a fresh id inserts it",
    fresh.status === 200 && field<string>(fresh.json, "id") === freshId,
    `status ${fresh.status}`,
  );

  const updated = await req("PUT", "/notes", {
    body: { id: freshId, title: "Upserted fresh v2", content: "Same id, new title.", tags: [] },
    author: ADA,
  });
  const reread = await req("GET", `/notes/${freshId}`);
  check(
    "PUT with the same id updates in place",
    updated.status === 200 &&
      field<string>(updated.json, "title") === "Upserted fresh v2" &&
      field<string>(reread.json, "title") === "Upserted fresh v2",
    `status ${updated.status}, title ${String(field<string>(reread.json, "title"))}`,
  );

  // Foreign-tenant id: the second tenant's key creates a note, then this
  // tenant tries to upsert that id — must 404, never touch it.
  const otherKey = `nt_scen_scale_other_${stamp}`;
  const foreign = await req("POST", "/notes", {
    apiKey: otherKey,
    body: { title: "Foreign", content: "Other tenant." },
    author: SAM,
  });
  const foreignId = field<string>(foreign.json, "id");
  const foreignPut = await req("PUT", "/notes", {
    body: { id: foreignId, title: "Hijacked?", content: "Should never land.", tags: [] },
    author: ADA,
  });
  const foreignIntact = await req("GET", `/notes/${String(foreignId)}`, { apiKey: otherKey });
  check(
    "PUT with a foreign-tenant id 404s and leaves it untouched",
    foreignPut.status === 404 && field<string>(foreignIntact.json, "title") === "Foreign",
    `put ${foreignPut.status}, title ${String(field<string>(foreignIntact.json, "title"))}`,
  );

  // The cycle guard also covers the upsert update path.
  const cyclePut = await req("PUT", "/notes", {
    body: { id: roadmapId, title: "Roadmap", content: "Q1 planning root.", tags: [], parentId: childIds[0] },
    author: SAM,
  });
  const roadmapIntact = await req("GET", `/notes/${String(roadmapId)}`);
  check(
    "PUT cannot make a note a child of its own descendant (422)",
    cyclePut.status === 422 && field<string | null>(roadmapIntact.json, "parentId") === null,
    `status ${cyclePut.status}, parentId ${String(field<string | null>(roadmapIntact.json, "parentId"))}`,
  );

  // --- Duplicate keeps the parent, skips the children --------------------------------

  // Give "Hire" a subtask first, so the copy has something it must NOT take.
  const subtask = await req("POST", "/notes", {
    body: { title: "Scorecard", content: "Subtask under Hire.", parentId: childIds[0] },
    author: SAM,
  });
  const subtaskId = field<string>(subtask.json, "id");

  const dup = await req("POST", `/notes/${String(childIds[0])}/duplicate`, { author: ADA });
  const dupId = field<string>(dup.json, "id");
  const dupGet = await req("GET", `/notes/${String(dupId)}`);
  check(
    "duplicate becomes a sibling (same parent, '(copy)' title)",
    dup.status === 201 &&
      field<string | null>(dup.json, "parentId") === roadmapId &&
      field<string>(dupGet.json, "title") === "Hire (copy)",
    `status ${dup.status}, parentId ${String(field<string | null>(dup.json, "parentId"))}`,
  );

  const dupChildren = await req("GET", `/notes/${String(dupId)}/children`);
  const subtaskAfter = await req("GET", `/notes/${String(subtaskId)}`);
  check(
    "the duplicate's children are empty and the subtask stayed with the original",
    dupChildren.status === 200 &&
      rows(dupChildren).length === 0 &&
      subtaskAfter.status === 200 &&
      field<string | null>(subtaskAfter.json, "parentId") === childIds[0],
    `dup children ${rows(dupChildren).length}, subtask parent ${String(field<string | null>(subtaskAfter.json, "parentId"))}`,
  );

  // Deleting the duplicate leaves the original child in place.
  const delDup = await req("DELETE", `/notes/${String(dupId)}`);
  const originalStill = await req("GET", `/notes/${String(childIds[0])}`);
  check(
    "deleting the duplicate leaves the original child",
    delDup.status === 204 && originalStill.status === 200,
    `del ${delDup.status}, get ${originalStill.status}`,
  );
});
