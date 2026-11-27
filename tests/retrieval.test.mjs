import test from "node:test";
import assert from "node:assert/strict";
import { validateExperiment, SAMPLE_EXPERIMENT } from "../shared/retrieval.mjs";
import {
  bm25,
  cosine,
  fuse,
  metrics,
  compare,
  validateVectors,
} from "../server/retrieval.mjs";
import { newRun, stepRun, createAPI, view } from "../server/core.mjs";
import { MemoryStore } from "../server/memory.mjs";
import { DynamoStore } from "../server/dynamo.mjs";
import { OpenAIProvider } from "../packages/scout/provider.mjs";
const sample = () => structuredClone(SAMPLE_EXPERIMENT);
const vectors = (n) =>
  Array.from({ length: n }, (_, i) =>
    Array.from({ length: 256 }, (_, j) => Number(j === i % 6)),
  );
test("corpus, labels, UTF-8 sizes and retrieval settings are validated before storage", () => {
  assert.equal(validateExperiment(sample()).documents.length, 6);
  for (const change of [
    (e) => {
      e.documents[1].id = "D1";
    },
    (e) => {
      e.documents[0].text = "😀".repeat(401);
    },
    (e) => {
      e.documents = [];
    },
    (e) => {
      e.queries[0].relevantIds = ["D99"];
    },
    (e) => {
      e.queries[0].relevantIds = [];
    },
    (e) => {
      e.queries[0].relevantIds = ["D1", "D1"];
    },
    (e) => {
      e.queries[1].id = "Q1";
    },
    (e) => {
      e.topK = 99;
    },
    (e) => {
      e.vectorWeight = NaN;
    },
  ]) {
    const e = sample();
    change(e);
    assert.throws(() => validateExperiment(e));
  }
  const e = sample();
  e.queries[0].relevantIds = null;
  assert.equal(validateExperiment(e).queries[0].relevantIds, null);
});
test("BM25 implements length normalization and exact terms; zero-match corpus returns no hits", () => {
  const docs = [
    { id: "D1", title: "x", text: "rare rare" },
    { id: "D2", title: "x", text: "rare common common common" },
    { id: "D3", title: "x", text: "common" },
  ];
  const r = bm25(docs, "RARE");
  assert.deepEqual(
    r.map((d) => d.id),
    ["D1", "D2"],
  );
  const expected =
    (Math.log(1 + (3 - 2 + 0.5) / (2 + 0.5)) * 2 * 2.2) /
    (2 + 1.2 * (0.25 + (0.75 * 3) / (10 / 3)));
  assert.ok(Math.abs(r[0].score - expected) < 1e-12);
  assert.deepEqual(bm25(docs, "missing"), []);
  assert.equal(bm25(SAMPLE_EXPERIMENT.documents, "E104")[0].id, "D1");
});
test("cosine and weighted RRF have known results and deterministic ties", () => {
  assert.equal(cosine([1, 0], [1, 0]), 1);
  assert.equal(cosine([1, 0], [0, 1]), 0);
  assert.equal(cosine([1, 0], [-1, 0]), -1);
  const a = [
      { id: "D1", score: 2 },
      { id: "D2", score: 1 },
    ],
    b = [
      { id: "D2", score: 1 },
      { id: "D1", score: 0.5 },
      { id: "D3", score: 0.1 },
    ];
  assert.deepEqual(
    fuse(a, b, 0).map((r) => r.id),
    ["D1", "D2"],
  );
  assert.deepEqual(
    fuse(a, b, 1).map((r) => r.id),
    ["D2", "D1", "D3"],
  );
  assert.equal(fuse(a, b, 0.5)[0].id, "D1");
  assert.equal(fuse(a, b, 0.5)[0].score, 0.5 / 61 + 0.5 / 62);
});
test("metrics use K as denominator, omit unlabeled queries and truncate MRR at K", () => {
  assert.deepEqual(metrics([{ id: "D2" }, { id: "D1" }], ["D1"], 3), {
    precision: 1 / 3,
    recall: 1,
    mrr: 0.5,
    hits: 1,
  });
  assert.deepEqual(metrics([{ id: "D2" }, { id: "D1" }], ["D1"], 1), {
    precision: 0,
    recall: 0,
    mrr: 0,
    hits: 0,
  });
  assert.equal(metrics([], null, 3), null);
  assert.equal(metrics([], ["D1"], 3).recall, 0);
});
test("missing, nonfinite, zero and mismatched embedding vectors are rejected", () => {
  for (const v of [[], [[NaN]], [[0]], [[1, 0]]])
    assert.throws(() => validateVectors(v, 1));
  validateVectors(vectors(9), 9);
});
test("comparison preserves full rankings and excludes labels from retrieval; fingerprint includes labels", async () => {
  const a = sample(),
    v = vectors(9),
    r = await compare(a, v, 12, { total_tokens: 20 });
  assert.equal(r.queries.length, 3);
  assert.equal(r.queries[0].rankings.vector.length, 6);
  assert.equal(r.labeledQueries, 3);
  const b = sample();
  b.queries.forEach((q) => (q.relevantIds = null));
  const rb = await compare(b, v, 12, {});
  assert.deepEqual(
    r.queries.map((q) => q.rankings),
    rb.queries.map((q) => q.rankings),
  );
  assert.equal(rb.aggregate.vector, null);
  assert.notEqual(r.datasetHash, rb.datasetHash);
});
test("owned experiments are idempotent including corpus, labels and settings; summaries exclude private corpus", async () => {
  const store = new MemoryStore();
  let starts = 0;
  const api = createAPI({
    store,
    authenticate: (r) => r.headers.get("owner"),
    start: async () => starts++,
  });
  const call = (path, body, owner = "alice") =>
    api(
      new Request("https://lab/api" + path, {
        method: body ? "POST" : "GET",
        headers: { owner },
        body: body ? JSON.stringify(body) : undefined,
      }),
    );
  const body = {
    id: crypto.randomUUID(),
    agent: "retrieval-lab",
    question: "Retrieval acceptance case",
    experiment: sample(),
  };
  body.experiment.documents[0].text = "PRIVATE_CORPUS_MARKER";
  assert.equal((await call("/runs", body)).status, 201);
  assert.equal((await call("/runs", body)).status, 200);
  assert.equal(starts, 1);
  const changed = structuredClone(body);
  changed.experiment.vectorWeight = 0.75;
  assert.equal((await call("/runs", changed)).status, 400);
  assert.equal((await call("/runs/" + body.id, null, "bob")).status, 404);
  assert.equal(
    (await call("/runs/" + body.id + "/thread", null, "bob")).status,
    404,
  );
  assert.ok(
    !(await (await call("/runs?agent=retrieval-lab")).text()).includes(
      "PRIVATE_CORPUS_MARKER",
    ),
  );
  assert.ok(
    (await (await call("/runs/" + body.id)).text()).includes(
      "PRIVATE_CORPUS_MARKER",
    ),
  );
  assert.equal((await call("/runs", body, "")).status, 401);
});
test("full experiment worker embeds once, records usage and prevents repeated paid delivery", async () => {
  const store = new MemoryStore(),
    run = newRun("alice", crypto.randomUUID(), "Retrieval acceptance case", {
      agent: "retrieval-lab",
      experiment: sample(),
    });
  await store.create(run);
  let calls = 0;
  const provider = {
    embed: async (input) => {
      calls++;
      assert.equal(input.length, 9);
      assert.ok(!input.some((x) => x.includes("relevantIds")));
      return {
        vectors: vectors(input.length),
        usage: { total_tokens: 20 },
        cost: 1,
      };
    },
  };
  const args = { store, provider, ownerId: "alice", id: run.id };
  await stepRun(args);
  await stepRun(args);
  const saved = await store.get("alice", run.id);
  assert.equal(saved.status, "complete");
  assert.equal(calls, 1);
  assert.equal(view(saved).report, null);
  assert.equal(view(saved).retrieval.result.queries.length, 3);
  assert.equal(store.usage.size, 1);
});
test("embedding failure keeps the reservation and never fabricates results or leaks provider details", async () => {
  const store = new MemoryStore(),
    run = newRun("alice", crypto.randomUUID(), "Retrieval acceptance case", {
      agent: "retrieval-lab",
      experiment: sample(),
    });
  await store.create(run);
  await stepRun({
    store,
    ownerId: "alice",
    id: run.id,
    provider: {
      embed: async () => {
        throw new Error("secret response");
      },
    },
  });
  const saved = await store.get("alice", run.id);
  assert.equal(saved.status, "failed");
  assert.equal(saved.state.result, null);
  assert.ok(!JSON.stringify(saved).includes("secret response"));
  assert.equal([...store.usage.values()][0].amount, 5000);
});
test("provider maps indexed embeddings, uses bounded dimensions and accounts standard token pricing", async () => {
  let body;
  const provider = new OpenAIProvider("test", async (url, opts) => {
    assert.equal(url, "https://api.openai.com/v1/embeddings");
    body = JSON.parse(opts.body);
    return Response.json({
      model: "text-embedding-3-small",
      data: [3, 1, 0, 2].map((index) => ({ index, embedding: [index, 1] })),
      usage: { total_tokens: 100 },
    });
  });
  const r = await provider.embed(["a", "b", "c", "d"]);
  assert.deepEqual(r.vectors[0], [0, 1]);
  assert.equal(r.cost, 2);
  assert.equal(body.dimensions, 256);
  assert.equal(body.encoding_format, "float");
  assert.equal(body.tools, undefined);
  const bad = new OpenAIProvider("test", async () =>
    Response.json({
      model: "text-embedding-3-small",
      data: [0, 0, 2, 3].map((index) => ({ index, embedding: [1] })),
      usage: { total_tokens: 100 },
    }),
  );
  await assert.rejects(bad.embed(["a", "b", "c", "d"]), /indexes/);
});
test("Dynamo default quota remains five, with an explicit operator-only per-day limit override", async () => {
  let input;
  const store = new DynamoStore("runs", "usage", {
    send: async (c) => {
      input = c.input;
      return {};
    },
  });
  const run = newRun(
    "alice",
    crypto.randomUUID(),
    "Retrieval acceptance case",
    { agent: "retrieval-lab", experiment: sample(), runLimit: 999 },
  );
  await store.create(run);
  const u = input.TransactItems[0].Update;
  assert.equal(u.ExpressionAttributeValues[":limit"], 5);
  assert.match(u.ConditionExpression, /amount<retrievalRunLimit/);
  assert.equal(input.TransactItems[1].Put.Item.runLimit, undefined);
});
