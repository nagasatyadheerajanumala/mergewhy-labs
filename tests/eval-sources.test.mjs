import test from "node:test";
import assert from "node:assert/strict";
import { MemoryStore } from "../server/memory.mjs";
import { newRun, createAPI, stepRun } from "../server/core.mjs";
import { prepareSources } from "../server/eval-sources.mjs";
import { evaluate } from "../server/eval.mjs";
import { SAMPLE_EXPERIMENT } from "../shared/retrieval.mjs";
function source(agent, owner = "alice") {
  const r = newRun(
    owner,
    crypto.randomUUID(),
    "Identical task for comparison",
    {
      agent,
      ...(agent === "retrieval-lab"
        ? { experiment: structuredClone(SAMPLE_EXPERIMENT) }
        : {}),
    },
  );
  r.status = "complete";
  r.version = 1;
  if (agent === "research-scout")
    Object.assign(r.state, {
      sources: [
        { id: "S1", title: "Source", url: "https://example.com", passages: [] },
      ],
      claims: [
        {
          id: "CL1",
          claim: "Test claim",
          verdict: "supported",
          evidence: [{ source_id: "S1" }],
        },
      ],
    });
  if (agent === "action-review")
    r.events = [
      { stage: "approve", status: "complete", input: { digest: "p" } },
      { stage: "execute", status: "complete", input: { digest: "p" } },
    ];
  if (agent === "retrieval-lab")
    r.state.result = {
      datasetHash: "same-fixture",
      topK: 3,
      model: "fixture-only",
      aggregate: {},
      queries: [
        {
          id: "Q1",
          rankings: {
            keyword: [{ id: "D1", score: 1 }],
            vector: [{ id: "D1", score: 1 }],
            hybrid: [{ id: "D1", score: 1 }],
          },
          metrics: {
            keyword: { hits: 1 },
            vector: { hits: 1 },
            hybrid: { hits: 1 },
          },
        },
      ],
    };
  return r;
}
function seed(store, ...runs) {
  for (const r of runs) store.runs.set(r.ownerId + ":" + r.id, r);
}
test("saved-run adapters compare source records for all three agent types", async () => {
  for (const agent of ["research-scout", "action-review", "retrieval-lab"]) {
    const store = new MemoryStore(),
      a = source(agent),
      b = source(agent);
    seed(store, a, b);
    const p = await prepareSources(store, "alice", [a.id, b.id]);
    const result = await evaluate(p.experiment);
    assert.equal(result.variants[0].failed, 0);
    assert.equal(p.sources[0].id, a.id);
    assert.equal(p.sources[0].version, 1);
    assert.equal(p.sources[0].outputHash.length, 64);
    assert.equal(p.warnings.length, 0);
  }
});
test("privacy, duplicate IDs, mixed agents, live runs, expiry and stale versions rejected", async () => {
  const store = new MemoryStore(),
    a = source("research-scout"),
    b = source("research-scout", "bob"),
    c = source("action-review");
  seed(store, a, b, c);
  await assert.rejects(
    () => prepareSources(store, "alice", [a.id, b.id]),
    (e) => e.status === 404,
  );
  await assert.rejects(() => prepareSources(store, "alice", [a.id, a.id]));
  await assert.rejects(
    () => prepareSources(store, "alice", [a.id, c.id]),
    /same agent/,
  );
  const d = source("research-scout");
  seed(store, d);
  d.status = "running";
  await assert.rejects(
    () => prepareSources(store, "alice", [a.id, d.id]),
    /finished/,
  );
  d.status = "complete";
  await assert.rejects(
    () => prepareSources(store, "alice", [a.id, d.id], [1, 0]),
    (e) => e.status === 409,
  );
  d.expiresAt = 0;
  await assert.rejects(
    () => prepareSources(store, "alice", [a.id, d.id]),
    (e) => e.status === 404,
  );
});
test("different research inputs warn and retrieval mismatches block", async () => {
  const store = new MemoryStore(),
    a = source("research-scout"),
    b = source("research-scout");
  b.question = "Different research question";
  seed(store, a, b);
  assert.equal(
    (await prepareSources(store, "alice", [a.id, b.id])).warnings.length,
    1,
  );
  const c = source("retrieval-lab"),
    d = source("retrieval-lab");
  seed(store, c, d);
  d.state.result.topK = 1;
  await assert.rejects(
    () => prepareSources(store, "alice", [c.id, d.id]),
    /same dataset/,
  );
  d.state.result.topK = 3;
  d.state.result.datasetHash = "changed";
  await assert.rejects(
    () => prepareSources(store, "alice", [c.id, d.id]),
    /same dataset/,
  );
});
test("source checks fail missing references and skip absent labels or execution", async () => {
  const store = new MemoryStore(),
    a = source("research-scout"),
    b = source("research-scout");
  b.state.claims[0].evidence[0].source_id = "invented";
  seed(store, a, b);
  let p = await prepareSources(store, "alice", [a.id, b.id]);
  assert.equal((await evaluate(p.experiment)).variants[1].failed, 1);
  const c = source("retrieval-lab"),
    d = source("retrieval-lab");
  d.state.result.queries[0].metrics = {
    keyword: null,
    vector: null,
    hybrid: null,
  };
  seed(store, c, d);
  p = await prepareSources(store, "alice", [c.id, d.id]);
  assert.equal((await evaluate(p.experiment)).variants[1].skipped, 3);
  const e = source("action-review"),
    f = source("action-review");
  f.events = [];
  seed(store, e, f);
  p = await prepareSources(store, "alice", [e.id, f.id]);
  assert.equal((await evaluate(p.experiment)).variants[1].skipped, 1);
});
test("permission changes revoke approvals in server-recorded traces", async () => {
  const store = new MemoryStore(),
    a = source("action-review"),
    b = source("action-review");
  b.events.splice(1, 0, {
    stage: "permission",
    status: "complete",
    input: { allowed: false },
  });
  seed(store, a, b);
  const p = await prepareSources(store, "alice", [a.id, b.id]);
  assert.equal((await evaluate(p.experiment)).variants[1].failed, 1);
});
test("API prepares without quota, saves trusted snapshots, rejects tampering and replays after source expiry", async () => {
  const store = new MemoryStore(),
    a = source("research-scout"),
    b = source("research-scout");
  seed(store, a, b);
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
        headers: { "x-user": owner },
        ...(body ? { body: JSON.stringify(body) } : {}),
      }),
    );
  assert.equal(
    (await call("/eval/sources", { ids: [a.id, b.id] }, "")).status,
    401,
  );
  const prepared = await (
    await call("/eval/sources", { ids: [a.id, b.id] })
  ).json();
  assert.equal(store.counts.size, 0);
  const body = {
    id: crypto.randomUUID(),
    agent: "agent-eval-lab",
    question: "Saved source comparison",
    sourceRunRefs: prepared.sourceRunRefs,
  };
  assert.equal(
    (await call("/runs", { ...body, experiment: prepared.experiment })).status,
    400,
  );
  assert.equal(
    (
      await call("/runs", {
        ...body,
        sourceRunRefs: [prepared.sourceRunRefs[0], { id: b.id, version: 0 }],
      })
    ).status,
    409,
  );
  assert.equal((await call("/runs", body)).status, 201);
  await stepRun({ store, ownerId: "alice", id: body.id });
  let saved = await (await call("/runs/" + body.id)).json();
  assert.equal(saved.evaluation.sourceRuns[0].id, a.id);
  assert.equal(saved.evaluation.result.modelCalls, 0);
  a.expiresAt = 0;
  b.expiresAt = 0;
  assert.equal((await call("/runs", body)).status, 200);
  assert.equal(starts, 1);
  assert.equal((await call("/runs/" + body.id, null, "bob")).status, 404);
  assert.ok(
    !(await (await call("/runs?agent=agent-eval-lab")).text()).includes(
      "Test claim",
    ),
  );
  assert.equal(
    (await call("/eval/sources", { ids: [a.id, b.id] })).status,
    404,
  );
  assert.equal(store.usage.size, 0);
});
