import { prepareSources, sourceRefs } from "./eval-sources.mjs";
import { evalState, stepEval } from "./eval.mjs";
import { retrievalState, stepRetrieval } from "./retrieval.mjs";
import { actionState, stepAction, decideAction } from "./actions.mjs";
import {
  initialState,
  advance,
  publicReport,
  reportOutcome,
} from "../packages/scout/agent.mjs";
import { RESERVE, ScoutError } from "../packages/scout/common.mjs";
import {
  AGENTS,
  validateAttachments,
  attachmentMetadata,
} from "../shared/contracts.mjs";
import { toolEvent } from "./transcript.mjs";
export const DAY = 86400000;
export const dayKey = (now = Date.now()) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
export function newRun(ownerId, id, question, options = {}) {
  if (
    !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(
      id || "",
    )
  )
    throw new ScoutError("Invalid run ID.");
  if (
    typeof question !== "string" ||
    question.trim().length < 12 ||
    question.length > 800
  )
    throw new ScoutError("Ask a question between 12 and 800 characters.");
  const now = Date.now();
  const agent = options.agent || "research-scout";
  if (!AGENTS.some((a) => a.id === agent && a.status === "ready"))
    throw new ScoutError("This agent is not available yet.");
  if (
    ["action-review", "retrieval-lab", "agent-eval-lab"].includes(agent) &&
    (options.parentId || options.attachments?.length)
  )
    throw new ScoutError(
      "This agent uses its own inputs, not research attachments or follow-ups.",
    );
  let attachments;
  try {
    attachments = validateAttachments(options.attachments);
  } catch (e) {
    throw new ScoutError(e.message);
  }
  return {
    ownerId,
    id,
    question: question.trim(),
    agent,
    conversationId: id,
    parentId: options.parentId || null,
    attachmentMetadata: attachmentMetadata(attachments),
    version: 0,
    status: "queued",
    createdAt: now,
    expiresAt: Math.floor((now + 7 * DAY) / 1000),
    state:
      agent === "agent-eval-lab"
        ? evalState(options.experiment)
        : agent === "action-review"
          ? actionState()
          : agent === "retrieval-lab"
            ? retrievalState(options.experiment)
            : { ...initialState(question.trim()), background: { attachments } },
    events: [],
  };
}
export function view(run) {
  return {
    id: run.id,
    agent: run.agent,
    status: run.status,
    version: run.version,
    createdAt: run.createdAt,
    expiresAt: run.expiresAt,
    question: run.question,
    conversationId: run.conversationId || run.id,
    parentId: run.parentId || null,
    attachments: run.state.background?.attachments || [],
    events: run.events,
    report:
      run.agent === "research-scout"
        ? publicReport(run.state, run.status)
        : null,
    ...(run.agent === "agent-eval-lab" ? { evaluation: run.state } : {}),
    ...(run.agent === "retrieval-lab" ? { retrieval: run.state } : {}),
    ...(run.agent === "action-review" ? { review: run.state } : {}),
  };
}
export function summary(run) {
  return {
    id: run.id,
    agent: run.agent,
    status: run.status,
    createdAt: run.createdAt,
    expiresAt: run.expiresAt,
    question: run.question,
    conversationId: run.conversationId || run.id,
    parentId: run.parentId || null,
    attachments: run.attachmentMetadata || [],
  };
}
function sameRequest(a, b) {
  return (
    a.question === b.question &&
    a.agent === b.agent &&
    JSON.stringify(a.state.sourceRunRefs) ===
      JSON.stringify(b.state.sourceRunRefs) &&
    JSON.stringify(a.state.experiment) === JSON.stringify(b.state.experiment) &&
    (a.parentId || null) === b.parentId &&
    JSON.stringify(a.state.background?.attachments || []) ===
      JSON.stringify(b.state.background.attachments)
  );
}
export async function stepRun({
  store,
  provider,
  sourceReader,
  ownerId,
  id,
  cap = 5000000,
}) {
  const run = await store.get(ownerId, id);
  if (!run || !["queued", "running"].includes(run.status))
    return { ownerId, id, done: true };
  const lease = await store.acquire(run);
  if (!lease) return { ownerId, id, done: false };
  if (run.agent === "agent-eval-lab") return stepEval({ store, run, lease });
  if (run.agent === "action-review")
    return stepAction({ store, provider, run, lease, cap });
  if (run.agent === "retrieval-lab")
    return stepRetrieval({ store, provider, run, lease, cap });
  const state = structuredClone(run.state),
    started = Date.now();
  let status = "running",
    message;
  try {
    await advance(
      state,
      async (stage, instructions, data) => {
        const reserve = stage === "search" ? RESERVE.search : RESERVE.model,
          key = ownerId + ":" + id + ":" + run.version;
        await store.reserve(key, reserve, cap);
        const result = await provider.complete(stage, instructions, data);
        await store.settle(
          key,
          stage === "search" ? Math.max(result.cost, reserve) : result.cost,
          reserve,
        );
        return result;
      },
      sourceReader,
    );
    if (state.stage === "done") status = "complete";
    message =
      state.stage === "done"
        ? reportOutcome(state, "complete").message
        : `${run.state.stage} completed.`;
  } catch (error) {
    status = "failed";
    message =
      error instanceof ScoutError
        ? error.message
        : "This step could not finish. It was not retried automatically.";
    // Discard uncommitted model output after failures. Preserve the error.
    Object.assign(state, structuredClone(run.state));
    if (run.state.stage === "verify" && state.history?.length) {
      state.claims = structuredClone(state.history.at(-1).claims);
      state.gaps.push(
        "The latest verification failed. Findings below retain the earlier completed verification round.",
      );
    }
    state.errors.push({ stage: run.state.stage, message });
  }
  if (
    run.state.stage === "read" &&
    state.errors.length > run.state.errors.length
  )
    message =
      "Source read failed. Other collected evidence is preserved; continuing the bounded research workflow.";
  const event = {
    ...toolEvent(run.state, state, status),
    id: `${run.id}:${run.version}`,
    stage: run.state.stage,
    status:
      status === "failed" ||
      (run.state.stage === "read" &&
        state.errors.length > run.state.errors.length)
        ? "failed"
        : "complete",
    message,
    at: started,
    durationMs: Date.now() - started,
  };
  await store.finish(run, lease, state, status, event);
  return { ownerId, id, done: status === "complete" || status === "failed" };
}
export function createAPI({
  store,
  authenticate,
  start,
  configured = () => true,
}) {
  return async (request) => {
    const json = (data, status = 200) =>
      Response.json(data, {
        status,
        headers: {
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff",
        },
      });
    try {
      const url = new URL(request.url),
        path = url.pathname.replace(/^\/api/, "");
      if (path === "/config")
        return json({
          available: await configured(),
          agents: AGENTS,
          dailyUserLimit: 5,
        });
      const ownerId = await authenticate(request);
      if (!ownerId) return json({ error: "Sign in to use the lab." }, 401);
      if (path === "/runs" && request.method === "GET") {
        const agent = url.searchParams.get("agent");
        if (agent && !AGENTS.some((a) => a.id === agent))
          throw new ScoutError("Unknown agent.");
        return json({
          runs: (await store.list(ownerId))
            .filter((r) => !agent || r.agent === agent)
            .map(summary),
        });
      }
      if (path === "/eval/sources" && request.method === "POST") {
        const raw = await request.text();
        if (raw.length > 1000) throw new ScoutError("Request is too large.");
        let body;
        try {
          body = JSON.parse(raw);
        } catch {
          throw new ScoutError("Send valid JSON.");
        }
        return json(await prepareSources(store, ownerId, body?.ids));
      }
      if (path === "/runs" && request.method === "POST") {
        if (!(await configured()))
          return json({ error: "Live runs are not configured yet." }, 503);
        const raw = await request.text();
        if (new TextEncoder().encode(raw).length > 110000)
          throw new ScoutError("Request is too large.");
        let body;
        try {
          body = JSON.parse(raw);
        } catch {
          throw new ScoutError("Send a valid JSON request.");
        }
        let prepared;
        if (body?.sourceRunRefs !== undefined) {
          if (
            body.agent !== "agent-eval-lab" ||
            body.experiment !== undefined ||
            body.attachments?.length ||
            body.parentId
          )
            throw new ScoutError(
              "Saved-run evaluations accept source references only.",
            );
          const refs = sourceRefs(body.sourceRunRefs);
          const prior = await store.get(ownerId, body.id);
          if (prior) {
            if (
              prior.agent !== "agent-eval-lab" ||
              prior.question !== body.question?.trim() ||
              JSON.stringify(prior.state.sourceRunRefs) !== JSON.stringify(refs)
            )
              throw new ScoutError("Run ID already used for different inputs.");
            return json(view(prior));
          }
          prepared = await prepareSources(
            store,
            ownerId,
            refs.map((r) => r.id),
            refs.map((r) => r.version),
          );
        }
        const run = newRun(
          ownerId,
          body?.id,
          body?.question,
          prepared ? { ...body, experiment: prepared.experiment } : body || {},
        );
        if (prepared)
          Object.assign(run.state, {
            sourceRuns: prepared.sources,
            sourceRunRefs: prepared.sourceRunRefs,
            sourceWarnings: prepared.warnings,
            adapterVersion: prepared.adapterVersion,
          });
        const existing = await store.get(ownerId, run.id);
        if (existing) {
          if (!sameRequest(existing, run))
            throw new ScoutError(
              "Run ID already used for a different question.",
            );
          return json(view(existing));
        }
        if (run.parentId) {
          if (typeof run.parentId !== "string" || run.parentId.length !== 36)
            throw new ScoutError("Invalid parent run.");
          const parent = await store.get(ownerId, run.parentId);
          if (!parent || parent.agent !== run.agent)
            throw new ScoutError("Previous turn not found.", 404);
          if (["queued", "running"].includes(parent.status))
            throw new ScoutError(
              "Wait for the previous turn to finish or stop it first.",
              409,
            );
          run.conversationId = parent.conversationId || parent.id;
          run.state.background.previous_turn = {
            question: parent.question,
            claims: parent.state.claims.map(({ claim, verdict }) => ({
              claim,
              verdict,
            })),
            gaps: parent.state.gaps,
          };
        }
        if ((await store.create(run)) === false) {
          const saved = await store.get(ownerId, run.id);
          if (!saved || !sameRequest(saved, run))
            throw new ScoutError(
              "Run ID already used for a different question.",
            );
          return json(view(saved));
        }
        try {
          await start({ ownerId, id: run.id });
        } catch {
          await store.fail(
            ownerId,
            run.id,
            "The execution could not be scheduled. No automatic retry was attempted.",
          );
          return json(view(await store.get(ownerId, run.id)), 503);
        }
        return json(view(run), 201);
      }
      const action = path.match(
        /^\/actions\/([a-f0-9-]{36})\/(approve|execute|reject|permission|edit)$/,
      );
      if (action && request.method === "POST") {
        const run = await store.get(ownerId, action[1]);
        if (!run || run.agent !== "action-review")
          return json({ error: "Review not found." }, 404);
        const raw = await request.text();
        if (raw.length > 2000) throw new ScoutError("Request is too large.");
        let body;
        try {
          body = JSON.parse(raw);
        } catch {
          throw new ScoutError("Send valid JSON.");
        }
        if (!body || typeof body !== "object")
          throw new ScoutError("Send a review decision.");
        return json(view(await decideAction(store, run, action[2], body)));
      }
      const thread = path.match(/^\/runs\/([a-f0-9-]{36})\/thread$/);
      if (thread && request.method === "GET") {
        const selected = await store.get(ownerId, thread[1]);
        if (!selected) return json({ error: "Run not found." }, 404);
        const conversationId = selected.conversationId || selected.id;
        const related = (await store.list(ownerId)).filter(
          (r) =>
            r.agent === selected.agent &&
            (r.conversationId || r.id) === conversationId,
        );
        const runs = (
          await Promise.all(related.map((r) => store.get(ownerId, r.id)))
        )
          .filter(Boolean)
          .sort((a, b) => a.createdAt - b.createdAt);
        return json({ runs: runs.map(view) });
      }
      const match = path.match(/^\/runs\/([a-f0-9-]{36})(\/cancel)?$/);
      if (match) {
        const run = await store.get(ownerId, match[1]);
        if (!run) return json({ error: "Run not found." }, 404);
        if (request.method === "POST" && match[2]) {
          await store.cancel(ownerId, run.id);
          return json(view(await store.get(ownerId, run.id)));
        }
        if (request.method === "GET" && !match[2]) return json(view(run));
      }
      return json({ error: "Not found." }, 404);
    } catch (error) {
      return json(
        {
          error:
            error instanceof ScoutError
              ? error.message
              : "The lab could not complete this request.",
        },
        error instanceof ScoutError ? error.status : 500,
      );
    }
  };
}
