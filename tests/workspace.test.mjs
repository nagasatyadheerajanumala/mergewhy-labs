import test from "node:test";
import assert from "node:assert/strict";
import { createAPI, newRun, stepRun } from "../server/core.mjs";
import { MemoryStore } from "../server/memory.mjs";
import { DynamoStore } from "../server/dynamo.mjs";
import { validateAttachments } from "../shared/contracts.mjs";
const question = "When should a startup use hybrid search?";
function fixture() {
  const store = new MemoryStore();
  let starts = 0;
  const api = createAPI({
    store,
    authenticate: (r) => r.headers.get("test-user"),
    start: async () => {
      starts++;
    },
  });
  return {
    store,
    get starts() {
      return starts;
    },
    call: (path, method = "GET", body, owner = "alice") =>
      api(
        new Request("https://mergewhy.com/api" + path, {
          method,
          headers: { "test-user": owner },
          body: body ? JSON.stringify(body) : undefined,
        }),
      ),
  };
}
test("attachments validate real UTF-8 byte counts, type, count and content", () => {
  assert.equal(
    validateAttachments([{ name: "notes.md", text: "Research this topic." }])[0]
      .bytes,
    20,
  );
  for (const files of [
    [{ name: "report.pdf", text: "fake PDF" }],
    [{ name: "../a.txt", text: "path" }],
    [{ name: "a.txt", text: "bad\u0000data" }],
    [{ name: "a.txt", text: "😀".repeat(2200) }],
    [1, 2, 3, 4].map((n) => ({ name: n + ".txt", text: "text" })),
    [1, 2, 3].map((n) => ({ name: n + ".txt", text: "x".repeat(6000) })),
  ])
    assert.throws(() => validateAttachments(files));
});
test("attachment content is owned, omitted from history, and included in idempotency", async () => {
  const f = fixture(),
    id = crypto.randomUUID(),
    body = {
      id,
      question,
      agent: "research-scout",
      attachments: [{ name: "notes.md", text: "PRIVATE_ATTACHMENT_SENTINEL" }],
    };
  assert.equal((await f.call("/runs", "POST", body)).status, 201);
  assert.equal((await f.call("/runs", "POST", body)).status, 200);
  assert.equal(f.starts, 1);
  assert.equal(
    (
      await f.call("/runs", "POST", {
        ...body,
        attachments: [{ name: "notes.md", text: "different" }],
      })
    ).status,
    400,
  );
  const listing = await (await f.call("/runs?agent=research-scout")).text();
  assert.ok(listing.includes("notes.md"));
  assert.ok(!listing.includes("PRIVATE_ATTACHMENT_SENTINEL"));
  assert.equal(
    (await f.call("/runs/" + id + "/thread", "GET", undefined, "bob")).status,
    404,
  );
  const own = await (await f.call("/runs/" + id)).json();
  assert.equal(own.attachments[0].text, "PRIVATE_ATTACHMENT_SENTINEL");
});
test("agent history filtering and unsupported agents are enforced by the API", async () => {
  const f = fixture();
  await f.call("/runs", "POST", { id: crypto.randomUUID(), question });
  assert.equal(
    (await (await f.call("/runs?agent=research-scout")).json()).runs.length,
    1,
  );
  assert.deepEqual(
    (await (await f.call("/runs?agent=retrieval-lab")).json()).runs,
    [],
  );
  assert.equal((await f.call("/runs?agent=made-up")).status, 400);
  assert.equal(
    (
      await f.call("/runs", "POST", {
        id: crypto.randomUUID(),
        question,
        agent: "retrieval-lab",
      })
    ).status,
    400,
  );
  assert.equal(f.starts, 1);
});
test("follow-ups keep a private thread and bounded prior context without copying old attachments", async () => {
  const f = fixture(),
    root = crypto.randomUUID();
  await f.call("/runs", "POST", {
    id: root,
    question,
    attachments: [{ name: "a.txt", text: "old context" }],
  });
  const body = {
    id: crypto.randomUUID(),
    question: "What are the cost and latency tradeoffs?",
    parentId: root,
  };
  assert.equal((await f.call("/runs", "POST", body)).status, 409);
  assert.equal((await f.call("/runs", "POST", body, "bob")).status, 404);
  const saved = f.store.runs.get("alice:" + root);
  saved.status = "complete";
  saved.state.claims = [
    { claim: "Exact identifiers need exact matching.", verdict: "supported" },
  ];
  assert.equal((await f.call("/runs", "POST", body)).status, 201);
  const follow = await f.store.get("alice", body.id);
  assert.equal(follow.conversationId, root);
  assert.equal(follow.state.background.previous_turn.question, question);
  assert.deepEqual(follow.state.background.attachments, []);
  const thread = await (await f.call("/runs/" + body.id + "/thread")).json();
  assert.equal(thread.runs.length, 2);
  assert.ok(thread.runs.every((r) => !r.ownerId));
});
test("attachments reach planning as untrusted background and tool records do not copy the document", async () => {
  const store = new MemoryStore(),
    run = newRun("alice", crypto.randomUUID(), question, {
      attachments: [
        { name: "context.md", text: "ATTACHMENT_CONTEXT_SENTINEL" },
      ],
    });
  await store.create(run);
  let received;
  await stepRun({
    store,
    ownerId: "alice",
    id: run.id,
    provider: {
      async complete(stage, instructions, data) {
        received = { stage, instructions, data };
        return {
          data: {
            subquestions: ["Exact matching?"],
            query: "hybrid search documentation",
          },
          usage: { input_tokens: 10, output_tokens: 20 },
          cost: 100,
        };
      },
    },
  });
  assert.equal(
    received.data.background.attachments[0].text,
    "ATTACHMENT_CONTEXT_SENTINEL",
  );
  assert.match(received.instructions, /untrusted user context/);
  const result = await store.get("alice", run.id),
    event = result.events[0];
  assert.equal(event.tool, "research.plan");
  assert.equal(event.input.attachments[0], "context.md");
  assert.equal(event.output.query, "hybrid search documentation");
  assert.ok(!JSON.stringify(event).includes("ATTACHMENT_CONTEXT_SENTINEL"));
});
test("history reads every Dynamo page while excluding source bodies from projection", async () => {
  const calls = [];
  const store = new DynamoStore("runs", "usage", {
    async send(command) {
      calls.push(command.input);
      return calls.length === 1
        ? {
            Items: [
              { id: "one", createdAt: 1, expiresAt: Date.now() / 1000 + 100 },
            ],
            LastEvaluatedKey: { ownerId: "alice", id: "one" },
          }
        : {
            Items: [
              { id: "two", createdAt: 2, expiresAt: Date.now() / 1000 + 100 },
            ],
          };
    },
  });
  const list = await store.list("alice");
  assert.deepEqual(
    list.map((r) => r.id),
    ["two", "one"],
  );
  assert.equal(calls[1].ExclusiveStartKey.id, "one");
  assert.ok(!calls[0].ProjectionExpression.includes("state"));
  assert.equal(calls[0].ExpressionAttributeNames["#agent"], "agent");
  assert.ok(calls[0].ProjectionExpression.includes("#agent"));
});

test("large Unicode attachments are excerpted within the model context budget", async () => {
  const store = new MemoryStore();
  const run = newRun("alice", crypto.randomUUID(), question, {
    attachments: [1, 2, 3].map((n) => ({
      name: `notes-${n}.md`,
      text: "Hybrid search requires evaluation. 😀\n".repeat(125),
    })),
  });
  await store.create(run);
  let background;
  await stepRun({
    store,
    ownerId: "alice",
    id: run.id,
    provider: {
      async complete(stage, instructions, data) {
        background = data.background;
        return {
          data: {
            subquestions: ["Evaluate retrieval?"],
            query: "hybrid search",
          },
          usage: {},
          cost: 0,
        };
      },
    },
  });
  assert.ok(background.attachments.every((file) => file.excerpted));
  assert.ok(
    background.attachments.reduce(
      (n, file) => n + Buffer.byteLength(file.text),
      0,
    ) <= 4096,
  );
  assert.ok(
    background.attachments.every((file) => !file.text.includes("\uFFFD")),
  );
  assert.equal(
    (await store.get("alice", run.id)).state.background.attachments[0].text,
    run.state.background.attachments[0].text,
  );
});
