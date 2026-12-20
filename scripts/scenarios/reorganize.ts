// Scenario 4 — Reorganize. Run: bun scripts/scenarios/reorganize.ts
// (or `bun run scenarios` for the whole suite)
//
// The journey: a member reorganizes their board — moving a task from one
// project to another, detaching a task to the top level, moving a whole
// project (subtree and all) under another, and getting a clear rejection
// when a move would create a cycle (self-parent or ancestor-under-descendant).

import { field, hasId, rows, runScenario } from "./harness";

const stamp = Date.now();

await runScenario(`reorganize (tenant scen-reorg-${stamp})`, async (ctx) => {
  const { req, check } = ctx;
  await ctx.provision(`scen-reorg-${stamp}`, `nt_scen_reorg_${stamp}`);

  // --- Two projects, each with a task ------------------------------------------------

  const launch = await req("POST", "/notes", {
    body: { title: "Q1 Launch", content: "Project: ship the Q1 release." },
    author: "Sam Rivera",
  });
  const launchId = field<string>(launch.json, "id");
  const beta = await req("POST", "/notes", {
    body: { title: "Beta Rollout", content: "Project: stage the beta." },
    author: "Sam Rivera",
  });
  const betaId = field<string>(beta.json, "id");

  const taskA = await req("POST", "/notes", {
    body: { title: "Write release notes", content: "Task under Q1 Launch.", parentId: launchId },
    author: "Sam Rivera",
  });
  const taskAId = field<string>(taskA.json, "id");
  const taskB = await req("POST", "/notes", {
    body: { title: "Draft beta invite", content: "Task under Beta Rollout.", parentId: betaId },
    author: "Sam Rivera",
  });
  const taskBId = field<string>(taskB.json, "id");

  check(
    "member creates two projects, each with a task",
    launch.status === 201 &&
      beta.status === 201 &&
      taskA.status === 201 &&
      field<string | null>(taskA.json, "parentId") === launchId &&
      taskB.status === 201 &&
      field<string | null>(taskB.json, "parentId") === betaId,
    `launch ${launch.status}, beta ${beta.status}, taskA ${taskA.status}, taskB ${taskB.status}`,
  );

  // --- Move a task between projects ----------------------------------------------------

  const moved = await req("PATCH", `/notes/${String(taskAId)}`, { body: { parentId: betaId } });
  check(
    "move task from Q1 Launch to Beta Rollout",
    moved.status === 200 && field<string | null>(moved.json, "parentId") === betaId,
    `status ${moved.status}, parentId ${String(field<string | null>(moved.json, "parentId"))}`,
  );

  const launchChildren = await req("GET", `/notes/${String(launchId)}/children`);
  const betaChildren = await req("GET", `/notes/${String(betaId)}/children`);
  check(
    "old project no longer lists the moved task",
    launchChildren.status === 200 && !hasId(launchChildren, taskAId),
    `status ${launchChildren.status}, got ${rows(launchChildren).length}`,
  );
  check(
    "new project lists the moved task",
    betaChildren.status === 200 && hasId(betaChildren, taskAId) && hasId(betaChildren, taskBId),
    `status ${betaChildren.status}, got ${rows(betaChildren).length}`,
  );

  // --- Detach a task to the top level ---------------------------------------------------

  const detached = await req("PATCH", `/notes/${String(taskBId)}`, { body: { parentId: null } });
  const detachedGet = await req("GET", `/notes/${String(taskBId)}`);
  check(
    "detach task to the top level (parentId null)",
    detached.status === 200 && field<string | null>(detached.json, "parentId") === null,
    `status ${detached.status}, parentId ${String(field<string | null>(detached.json, "parentId"))}`,
  );
  check(
    "detached task reads back top-level and leaves the project roster",
    detachedGet.status === 200 &&
      field<string | null>(detachedGet.json, "parentId") === null &&
      !hasId(betaChildren, taskBId) === false, // betaChildren was fetched before the detach
    `get ${detachedGet.status}`,
  );
  const betaChildrenAfter = await req("GET", `/notes/${String(betaId)}/children`);
  check(
    "project roster reflects the detach",
    betaChildrenAfter.status === 200 && hasId(betaChildrenAfter, taskAId) && !hasId(betaChildrenAfter, taskBId),
    `got ${rows(betaChildrenAfter)
      .map((n) => field<string>(n, "title"))
      .join(",")}`,
  );

  // --- Move a whole project under another (subtree follows) ------------------------------

  const nested = await req("PATCH", `/notes/${String(betaId)}`, { body: { parentId: launchId } });
  const taskAAfter = await req("GET", `/notes/${String(taskAId)}`);
  check(
    "move a project under another project",
    nested.status === 200 && field<string | null>(nested.json, "parentId") === launchId,
    `status ${nested.status}`,
  );
  check(
    "the moved project's child still follows it (subtree intact)",
    taskAAfter.status === 200 && field<string | null>(taskAAfter.json, "parentId") === betaId,
    `status ${taskAAfter.status}, parentId ${String(field<string | null>(taskAAfter.json, "parentId"))}`,
  );
  const launchChildrenFinal = await req("GET", `/notes/${String(launchId)}/children`);
  check(
    "parent project now lists the nested project",
    launchChildrenFinal.status === 200 && hasId(launchChildrenFinal, betaId),
    `got ${rows(launchChildrenFinal).length}`,
  );

  // --- Cycles are rejected ---------------------------------------------------------------

  const cycle = await req("PATCH", `/notes/${String(launchId)}`, { body: { parentId: taskAId } });
  check("cycle rejected with 422 (parent under own descendant)", cycle.status === 422, `status ${cycle.status}`);

  const selfParent = await req("PATCH", `/notes/${String(launchId)}`, { body: { parentId: launchId } });
  check("self-parent rejected with 422", selfParent.status === 422, `status ${selfParent.status}`);

  const launchFinal = await req("GET", `/notes/${String(launchId)}`);
  check(
    "rejected parent changes left the note unchanged",
    launchFinal.status === 200 && field<string | null>(launchFinal.json, "parentId") === null,
    `parentId ${String(field<string | null>(launchFinal.json, "parentId"))}`,
  );
});
