// Scenario 3 — Task triage. Run: bun scripts/scenarios/task-triage.ts
// (or `bun run scenarios` for the whole suite)
//
// The journey: a member captures tasks as notes, tags them as work moves
// through triage (open → done), finds the newest task with a find-last query,
// and deletes a completed task — its subtask survives, detached.

import { field, hasId, rows, runScenario } from "./harness";

const stamp = Date.now();

await runScenario(`task-triage (tenant scen-tasks-${stamp})`, async (ctx) => {
  const { req, check } = ctx;
  await ctx.provision(`scen-tasks-${stamp}`, `nt_scen_tasks_${stamp}`);

  // --- Capture the day's tasks ----------------------------------------------------

  const titles = ["Fix flaky login test", "Update onboarding docs", "Ship billing webhook"];
  const taskIds: string[] = [];
  for (const title of titles) {
    const created = await req("POST", "/notes", {
      body: { title, content: `Task: ${title.toLowerCase()}.`, tags: ["task"] },
      author: "Sam Rivera",
    });
    const id = field<string>(created.json, "id");
    if (created.status !== 201 || typeof id !== "string") {
      check(`capture task "${title}"`, false, `status ${created.status}`);
      return;
    }
    taskIds.push(id);
  }
  check("member captures three tasks", taskIds.length === 3, `got ${taskIds.length}`);

  // --- Triage by tags ---------------------------------------------------------------

  const openTasks = await req("GET", "/notes?tag=task");
  check(
    "tag filter: every open task is found by tag=task",
    openTasks.status === 200 && taskIds.every((id) => hasId(openTasks, id)),
    `status ${openTasks.status}, got ${rows(openTasks).length}`,
  );

  // Mark the first task done by retagging it (PATCH tags replaces the set).
  const doneId = taskIds[0];
  const retagged = await req("PATCH", `/notes/${String(doneId)}`, { body: { tags: ["task", "done"] } });
  const retaggedTags = field<string[]>(retagged.json, "tags") ?? [];
  check(
    "triage: retag a task as done",
    retagged.status === 200 && retaggedTags.includes("task") && retaggedTags.includes("done"),
    `status ${retagged.status}, tags ${JSON.stringify(retaggedTags)}`,
  );

  const doneTasks = await req("GET", "/notes?tag=done");
  check(
    "tag filter: tag=done returns exactly the completed task",
    doneTasks.status === 200 && rows(doneTasks).length === 1 && hasId(doneTasks, doneId),
    `got ${rows(doneTasks).length}`,
  );

  const stillOpen = await req("GET", "/notes?tag=task&limit=50");
  check(
    "tag filter: the task keeps its task tag after triage",
    stillOpen.status === 200 && taskIds.every((id) => hasId(stillOpen, id)),
    `got ${rows(stillOpen).length}`,
  );

  // --- A subtask under the done task, then find-last ---------------------------------

  const subtask = await req("POST", "/notes", {
    body: {
      title: "Add regression test for login",
      content: "Subtask: cover the flaky login path so it cannot regress.",
      tags: ["task", "subtask"],
      parentId: doneId,
    },
    author: "Sam Rivera",
  });
  const subtaskId = field<string>(subtask.json, "id");
  check(
    "subtask created under the done task",
    subtask.status === 201 && field<string | null>(subtask.json, "parentId") === doneId,
    `status ${subtask.status}`,
  );

  // Find-last: limit=1 on the created_at desc ordering returns the newest note.
  // Sleep a beat first so the subtask's timestamp cannot tie with the next note's.
  await Bun.sleep(10);
  const newest = await req("POST", "/notes", {
    body: { title: "Triage the inbox", content: "Last captured task of the session.", tags: ["task"] },
    author: "Sam Rivera",
  });
  const newestId = field<string>(newest.json, "id");
  const lastNote = await req("GET", "/notes?limit=1");
  check(
    "find last: limit=1 returns the newest task",
    newest.status === 201 &&
      typeof newestId === "string" &&
      lastNote.status === 200 &&
      rows(lastNote).length === 1 &&
      field<string>(rows(lastNote)[0], "id") === newestId,
    `status ${lastNote.status}, got ${JSON.stringify(rows(lastNote).map((n) => field<string>(n, "title")))}`,
  );

  // --- Delete the completed task: the subtask survives, detached --------------------

  const deleted = await req("DELETE", `/notes/${String(doneId)}`);
  const goneAgain = await req("GET", `/notes/${String(doneId)}`);
  const subtaskAfter = await req("GET", `/notes/${String(subtaskId ?? "")}`);
  check(
    "delete completed task",
    deleted.status === 204 && goneAgain.status === 404,
    `delete ${deleted.status}, get ${goneAgain.status}`,
  );
  check(
    "subtask survives the delete, detached",
    subtaskAfter.status === 200 && field<string | null>(subtaskAfter.json, "parentId") === null,
    `status ${subtaskAfter.status}, parentId ${String(field<string | null>(subtaskAfter.json, "parentId"))}`,
  );

  const doneAfterDelete = await req("GET", "/notes?tag=done");
  check(
    "tag=done is empty after the delete",
    doneAfterDelete.status === 200 && rows(doneAfterDelete).length === 0,
    `got ${rows(doneAfterDelete).length}`,
  );

  // The remaining tasks are all still there and findable.
  const remaining = await req("GET", "/notes?tag=task&limit=50");
  check(
    "remaining tasks untouched by the delete",
    remaining.status === 200 &&
      taskIds.slice(1).every((id) => hasId(remaining, id)) &&
      hasId(remaining, newestId) &&
      !hasId(remaining, doneId),
    `got ${rows(remaining).length}`,
  );
});
