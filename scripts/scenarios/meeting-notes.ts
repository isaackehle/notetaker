// Scenario 1 — Meeting notes. Run: bun scripts/scenarios/meeting-notes.ts
// (or `bun run scenarios` for the whole suite)
//
// The journey: a team member captures a meeting note, the team files tagged
// follow-ups under it (one created directly under the meeting, one filed in
// later via a parent change), and a teammate finds them again the way people
// actually search — by keyword, by author, and by the day it happened.

import { field, hasId, rows, runScenario } from "./harness";

const stamp = Date.now();

await runScenario(`meeting-notes (tenant scen-meeting-${stamp})`, async (ctx) => {
  const { req, check } = ctx;
  await ctx.provision(`scen-meeting-${stamp}`, `nt_scen_meeting_${stamp}`);

  // --- Maya captures the meeting -------------------------------------------------

  const meeting = await req("POST", "/notes", {
    body: {
      title: "Weekly team sync",
      content: "Discussed the Q3 roadmap, the launch checklist, and hiring for the platform team.",
      tags: ["meeting", "team-sync"],
    },
    author: "Maya Torres",
  });
  const meetingId = field<string>(meeting.json, "id");
  check(
    "member captures a meeting note",
    meeting.status === 201 &&
      typeof meetingId === "string" &&
      field<string | null>(meeting.json, "parentId") === null &&
      field<string>(meeting.json, "author") === "mayatorres",
    `status ${meeting.status}, author ${String(field<string>(meeting.json, "author"))}`,
  );

  // --- Follow-ups: one created under the meeting, one filed in later --------------

  const roadmapFollowUp = await req("POST", "/notes", {
    body: {
      title: "Follow up: send the roadmap draft",
      content: "Draft the Q3 roadmap outline and share it before Thursday.",
      tags: ["follow-up"],
      parentId: meetingId,
    },
    author: "Maya Torres",
  });
  const roadmapId = field<string>(roadmapFollowUp.json, "id");
  check(
    "follow-up created directly under the meeting",
    roadmapFollowUp.status === 201 && field<string | null>(roadmapFollowUp.json, "parentId") === meetingId,
    `status ${roadmapFollowUp.status}`,
  );

  // Devon captures a prep note top-level, then files it under the meeting —
  // "add child" seen from the child's side (PATCH parentId).
  const prepNote = await req("POST", "/notes", {
    body: {
      title: "Launch checklist prep",
      content: "Collect the launch checklist items Devon owns before the sync.",
      tags: ["prep"],
    },
    author: "Devon Park",
  });
  const prepId = field<string>(prepNote.json, "id");
  check("teammate captures a prep note (top level)", prepNote.status === 201 && typeof prepId === "string");

  const filed = await req("PATCH", `/notes/${String(prepId)}`, { body: { parentId: meetingId } });
  check(
    "teammate files the prep note under the meeting (add child)",
    filed.status === 200 && field<string | null>(filed.json, "parentId") === meetingId,
    `status ${filed.status}`,
  );

  // The meeting now has exactly two direct children, visible both ways.
  const childrenEndpoint = await req("GET", `/notes/${String(meetingId)}/children`);
  const childrenByFilter = await req("GET", `/notes?parentId=${String(meetingId)}`);
  const childIds = [roadmapId, prepId];
  check(
    "children endpoint and parentId filter list both follow-ups",
    childrenEndpoint.status === 200 &&
      rows(childrenEndpoint).length === 2 &&
      childIds.every((id) => hasId(childrenEndpoint, id)) &&
      childrenByFilter.status === 200 &&
      rows(childrenByFilter).length === 2 &&
      childIds.every((id) => hasId(childrenByFilter, id)),
    `endpoint ${rows(childrenEndpoint).length}, filter ${rows(childrenByFilter).length}`,
  );

  // --- Devon finds them again ------------------------------------------------------

  // By keyword: "roadmap" appears in the meeting content and the follow-up title.
  const bySearch = await req("GET", "/notes?search=roadmap");
  check(
    "teammate finds the meeting and its follow-up via search",
    bySearch.status === 200 && hasId(bySearch, meetingId) && hasId(bySearch, roadmapId),
    `status ${bySearch.status}, got ${rows(bySearch).length}`,
  );

  // By author: each member's own notes, with the name normalized server-side.
  const mayaNotes = await req("GET", "/notes?author=Maya Torres");
  const devonNotes = await req("GET", "/notes?author=devonpark");
  check(
    "find via author returns each member's notes (name normalized)",
    mayaNotes.status === 200 &&
      rows(mayaNotes).length === 2 &&
      hasId(mayaNotes, meetingId) &&
      hasId(mayaNotes, roadmapId) &&
      devonNotes.status === 200 &&
      rows(devonNotes).length === 1 &&
      hasId(devonNotes, prepId),
    `maya ${rows(mayaNotes).length}, devon ${rows(devonNotes).length}`,
  );

  // By date: a window covering today finds all three; a window that starts in
  // the future finds none of them (the filter works, it doesn't just return
  // everything). Bounds are ±1 day so the checks never depend on sub-millisecond
  // clock or timestamp precision.
  const dayMs = 24 * 60 * 60 * 1000;
  const dayAgo = new Date(Date.now() - dayMs).toISOString();
  const dayLater = new Date(Date.now() + dayMs).toISOString();
  const inWindow = await req("GET", `/notes?from=${encodeURIComponent(dayAgo)}&to=${encodeURIComponent(dayLater)}`);
  const futureWindow = await req("GET", `/notes?from=${encodeURIComponent(dayLater)}`);
  const allThree = [meetingId, roadmapId, prepId];
  check(
    "find many via date: today's window finds all three notes",
    inWindow.status === 200 && allThree.every((id) => hasId(inWindow, id)),
    `status ${inWindow.status}, got ${rows(inWindow).length}`,
  );
  check(
    "find many via date: a future-only window excludes them",
    futureWindow.status === 200 && allThree.every((id) => !hasId(futureWindow, id)),
    `status ${futureWindow.status}`,
  );

  // Register the two authors so the /members roster reflects who wrote what.
  // The team name must match the tenant slug so the team links to the tenant.
  const slug = `scen-meeting-${stamp}`;
  const regMaya = await req("POST", "/register", {
    apiKey: null,
    body: { teamName: slug, userName: "Maya Torres" },
  });
  const regDevon = await req("POST", "/register", {
    apiKey: null,
    body: { teamName: slug, userName: "Devon Park" },
  });
  check(
    "register both authors",
    regMaya.status === 201 && regDevon.status === 201,
    `maya ${regMaya.status}, devon ${regDevon.status}`,
  );

  const members = await req("GET", "/members");
  const memberNames = rows(members).map((member) => field<string>(member, "name"));
  check(
    "team members list shows both authors",
    members.status === 200 && memberNames.includes("mayatorres") && memberNames.includes("devonpark"),
    `got ${JSON.stringify(memberNames)}`,
  );
});
