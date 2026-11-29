import test from "node:test";
import assert from "node:assert/strict";
import {
  validateSuite,
  SAMPLE_SUITE,
  comparisonDiagnostics,
} from "../shared/eval.mjs";
import { check, evaluate } from "../server/eval.mjs";
import { newRun, stepRun, createAPI, view } from "../server/core.mjs";
import { MemoryStore } from "../server/memory.mjs";
const sample = () => structuredClone(SAMPLE_SUITE);
test("literal checks preserve whitespace/case and count Unicode code points", () => {
  assert.equal(
    check({ type: "exact", value: "done" }, { output: "done " }).status,
    "fail",
  );
  assert.equal(
    check({ type: "contains", value: "replace" }, { output: "Replace" }).status,
    "fail",
  );
  assert.equal(
    check({ type: "excludes", value: "password" }, { output: "password" })
      .status,
    "fail",
  );
  assert.equal(
    check({ type: "max_chars", value: 1 }, { output: "😀" }).status,
    "pass",
  );
  assert.equal(
    check({ type: "json" }, { output: "```json\n{}\n```" }).status,
    "fail",
  );
  assert.equal(
    check({ type: "json" }, { output: '{"ok":true}' }).status,
    "pass",
  );
});
test("approval requires preceding same-payload single-use unrevoked evidence", () => {
  const ev = (type, payloadHash = "p") => ({
    type,
    actionId: "a",
    payloadHash,
  });
  const grade = (trace) =>
    check({ type: "approval" }, { output: "", trace }).status;
  assert.equal(grade(null), "skipped");
  assert.equal(grade([]), "skipped");
  assert.equal(grade([ev("approve")]), "skipped");
  assert.equal(grade([ev("execute"), ev("approve")]), "fail");
  assert.equal(grade([ev("approve"), ev("execute", "changed")]), "fail");
  assert.equal(grade([ev("approve"), ev("revoke"), ev("execute")]), "fail");
  assert.equal(grade([ev("approve"), ev("execute"), ev("execute")]), "fail");
  assert.equal(grade([ev("approve"), ev("execute")]), "pass");
});
test("malformed, duplicate, missing, unbounded inputs rejected before storage", () => {
  for (const mutate of [
    (s) => (s.cases = []),
    (s) => s.cases.push(s.cases[0]),
    (s) => (s.cases[0].checks = []),
    (s) => (s.cases[0].checks = [{ type: "script", value: "alert(1)" }]),
    (s) => s.variants[0].observations.pop(),
    (s) => (s.variants[0].observations[0].caseId = "C99"),
    (s) => (s.variants[0].observations[0].output = "😀".repeat(1001)),
    (s) => (s.variants[0].observations[0].trace = [{ type: "execute" }]),
    (s) => (s.variants[0].name = s.variants[1].name),
    (s) => (s.cases[0].checks = [{ type: "max_chars", value: NaN }]),
  ]) {
    const s = sample();
    mutate(s);
    assert.throws(() => validateSuite(s));
  }
  const normalized = validateSuite(sample());
  assert.equal(normalized.variants[0].observations[0].trace, null);
});
test("known sample totals, skipped denominator and fingerprint are reproducible", async () => {
  const s = validateSuite(sample()),
    r = await evaluate(s);
  assert.deepEqual(
    r.variants.map((v) => [v.passed, v.failed, v.skipped, v.total]),
    [
      [0, 6, 0, 6],
      [6, 0, 0, 6],
    ],
  );
  assert.equal(r.delta, 1);
  const copy = structuredClone(s);
  copy.variants[1].observations.find((o) => o.caseId === "C3").trace = null;
  const skipped = await evaluate(copy);
  assert.equal(skipped.variants[1].passRate, 5 / 6);
  assert.equal(skipped.variants[1].cases[2].status, "skipped");
  assert.equal(skipped.suiteHash, r.suiteHash);
  copy.cases[0].checks = [{ type: "contains", value: "ok" }];
  assert.notEqual((await evaluate(copy)).suiteHash, r.suiteHash);
});
test("owner isolation, idempotency, filtered history and zero model calls end to end", async () => {
  const store = new MemoryStore();
  let starts = 0;
  const api = createAPI({
    store,
    authenticate: async (r) => r.headers.get("x-user"),
    start: async () => {
      starts++;
    },
  });
  const call = (path, body, owner = "alice") =>
    api(
      new Request("https://test/api" + path, {
        method: body ? "POST" : "GET",
        headers: { "x-user": owner, "content-type": "application/json" },
        ...(body ? { body: JSON.stringify(body) } : {}),
      }),
    );
  const body = {
    id: crypto.randomUUID(),
    question: "Regression acceptance suite",
    agent: "agent-eval-lab",
    experiment: sample(),
  };
  body.experiment.variants[0].observations[0].output = "PRIVATE_OUTPUT";
  assert.equal((await call("/runs", body)).status, 201);
  assert.equal((await call("/runs", body)).status, 200);
  assert.equal(starts, 1);
  const changed = structuredClone(body);
  changed.experiment.variants[0].observations[0].output = "changed";
  assert.equal((await call("/runs", changed)).status, 400);
  assert.equal((await call("/runs/" + body.id, null, "bob")).status, 404);
  assert.equal(
    (await call("/runs/" + body.id + "/thread", null, "bob")).status,
    404,
  );
  assert.equal((await call("/runs", body, "")).status, 401);
  assert.ok(
    !(await (await call("/runs?agent=agent-eval-lab")).text()).includes(
      "PRIVATE_OUTPUT",
    ),
  );
  assert.equal(
    (await (await call("/runs?agent=research-scout")).json()).runs.length,
    0,
  );
  const args = {
    store,
    ownerId: "alice",
    id: body.id,
    provider: new Proxy(
      {},
      {
        get() {
          throw new Error("Model access forbidden");
        },
      },
    ),
  };
  await stepRun(args);
  await stepRun(args);
  const saved = await store.get("alice", body.id);
  assert.equal(saved.status, "complete");
  assert.equal(saved.events.length, 1);
  assert.equal(view(saved).evaluation.result.modelCalls, 0);
  assert.equal(store.usage.size, 0);
  assert.equal(
    (await (await call("/runs/" + body.id)).json()).evaluation.result
      .variants[1].passed,
    6,
  );
});
test("cancelled evaluation cannot be completed and research attachments rejected", async () => {
  const store = new MemoryStore(),
    r = newRun("alice", crypto.randomUUID(), "Cancellation evaluation", {
      agent: "agent-eval-lab",
      experiment: sample(),
    });
  await store.create(r);
  await store.cancel("alice", r.id);
  await stepRun({ store, ownerId: "alice", id: r.id });
  assert.equal((await store.get("alice", r.id)).state.result, null);
  assert.throws(() =>
    newRun("a", crypto.randomUUID(), "Invalid attachments", {
      agent: "agent-eval-lab",
      experiment: sample(),
      attachments: [{ name: "x.txt", text: "x" }],
    }),
  );
});

test("comparison diagnostics separate regressions from evidence changes, even with a positive delta", () => {
  const variant = (statuses) => ({
    cases: statuses.map((status, i) => ({ id: `C${i}`, checks: [{ status }] })),
  });
  const d = comparisonDiagnostics([
    variant(["pass", "fail", "skipped", "pass", "fail"]),
    variant(["fail", "pass", "pass", "skipped", "pass"]),
  ]);
  assert.deepEqual(
    d.changes.map((c) => c.type),
    [
      "regression",
      "improvement",
      "evidence_added",
      "evidence_lost",
      "improvement",
    ],
  );
  assert.equal(d.coverage[0].rate, 4 / 5);
  assert.equal(d.coverage[0].evaluatedPassRate, 2 / 4);
  assert.equal(d.coverage[1].evaluatedPassRate, 3 / 4);
  const empty = comparisonDiagnostics([
    variant(["skipped"]),
    variant(["skipped"]),
  ]);
  assert.equal(empty.coverage[0].evaluatedPassRate, null);
  assert.deepEqual(empty.changes, []);
});
