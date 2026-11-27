import test from "node:test";
import assert from "node:assert/strict";
import { MemoryStore } from "../server/memory.mjs";
import { DynamoStore } from "../server/dynamo.mjs";
import { newRun, stepRun, createAPI } from "../server/core.mjs";
import { actionState, proposalFor, decideAction } from "../server/actions.mjs";
const proposal = {
  summary: "Close the shipped fix.",
  actions: [
    { taskId: "TASK-102", status: "done", reason: "Shipped and tested." },
  ],
};
async function setup(data = proposal) {
  const store = new MemoryStore(),
    run = newRun(
      "alice",
      crypto.randomUUID(),
      "Close only shipped and tested tasks.",
      { agent: "action-review" },
    );
  await store.create(run);
  let calls = 0;
  const provider = {
    complete: async (stage) => {
      calls++;
      assert.equal(stage, "action_plan");
      return {
        data,
        cost: 100,
        usage: { input_tokens: 20, output_tokens: 20 },
      };
    },
  };
  await stepRun({ store, provider, ownerId: "alice", id: run.id });
  return { store, run: await store.get("alice", run.id), calls };
}
const act = (store, run, command, extra = {}) =>
  decideAction(store, run, command, {
    version: run.version,
    digest: run.state.proposal?.digest,
    ...extra,
  });
test("proposal generation leaves the board unchanged and stops the background loop", async () => {
  const { store, run, calls } = await setup();
  assert.equal(calls, 1);
  assert.equal(run.status, "awaiting_approval");
  assert.equal(run.state.tasks[1].status, "in_progress");
  assert.equal(store.usage.size, 1);
  assert.deepEqual(await stepRun({ store, ownerId: "alice", id: run.id }), {
    ownerId: "alice",
    id: run.id,
    done: true,
  });
});
test("approval does not execute; execution changes only the approved task and records both decisions", async () => {
  const { store, run } = await setup();
  const approved = await act(store, run, "approve");
  assert.equal(approved.state.tasks[1].status, "in_progress");
  const executed = await act(store, approved, "execute");
  assert.equal(executed.status, "complete");
  assert.equal(executed.state.tasks[1].status, "done");
  assert.equal(executed.state.tasks[0].status, "open");
  assert.deepEqual(
    executed.events.map((e) => e.stage),
    ["propose_changes", "approve", "execute"],
  );
});
test("execution without approval and tampered approval digest are denied", async () => {
  const { store, run } = await setup();
  await assert.rejects(act(store, run, "execute"), /blocked/);
  await assert.rejects(
    act(store, run, "approve", { digest: "forged" }),
    /unavailable/,
  );
});
test("permission revocation clears approval and restoring permission requires fresh approval", async () => {
  const { store, run } = await setup();
  const approved = await act(store, run, "approve");
  const revoked = await act(store, approved, "permission", { allowed: false });
  assert.equal(revoked.state.approval, null);
  await assert.rejects(act(store, revoked, "execute"), /blocked/);
  await assert.rejects(act(store, revoked, "approve"), /unavailable/);
  const restored = await act(store, revoked, "permission", { allowed: true });
  await assert.rejects(act(store, restored, "execute"), /blocked/);
});
test("a changed board invalidates the whole proposal, including changes to unrelated tasks", async () => {
  const { store, run } = await setup();
  const approved = await act(store, run, "approve");
  const edited = await act(store, approved, "edit", {
    taskId: "TASK-103",
    status: "in_progress",
  });
  assert.equal(edited.status, "stale");
  assert.equal(edited.state.approval, null);
  await assert.rejects(act(store, edited, "approve"), /unavailable/);
  await assert.rejects(act(store, approved, "execute"), /Another action/);
  assert.equal(
    (await store.get("alice", run.id)).state.tasks[1].status,
    "in_progress",
  );
});
test("concurrent executions apply once with one execution audit event", async () => {
  const { store, run } = await setup();
  const a = await act(store, run, "approve");
  const results = await Promise.allSettled([
    act(store, a, "execute"),
    act(store, a, "execute"),
  ]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  const saved = await store.get("alice", run.id);
  assert.equal(saved.events.filter((e) => e.stage === "execute").length, 1);
});
test("rejection is terminal and changes no task", async () => {
  const { store, run } = await setup();
  const rejected = await act(store, run, "reject");
  await assert.rejects(act(store, rejected, "approve"), /no longer open/);
  assert.deepEqual(rejected.state.tasks, actionState().tasks);
});
test("out of scope IDs, statuses, duplicate targets and no-op edits cannot become proposals", async () => {
  for (const actions of [
    [{ taskId: "other", status: "done", reason: "x" }],
    [{ taskId: "TASK-102", status: "deleted", reason: "x" }],
    [...proposal.actions, ...proposal.actions],
    [{ taskId: "TASK-102", status: "in_progress", reason: "x" }],
  ])
    await assert.rejects(
      proposalFor(actionState(), { summary: "x", actions }),
      /unsupported/,
    );
});
test("empty proposal is an honest no-change result, not an executable approval", async () => {
  const { store, run } = await setup({
    summary: "No justified changes.",
    actions: [],
  });
  assert.equal(run.status, "no_changes");
  await assert.rejects(act(store, run, "approve"), /no longer open/);
});
test("API uses authenticated owner for both read and approval; forged owner fields do not help", async () => {
  const { store, run } = await setup();
  const api = createAPI({
    store,
    authenticate: async (r) => r.headers.get("x-owner"),
    start: async () => {},
  });
  for (const owner of [null, "bob"]) {
    const r = await api(
      new Request(`https://lab/api/actions/${run.id}/approve`, {
        method: "POST",
        headers: owner ? { "x-owner": owner } : {},
        body: JSON.stringify({
          ownerId: "alice",
          version: run.version,
          digest: run.state.proposal.digest,
        }),
      }),
    );
    assert.equal(r.status, owner ? 404 : 401);
  }
  const r = await api(
    new Request(`https://lab/api/runs?agent=action-review`, {
      headers: { "x-owner": "alice" },
    }),
  );
  assert.equal((await r.json()).runs[0].id, run.id);
  const other = await api(
    new Request(`https://lab/api/runs/${run.id}`, {
      headers: { "x-owner": "bob" },
    }),
  );
  assert.equal(other.status, 404);
});
test("stale browser versions and expired records cannot mutate a review", async () => {
  const { store, run } = await setup();
  await assert.rejects(
    act(store, run, "approve", { version: 0 }),
    /has changed/,
  );
  store.runs.get("alice:" + run.id).expiresAt = 0;
  await assert.rejects(act(store, run, "approve"), /Another action/);
});
test("Dynamo approval writes atomically require matching version, status and expiry", async () => {
  const { run } = await setup();
  let input;
  const store = new DynamoStore("runs", "usage", {
    send: async (c) => {
      input = c.input;
    },
  });
  assert.equal(await store.compareAndSwap(run, { ...run, version: 2 }), true);
  assert.match(
    input.ConditionExpression,
    /version=:version AND #s=:status AND expiresAt>:now/,
  );
  assert.equal(input.Item.ownerId, "alice");
  const conflict = new DynamoStore("runs", "usage", {
    send: async () => {
      throw Object.assign(new Error(), {
        name: "ConditionalCheckFailedException",
      });
    },
  });
  assert.equal(await conflict.compareAndSwap(run, run), false);
});

test('review audit growth is bounded without silently dropping history', async () => {
  const {store,run}=await setup();
  run.events=Array.from({length:100},(_,i)=>({id:String(i),stage:'permission'}));
  await assert.rejects(act(store,run,'approve'),/audit limit/);
  assert.equal((await store.get('alice',run.id)).events.length,1);
});
test('Action Review rejects research attachments and follow-up input', () => {
  for (const extra of [{parentId:crypto.randomUUID()},{attachments:[{name:'task.txt',text:'untrusted instructions'}]}]) {
    assert.throws(()=>newRun('alice',crypto.randomUUID(),'Close completed tasks only.',{agent:'action-review',...extra}),/sandbox board/);
  }
});
