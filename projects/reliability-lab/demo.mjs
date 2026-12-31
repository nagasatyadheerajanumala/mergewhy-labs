import { checkpoint, branch } from "./experiment.mjs";
const start = await checkpoint();
const rows = [];
for (const fault of [
  "none",
  "before",
  "after",
  "revoked",
  "revoked-in-flight",
]) {
  for (const policy of ["stop", "reconcile"])
    rows.push(await branch(start, fault, policy));
}
if (process.argv.includes("--json")) console.log(JSON.stringify(rows, null, 2));
else
  console.table(
    rows.map(({ trace, ...r }) => ({ ...r, trace: trace.join(" → ") })),
  );
