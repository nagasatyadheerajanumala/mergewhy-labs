import test from "node:test";
import assert from "node:assert/strict";
import { OpenAIProvider } from "../packages/scout/provider.mjs";
import { readSource } from "../packages/scout/sources.mjs";
import { initialState, publicReport } from "../packages/scout/agent.mjs";
import { MemoryStore } from "../server/memory.mjs";
import { newRun, stepRun, view } from "../server/core.mjs";
const source = { url: "https://example.com/docs", title: "Documentation" };
const document = () =>
  new Response(
    "Hybrid search combines lexical matching and semantic retrieval. Evaluate retrieval on representative queries and preserve exact identifiers.",
    { headers: { "content-type": "text/plain" } },
  );
test("unknown planning stages and misleading aliases are rejected before network access", async () => {
  let calls = 0;
  const p = new OpenAIProvider("test", async () => {
    calls++;
    throw new Error("must not call");
  });
  for (const stage of [
    "hermes-search",
    "mcp_search",
    "execute",
    "constructor",
    "__proto__",
  ])
    await assert.rejects(
      p.complete(stage, "", {}),
      (e) => e.code === "denied_stage",
    );
  assert.equal(calls, 0);
});
test("model output cannot expand tool scope, and non-search stages expose no tools", async () => {
  for (const type of [
    "function_call",
    "mcp_call",
    "computer_call",
    "web_search_call",
  ]) {
    let sent;
    const p = new OpenAIProvider("test", async (_url, options) => {
      sent = JSON.parse(options.body);
      return Response.json({
        status: "completed",
        output: [
          {
            type,
            status: "completed",
            action: { type: "search" },
            name: "hermes-execute",
          },
        ],
      });
    });
    await assert.rejects(
      p.complete("verify", "", {}),
      (e) => e.code === "invalid_model_output",
    );
    assert.equal(sent.tools, undefined);
  }
  const p = new OpenAIProvider("test", async () =>
    Response.json({
      status: "completed",
      output: [
        {
          type: "web_search_call",
          status: "completed",
          action: { type: "open_page", sources: [source] },
        },
      ],
    }),
  );
  await assert.rejects(
    p.complete("search", "", {}),
    (e) => e.code === "denied_tool",
  );
});
test("public reads retry one transient HTTP failure using the same deadline", async () => {
  let calls = 0,
    signals = [];
  const r = await readSource(
    source,
    "S1",
    "hybrid search",
    async (_url, opts) => {
      calls++;
      signals.push(opts.signal);
      return calls === 1
        ? new Response("unavailable", { status: 503 })
        : document();
    },
  );
  assert.equal(calls, 2);
  assert.equal(r.fetch_retries, 1);
  assert.equal(signals[0], signals[1]);
  calls = 0;
  await assert.rejects(
    readSource(source, "S1", "search", async () => {
      calls++;
      return new Response("", { status: 502 });
    }),
  );
  assert.equal(calls, 2);
});
test("denials, retry-after, and timeout errors are never replayed", async () => {
  for (const status of [401, 403, 404, 429, 503]) {
    let calls = 0;
    await assert.rejects(
      readSource(source, "S1", "search", async () => {
        calls++;
        return new Response("", {
          status,
          headers: status === 503 ? { "retry-after": "60" } : {},
        });
      }),
    );
    assert.equal(calls, 1);
  }
  let calls = 0;
  await assert.rejects(
    readSource(source, "S1", "search", async () => {
      calls++;
      throw new DOMException("timeout", "TimeoutError");
    }),
  );
  assert.equal(calls, 1);
});
test("failed paid follow-up preserves findings, accounting and incomplete status without replay", async () => {
  const store = new MemoryStore(),
    run = newRun("alice", crypto.randomUUID(), "When is hybrid search useful?");
  Object.assign(run.state, {
    stage: "search",
    round: 2,
    sources: [{ id: "S1", ...source, passages: [] }],
    claims: [
      { id: "C1", claim: "Retained claim", verdict: "supported", evidence: [] },
    ],
    history: [{ round: 1, claims: [] }],
  });
  await store.create(run);
  let calls = 0;
  const provider = new OpenAIProvider("test", async () => {
    calls++;
    throw new DOMException("timeout", "TimeoutError");
  });
  const input = { store, provider, ownerId: "alice", id: run.id };
  assert.equal((await stepRun(input)).done, true);
  await stepRun(input);
  const saved = await store.get("alice", run.id);
  assert.equal(calls, 1);
  assert.equal(saved.status, "failed");
  assert.equal(saved.state.sources.length, 1);
  assert.equal(saved.state.claims[0].claim, "Retained claim");
  assert.equal(store.usage.size, 1);
  assert.ok([...store.usage.values()][0].amount > 0);
  assert.equal(view(saved).report.outcome.status, "incomplete");
  assert.equal(saved.events[0].status, "failed");
});
test("empty research is incomplete; missing evidence and errors remain visible", () => {
  const s = initialState("test");
  s.stage = "done";
  assert.equal(publicReport(s, "complete").outcome.status, "incomplete");
  s.sources = [{ id: "S1", ...source, passages: [] }];
  s.claims = [
    { id: "C1", claim: "test", verdict: "insufficient", evidence: [] },
  ];
  assert.equal(publicReport(s, "complete").outcome.status, "limited");
  s.claims[0].verdict = "supported";
  assert.equal(publicReport(s, "complete").outcome.status, "complete");
  s.errors.push({ stage: "read", message: "Source unavailable" });
  assert.equal(publicReport(s, "complete").outcome.status, "limited");
  assert.equal(publicReport(s, "running").outcome.status, "in_progress");
});

test("failed second verification restores earlier checked claims rather than unverified replacements", async () => {
  const store = new MemoryStore(),
    run = newRun("alice", crypto.randomUUID(), "When is hybrid search useful?");
  const checked = [
    {
      id: "C1",
      claim: "Earlier checked finding",
      verdict: "supported",
      evidence: [],
    },
  ];
  Object.assign(run.state, {
    stage: "verify",
    round: 2,
    claims: [{ id: "C1", claim: "Unverified replacement" }],
    history: [{ round: 1, claims: checked }],
  });
  await store.create(run);
  await stepRun({
    store,
    ownerId: "alice",
    id: run.id,
    provider: {
      complete: async () => {
        throw new Error("failure");
      },
    },
  });
  const saved = await store.get("alice", run.id);
  assert.deepEqual(saved.state.claims, checked);
  assert.match(saved.state.gaps.at(-1), /earlier completed verification/);
  assert.equal(view(saved).report.outcome.status, "incomplete");
});
test("failed source read keeps other evidence and continues the bounded workflow", async () => {
  const store = new MemoryStore(),
    run = newRun("alice", crypto.randomUUID(), "When is hybrid search useful?");
  Object.assign(run.state, {
    stage: "read",
    sources: [{ id: "S1", ...source, passages: [] }],
    queue: [source],
  });
  await store.create(run);
  await stepRun({
    store,
    ownerId: "alice",
    id: run.id,
    sourceReader: async () => {
      throw new Error("network failure");
    },
  });
  const saved = await store.get("alice", run.id);
  assert.equal(saved.state.stage, "draft");
  assert.equal(saved.state.sources.length, 1);
  assert.equal(saved.state.queue.length, 0);
  assert.equal(saved.events[0].status, "failed");
  assert.equal(store.usage.size, 0);
});
