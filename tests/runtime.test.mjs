import test from "node:test";
import assert from "node:assert/strict";
import { createAPI, newRun, stepRun } from "../server/core.mjs";
import { MemoryStore } from "../server/memory.mjs";
import { DynamoStore } from "../server/dynamo.mjs";
const question = "When should a startup use hybrid search?";
function apiFixture() {
  const store = new MemoryStore();
  let starts = 0;
  const api = createAPI({
    store,
    authenticate: (r) => r.headers.get("test-user"),
    start: async () => {
      starts++;
    },
  });
  const call = (path, method = "GET", body, owner = "alice") =>
    api(
      new Request("https://mergewhy.com/api" + path, {
        method,
        headers: owner ? { "test-user": owner } : {},
        body: body ? JSON.stringify(body) : undefined,
      }),
    );
  return {
    store,
    call,
    get starts() {
      return starts;
    },
  };
}
test("authentication and ownership protect reads, history and cancellation", async () => {
  const f = apiFixture(),
    id = crypto.randomUUID();
  assert.equal((await f.call("/runs", "GET", null, null)).status, 401);
  assert.equal((await f.call("/runs", "POST", { id, question })).status, 201);
  assert.equal((await f.call("/runs/" + id, "GET", null, "bob")).status, 404);
  assert.equal(
    (await f.call("/runs/" + id + "/cancel", "POST", null, "bob")).status,
    404,
  );
  assert.deepEqual(
    (await (await f.call("/runs", "GET", null, "bob")).json()).runs,
    [],
  );
  assert.equal((await f.store.get("alice", id)).status, "queued");
});
test("concurrent duplicate requests schedule one workflow and use one trial", async () => {
  const f = apiFixture(),
    id = crypto.randomUUID();
  await Promise.all([
    f.call("/runs", "POST", { id, question }),
    f.call("/runs", "POST", { id, question }),
  ]);
  assert.equal(f.starts, 1);
  assert.equal([...f.store.counts.values()][0], 1);
});
test("new run limits validate question and UUID before scheduling", async () => {
  const f = apiFixture();
  assert.equal(
    (await f.call("/runs", "POST", { id: "fake", question })).status,
    400,
  );
  assert.equal(f.starts, 0);
});
test("a worker failure preserves the charged reservation without leaking raw errors", async () => {
  const store = new MemoryStore(),
    run = newRun("alice", crypto.randomUUID(), question);
  await store.create(run);
  const result = await stepRun({
    store,
    ownerId: "alice",
    id: run.id,
    provider: {
      async complete() {
        throw new Error("SECRET_SENTINEL");
      },
    },
  });
  assert.equal(result.done, true);
  const final = await store.get("alice", run.id);
  assert.equal(final.status, "failed");
  assert.equal(JSON.stringify(final).includes("SECRET_SENTINEL"), false);
  assert.equal([...store.usage.values()][0].amount, 50000);
});
test("concurrent worker delivery and cancellation cannot duplicate or resurrect a run", async () => {
  const store = new MemoryStore(),
    run = newRun("alice", crypto.randomUUID(), question);
  await store.create(run);
  let release,
    calls = 0;
  const provider = {
    async complete() {
      calls++;
      await new Promise((r) => (release = r));
      return {
        data: { subquestions: [], query: "test query" },
        usage: {},
        cost: 100,
      };
    },
  };
  const args = { store, provider, ownerId: "alice", id: run.id };
  const work = stepRun(args);
  while (!release) await new Promise(setImmediate);
  await stepRun(args);
  await store.cancel("alice", run.id);
  release();
  await work;
  assert.equal(calls, 1);
  assert.equal((await store.get("alice", run.id)).status, "cancelled");
});
test("the full worker pipeline completes without an active browser connection", async () => {
  const store = new MemoryStore(),
    run = newRun("alice", crypto.randomUUID(), question);
  await store.create(run);
  const calls = [];
  const quote = "Hybrid retrieval combines lexical and semantic signals.";
  const provider = {
    async complete(stage, _, data) {
      calls.push(stage);
      const out = {
        plan: { subquestions: [], query: "first query" },
        search: {
          sources: [{ url: "https://example.com/" + calls.length }],
          queries: [data.query],
        },
        draft: { claims: [{ claim: quote, passage_ids: ["S1:P1"] }], gaps: [] },
        verify: {
          verdicts: [
            {
              claim_id: "C1",
              verdict: "supported",
              reason: "Explicit evidence.",
              evidence: [{ passage_id: "S1:P1", quote }],
            },
          ],
        },
        reflect: { query: "followup query", gaps: [] },
      }[stage];
      return {
        data: out,
        usage: { input_tokens: 10, output_tokens: 10 },
        cost: 100,
      };
    },
  };
  const sourceReader = async (s, id) => ({
    ...s,
    id,
    passages: [{ id: id + ":P1", text: quote }],
  });
  for (let i = 0; i < 30; i++) {
    if (
      (
        await stepRun({
          store,
          provider,
          sourceReader,
          ownerId: "alice",
          id: run.id,
        })
      ).done
    )
      break;
  }
  const final = await store.get("alice", run.id);
  assert.equal(final.status, "complete");
  assert.equal(final.state.searches.length, 2);
  assert.equal(final.state.claims[0].verdict, "supported");
  assert.equal(calls.length, 8);
});
test("Dynamo reservations preserve their original day and enforce conditional accounting", async () => {
  const commands = [];
  const store = new DynamoStore("runs", "usage", {
    async send(c) {
      commands.push(c.input);
      return {};
    },
  });
  await store.reserve("2026-11-27:run:0", 50000, 5000000);
  await store.settle("2026-11-27:run:0", 1000, 50000);
  assert.equal(commands[0].TransactItems[0].Update.Key.day, "2026-11-27");
  assert.equal(commands[1].TransactItems[0].Update.Key.day, "2026-11-27");
  assert.equal(commands[0].TransactItems[1].Put.Item.id, "run:0");
  assert.equal(
    commands[1].TransactItems[1].Update.ExpressionAttributeValues[":refund"],
    -49000,
  );
  assert.match(
    commands[0].TransactItems[0].Update.ConditionExpression,
    /remaining/,
  );
  await assert.rejects(store.reserve("2026-11-27:run:1", 50000, 1000));
});
