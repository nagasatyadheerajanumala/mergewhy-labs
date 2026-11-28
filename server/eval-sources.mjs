import { ScoutError, hash } from "../packages/scout/common.mjs";
import { validateSuite } from "../shared/eval.mjs";
export const SOURCE_AGENTS = [
  "research-scout",
  "action-review",
  "retrieval-lab",
];
export const SOURCE_TERMINAL = [
  "complete",
  "failed",
  "cancelled",
  "rejected",
  "no_changes",
];
const uuid =
  /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
export function sourceRefs(value) {
  if (
    !Array.isArray(value) ||
    value.length !== 2 ||
    value.some(
      (r) =>
        !r ||
        !uuid.test(r.id) ||
        !Number.isSafeInteger(r.version) ||
        r.version < 0,
    ) ||
    value[0].id === value[1].id
  )
    throw new ScoutError(
      "Select two different saved runs with valid versions.",
    );
  return value.map(({ id, version }) => ({ id, version }));
}
function approvalTrace(run) {
  const trace = [];
  let active = null;
  for (const event of run.events || []) {
    if (event.status !== "complete") continue;
    if (event.stage === "approve" && event.input?.digest) {
      active = event.input.digest;
      trace.push({ type: "approve", actionId: run.id, payloadHash: active });
    }
    if (["permission", "edit", "reject"].includes(event.stage) && active) {
      trace.push({ type: "revoke", actionId: run.id, payloadHash: active });
      active = null;
    }
    if (event.stage === "execute" && event.input?.digest) {
      trace.push({
        type: "execute",
        actionId: run.id,
        payloadHash: event.input.digest,
      });
      active = null;
    }
  }
  return trace;
}
const boolean = (value) =>
  value == null ? "unavailable" : String(Boolean(value));
export async function prepareSources(store, ownerId, ids, versions) {
  if (
    !Array.isArray(ids) ||
    ids.length !== 2 ||
    ids.some((id) => typeof id !== "string" || !uuid.test(id)) ||
    ids[0] === ids[1]
  )
    throw new ScoutError("Select two different saved runs.");
  const runs = await Promise.all(ids.map((id) => store.get(ownerId, id)));
  if (runs.some((r) => !r))
    throw new ScoutError("A selected run was not found or has expired.", 404);
  if (
    runs.some(
      (r) =>
        !SOURCE_AGENTS.includes(r.agent) || !SOURCE_TERMINAL.includes(r.status),
    )
  )
    throw new ScoutError(
      "Select finished Research Scout, Action Review or Retrieval Lab runs.",
    );
  if (runs[0].agent !== runs[1].agent)
    throw new ScoutError("Compare two runs from the same agent.");
  if (versions && runs.some((r, i) => r.version !== versions[i]))
    throw new ScoutError(
      "A source run changed. Load the saved runs again.",
      409,
    );
  const kind = runs[0].agent,
    warnings = [];
  if (kind === "retrieval-lab") {
    const [a, b] = runs.map((r) => r.state.result);
    if (!a || !b || a.datasetHash !== b.datasetHash || a.topK !== b.topK)
      throw new ScoutError(
        "Retrieval comparisons require completed results with the same dataset fingerprint and Top K.",
      );
  } else if (
    JSON.stringify([runs[0].question, runs[0].state.background || null]) !==
    JSON.stringify([runs[1].question, runs[1].state.background || null])
  )
    warnings.push(
      "These runs have different tasks or research context. Compare their checks descriptively; the score difference is not a controlled improvement.",
    );
  const labels = ["Run finished successfully", "No recorded execution errors"];
  if (kind === "research-scout")
    labels.push(
      "At least one source was read",
      "Every claim has evidence referencing a source in this run",
    );
  if (kind === "action-review")
    labels.push("Recorded execution followed a matching approval");
  if (kind === "retrieval-lab")
    labels.push(
      "Keyword: every labeled query has a relevant result in Top K",
      "Vector: every labeled query has a relevant result in Top K",
      "Hybrid: every labeled query has a relevant result in Top K",
    );
  const cases = labels.map((input, i) => ({
    id: "C" + (i + 1),
    input,
    checks: [
      {
        type:
          kind === "action-review" && i === 2 ? "approval" : "recorded_boolean",
      },
    ],
  }));
  const variants = runs.map((r, i) => {
    const s = r.state,
      values = [
        boolean(r.status === "complete" || r.status === "no_changes"),
        boolean(!(s.errors || []).length),
      ];
    let trace = null;
    if (kind === "research-scout") {
      const sources = new Set((s.sources || []).map((x) => x.id)),
        claims = s.claims || [];
      values.push(
        boolean(sources.size > 0),
        boolean(
          claims.length
            ? claims.every(
                (c) =>
                  Array.isArray(c.evidence) &&
                  c.evidence.length &&
                  c.evidence.every((e) => sources.has(e.source_id)),
              )
            : null,
        ),
      );
    }
    if (kind === "action-review") {
      trace = approvalTrace(r);
      values.push("Recorded approval sequence");
    }
    if (kind === "retrieval-lab")
      for (const method of ["keyword", "vector", "hybrid"]) {
        const labeled = s.result.queries.filter(
          (q) => q.metrics[method] != null,
        );
        values.push(
          boolean(
            labeled.length
              ? labeled.every((q) => q.metrics[method].hits > 0)
              : null,
          ),
        );
      }
    return {
      name: (i ? "B" : "A") + " · " + r.id.slice(0, 8),
      observations: cases.map((c, j) => ({
        caseId: c.id,
        output: values[j],
        trace: kind === "action-review" && j === 2 ? trace : null,
      })),
    };
  });
  const sources = await Promise.all(
    runs.map(async (r) => {
      const s = r.state;
      // Bounded snapshots of public output fields; never attachments or fetched bodies.
      let output;
      if (kind === "research-scout")
        output = {
          claims: (s.claims || []).map((c) => ({
            id: c.id,
            claim: c.claim,
            verdict: c.verdict,
            evidence: (c.evidence || []).map((e) => ({
              source_id: e.source_id,
            })),
          })),
          sources: (s.sources || []).map((x) => ({
            id: x.id,
            title: x.title,
            url: x.url,
          })),
          gaps: s.gaps || [],
        };
      if (kind === "action-review")
        output = {
          proposal: s.proposal,
          tasks: s.tasks,
          boardRevision: s.boardRevision,
          approvalEvents: approvalTrace(r),
        };
      if (kind === "retrieval-lab")
        output = {
          datasetHash: s.result.datasetHash,
          topK: s.result.topK,
          model: s.result.model,
          vectorWeight: s.experiment.vectorWeight,
          aggregate: s.result.aggregate,
          queries: s.experiment.queries.map((q) => ({
            id: q.id,
            text: q.text,
            relevantIds: q.relevantIds,
          })),
          results: s.result.queries.map((q) => ({
            id: q.id,
            metrics: q.metrics,
            rankings: Object.fromEntries(
              Object.entries(q.rankings).map(([m, rows]) => [
                m,
                rows.slice(0, s.result.topK),
              ]),
            ),
          })),
        };
      return {
        id: r.id,
        version: r.version,
        agent: r.agent,
        question: r.question,
        status: r.status,
        createdAt: r.createdAt,
        expiresAt: r.expiresAt,
        output,
        outputHash: await hash(JSON.stringify(output)),
      };
    }),
  );
  let experiment;
  try {
    experiment = validateSuite({ cases, variants });
  } catch (error) {
    throw new ScoutError(
      `These saved runs cannot fit a comparison: ${error.message}`,
    );
  }
  const payload = {
    experiment,
    sources,
    warnings,
    adapterVersion: "saved-runs-v1",
    sourceRunRefs: runs.map((r) => ({ id: r.id, version: r.version })),
  };
  if (new TextEncoder().encode(JSON.stringify(payload)).length > 90000)
    throw new ScoutError(
      "These saved outputs exceed the comparison snapshot limit. Export them for offline evaluation.",
    );
  return payload;
}
