import {
  initialState,
  advance,
  publicReport,
} from "../packages/scout/agent.mjs";
import { RESERVE, ScoutError } from "../packages/scout/common.mjs";
export const DAY = 86400000;
export const dayKey = (now = Date.now()) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
export function newRun(ownerId, id, question) {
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
  return {
    ownerId,
    id,
    question: question.trim(),
    agent: "research-scout",
    version: 0,
    status: "queued",
    createdAt: now,
    expiresAt: Math.floor((now + 7 * DAY) / 1000),
    state: initialState(question.trim()),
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
    events: run.events,
    report: publicReport(run.state),
  };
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
        ? "Report ready."
        : `${run.state.stage} completed.`;
  } catch (error) {
    status = "failed";
    message =
      error instanceof ScoutError
        ? error.message
        : "This step could not finish. It was not retried automatically.";
    // Discard uncommitted model output after failures. Preserve the error.
    Object.assign(state, structuredClone(run.state));
    state.errors.push({ stage: run.state.stage, message });
  }
  const event = {
    stage: run.state.stage,
    status: status === "failed" ? "failed" : "complete",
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
          agents: ["research-scout"],
          dailyUserLimit: 5,
        });
      const ownerId = await authenticate(request);
      if (!ownerId) return json({ error: "Sign in to use the lab." }, 401);
      if (path === "/runs" && request.method === "GET")
        return json({ runs: (await store.list(ownerId)).map(view) });
      if (path === "/runs" && request.method === "POST") {
        if (!(await configured()))
          return json({ error: "Live runs are not configured yet." }, 503);
        const raw = await request.text();
        if (raw.length > 4000) throw new ScoutError("Request is too large.");
        let body;
        try {
          body = JSON.parse(raw);
        } catch {
          throw new ScoutError("Send a valid JSON request.");
        }
        const run = newRun(ownerId, body?.id, body?.question);
        const existing = await store.get(ownerId, run.id);
        if (existing) {
          if (existing.question !== run.question)
            throw new ScoutError(
              "Run ID already used for a different question.",
            );
          return json(view(existing));
        }
        if ((await store.create(run)) === false) {
          const saved = await store.get(ownerId, run.id);
          if (!saved || saved.question !== run.question)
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
