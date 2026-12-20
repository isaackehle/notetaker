// Run every user-journey scenario. Usage: bun run scenarios
//
// Each scenario runs as its own subprocess (its own server, DB pool, tenants)
// so one scenario's failure can't take down the others. Exit code is the
// number of failed scenarios (capped at 125 so it never collides with signal
// exit codes); 0 means the whole suite passed.

import { join } from "node:path";

const scenarios = ["meeting-notes", "task-triage", "two-teams", "reorganize", "scale-up"];

const results: { name: string; code: number }[] = [];
for (const name of scenarios) {
  console.log(`\n=== scenario: ${name} ===\n`);
  const proc = Bun.spawn(["bun", join(import.meta.dir, `${name}.ts`)], {
    stdout: "inherit",
    stderr: "inherit",
  });
  results.push({ name, code: await proc.exited });
}

const failed = results.filter((result) => result.code !== 0);
console.log("\n=== scenario suite summary ===");
for (const result of results) {
  console.log(`  ${result.code === 0 ? "pass" : "FAIL"}  ${result.name}`);
}
if (failed.length > 0) {
  console.log(`\n${failed.length}/${results.length} scenarios FAILED`);
  process.exit(Math.min(failed.length, 125));
}
console.log(`\nall ${results.length} scenarios passed`);
