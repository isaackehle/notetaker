// Scenario 5 — Two teams, one server. Run: bun scripts/scenarios/two-teams.ts
// (or `bun run scenarios` for the whole suite)
//
// The journey: two small teams share one notetaker server. Each team works in
// parallel with its own API key and its own members; neither team can see,
// read, or build on the other's notes — in either direction — and each team's
// member roster is exactly its own.

import { field, hasId, rows, runScenario } from "./harness";

const stamp = Date.now();

await runScenario(`two-teams (tenants scen-team-a-${stamp} / scen-team-b-${stamp})`, async (ctx) => {
  const { req, check } = ctx;
  const keyA = `nt_scen_team_a_${stamp}`;
  const keyB = `nt_scen_team_b_${stamp}`;
  await ctx.provision(`scen-team-a-${stamp}`, keyA);
  await ctx.provision(`scen-team-b-${stamp}`, keyB);

  // --- Both teams work in parallel -------------------------------------------------

  // Team A: Ana plans the sprint, Bo writes an incident postmortem.
  const anaNote = await req("POST", "/notes", {
    body: { title: "Sprint 42 plan", content: "Ana's plan for the next two weeks.", tags: ["planning"] },
    apiKey: keyA,
    author: "Ana Ruiz",
  });
  const anaId = field<string>(anaNote.json, "id");
  const boNote = await req("POST", "/notes", {
    body: { title: "Incident postmortem", content: "Bo's writeup of the Tuesday outage.", tags: ["incident"] },
    apiKey: keyA,
    author: "Bo Nguyen",
  });
  const boId = field<string>(boNote.json, "id");

  // Team B: Calie writes a note with the SAME title as Ana's — a perfect
  // cross-tenant leak would show up as two "Sprint 42 plan" notes for one team.
  const calieNote = await req("POST", "/notes", {
    body: { title: "Sprint 42 plan", content: "Calie's parallel plan for her team.", tags: ["planning"] },
    apiKey: keyB,
    author: "Calie Chen",
  });
  const calieId = field<string>(calieNote.json, "id");
  const createsOk =
    anaNote.status === 201 &&
    boNote.status === 201 &&
    calieNote.status === 201 &&
    typeof anaId === "string" &&
    typeof boId === "string" &&
    typeof calieId === "string";
  check(
    "both teams create notes in parallel",
    createsOk,
    `a ${anaNote.status}/${boNote.status}, b ${calieNote.status}`,
  );

  // --- Each team sees only its own work ----------------------------------------------

  const listA = await req("GET", "/notes?limit=50", { apiKey: keyA });
  const listB = await req("GET", "/notes?limit=50", { apiKey: keyB });
  check(
    "team A lists only its own two notes",
    listA.status === 200 && rows(listA).length === 2 && hasId(listA, anaId) && hasId(listA, boId),
    `got ${rows(listA).length}`,
  );
  check(
    "team B lists only its own note",
    listB.status === 200 && rows(listB).length === 1 && hasId(listB, calieId),
    `got ${rows(listB).length}`,
  );

  // Same-title isolation: team A searching "sprint" finds only Ana's note, never
  // Calie's identical-titled one.
  const searchA = await req("GET", "/notes?search=sprint", { apiKey: keyA });
  check(
    "search in team A never surfaces team B's same-titled note",
    searchA.status === 200 && rows(searchA).length === 1 && hasId(searchA, anaId) && !hasId(searchA, calieId),
    `got ${rows(searchA).length}`,
  );

  // --- Isolation, both directions ------------------------------------------------------

  const aGetByB = await req("GET", `/notes/${String(anaId)}`, { apiKey: keyB });
  const bGetByA = await req("GET", `/notes/${String(calieId)}`, { apiKey: keyA });
  const aChildrenByB = await req("GET", `/notes/${String(anaId)}/children`, { apiKey: keyB });
  const crossParent = await req("POST", "/notes", {
    body: { title: "Stowaway", content: "tries to file under team A's note", parentId: anaId },
    apiKey: keyB,
  });
  // Upsert with team A's note id: the id exists, but in another tenant — the
  // store's tenant-scoped conflict clause yields zero rows, so the API must
  // answer 404 (not 500, and never write into team A's note).
  const crossUpsert = await req("PUT", "/notes", {
    body: { id: anaId, title: "Hijacked", content: "tries to overwrite team A's note" },
    apiKey: keyB,
  });
  check(
    "team B cannot read team A's notes (get + children 404)",
    aGetByB.status === 404 && bGetByA.status === 404 && aChildrenByB.status === 404,
    `get a-by-b ${aGetByB.status}, get b-by-a ${bGetByA.status}, children ${aChildrenByB.status}`,
  );
  check(
    "team B cannot build on team A's notes (cross-tenant parent rejected)",
    crossParent.status === 422,
    `status ${crossParent.status}`,
  );
  check(
    "team B cannot upsert over team A's note (404, not 500)",
    crossUpsert.status === 404,
    `status ${crossUpsert.status}`,
  );

  // The rejected writes left no trace in either tenant: both lists still hold
  // exactly the notes each team created (a stowaway in B would make it 2), and
  // team A's note still carries Ana's title, not the hijack attempt's.
  const listAAfter = await req("GET", "/notes?limit=50", { apiKey: keyA });
  const listBAfter = await req("GET", "/notes?limit=50", { apiKey: keyB });
  const anaAfter = rows(listAAfter).find((row) => field<string>(row, "id") === anaId);
  check(
    "rejected cross-tenant writes left no trace",
    rows(listAAfter).length === 2 &&
      rows(listBAfter).length === 1 &&
      field<string>(anaAfter, "title") === "Sprint 42 plan" &&
      field<string>(anaAfter, "content") === "Ana's plan for the next two weeks.",
    `a ${rows(listAAfter).length}, b ${rows(listBAfter).length}, title ${String(field<string>(anaAfter, "title"))}`,
  );

  // --- Members are per team ---------------------------------------------------------------

  // Register each author under their team name so the /members roster reflects
  // who belongs to which team. The team name must match the tenant slug so
  // the team links to the tenant.
  const slugA = `scen-team-a-${stamp}`;
  const slugB = `scen-team-b-${stamp}`;
  const regAna = await req("POST", "/register", {
    apiKey: null,
    body: { teamName: slugA, userName: "Ana Ruiz" },
  });
  const regBo = await req("POST", "/register", {
    apiKey: null,
    body: { teamName: slugA, userName: "Bo Nguyen" },
  });
  const regCalie = await req("POST", "/register", {
    apiKey: null,
    body: { teamName: slugB, userName: "Calie Chen" },
  });
  check(
    "register all three authors",
    regAna.status === 201 && regBo.status === 201 && regCalie.status === 201,
    `ana ${regAna.status}, bo ${regBo.status}, calie ${regCalie.status}`,
  );

  const membersA = await req("GET", "/members", { apiKey: keyA });
  const membersB = await req("GET", "/members", { apiKey: keyB });
  const namesA = rows(membersA).map((member) => field<string>(member, "name"));
  const namesB = rows(membersB).map((member) => field<string>(member, "name"));
  check(
    "team A's roster is exactly its own members",
    membersA.status === 200 &&
      namesA.length === 2 &&
      namesA.includes("anaruiz") &&
      namesA.includes("bonguyen") &&
      !namesA.includes("caliechen"),
    `got ${JSON.stringify(namesA)}`,
  );
  check(
    "team B's roster is exactly its own members",
    membersB.status === 200 && namesB.length === 1 && namesB.includes("caliechen") && !namesB.includes("anaruiz"),
    `got ${JSON.stringify(namesB)}`,
  );
});
