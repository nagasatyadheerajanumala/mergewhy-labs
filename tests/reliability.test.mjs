import test from "node:test";
import assert from "node:assert/strict";
import { checkpoint, branch } from "../projects/reliability-lab/experiment.mjs";
for (const [fault, policy, writes, result, attempts] of [
  ["none", "stop", 1, "confirmed", 1],
  ["none", "reconcile", 1, "confirmed", 1],
  ["before", "stop", 0, "timeout", 1],
  ["before", "reconcile", 1, "confirmed", 2],
  ["after", "stop", 1, "timeout", 1],
  ["after", "reconcile", 1, "confirmed", 1],
  ["revoked-in-flight", "stop", 0, "timeout", 1],
  ["revoked-in-flight", "reconcile", 0, "blocked", 1],
  ["revoked", "stop", 0, "blocked", 1],
  ["revoked", "reconcile", 0, "blocked", 1],
])
  test("Action Review: " + fault + " / " + policy, async () => {
    const start = await checkpoint(),
      copy = structuredClone(start);
    const r = await branch(start, fault, policy);
    assert.deepEqual(start, copy);
    assert.equal(r.fired, fault !== "none");
    assert.equal(r.writes, writes);
    assert.equal(r.revision, writes);
    assert.equal(r.task, writes ? "done" : "in_progress");
    assert.equal(r.result, result);
    assert.equal(r.attempts, attempts);
  });
