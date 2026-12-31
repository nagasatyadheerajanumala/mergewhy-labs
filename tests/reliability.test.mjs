import test from "node:test";
import assert from "node:assert/strict";
import {
  checkpoint,
  branch,
  simulate,
} from "../projects/reliability-lab/experiment.mjs";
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
for (const fault of ["before", "after", "revoked-in-flight"])
  test("Fork from timeout: " + fault, async () => {
    const start = await checkpoint();
    const baseline = await simulate(start, fault, "stop");
    const original = structuredClone(baseline);
    const frame = baseline.frames[2];
    const fork = await simulate(start, fault, "reconcile", frame);
    const full = await simulate(start, fault, "reconcile");
    assert.deepEqual(fork.outcome, full.outcome);
    assert.equal(fork.frames[0].label, "Read back");
    assert.equal(fork.frames[0].writes, fault === "after" ? 1 : 0);
    assert.deepEqual(baseline, original);
    await assert.rejects(
      simulate(start, "none", "reconcile", frame),
      /Invalid recovery checkpoint/,
    );
    await assert.rejects(
      simulate(start, fault, "reconcile", baseline.frames[0]),
      /Invalid recovery checkpoint/,
    );
  });
