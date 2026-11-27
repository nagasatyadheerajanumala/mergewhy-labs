import { ScoutError, hash } from "../packages/scout/common.mjs";
import {
  validateExperiment,
  METHODS,
  RETRIEVAL_VERSION,
  EMBEDDING_MODEL,
  EMBEDDING_DIMENSIONS,
} from "../shared/retrieval.mjs";
export const EMBEDDING_RESERVE = 5000; // $0.005, reserved once before the bounded batch.
export function retrievalState(input) {
  let experiment;
  try {
    experiment = validateExperiment(input);
  } catch (e) {
    throw new ScoutError(e.message);
  }
  return {
    stage: "compare",
    errors: [],
    background: { attachments: [] },
    experiment,
    result: null,
  };
}
export const tokenize = (s) =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .match(/[\p{L}\p{N}]+/gu) || [];
const sorted = (rows) =>
  rows.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
export function bm25(documents, query) {
  const tokens = documents.map((d) => tokenize(d.title + "\n" + d.text));
  const avg = tokens.reduce((n, t) => n + t.length, 0) / tokens.length || 1;
  const terms = [...new Set(tokenize(query))];
  return sorted(
    documents
      .map((d, i) => {
        let score = 0;
        const matched = [];
        for (const term of terms) {
          const tf = tokens[i].filter((t) => t === term).length;
          if (!tf) continue;
          const df = tokens.filter((t) => t.includes(term)).length;
          score +=
            (Math.log(1 + (documents.length - df + 0.5) / (df + 0.5)) *
              tf *
              2.2) /
            (tf + 1.2 * (0.25 + (0.75 * tokens[i].length) / avg));
          matched.push(term);
        }
        return { id: d.id, score, matched };
      })
      .filter((d) => d.score > 0),
  );
}
export function cosine(a, b) {
  let dot = 0,
    aa = 0,
    bb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    aa += a[i] * a[i];
    bb += b[i] * b[i];
  }
  return Math.max(-1, Math.min(1, dot / Math.sqrt(aa * bb)));
}
export function validateVectors(
  vectors,
  count,
  dimensions = EMBEDDING_DIMENSIONS,
) {
  if (
    !Array.isArray(vectors) ||
    vectors.length !== count ||
    vectors.some(
      (v) =>
        !Array.isArray(v) ||
        v.length !== dimensions ||
        v.some((n) => !Number.isFinite(n) || Math.abs(n) > 1e6) ||
        !v.some((n) => n !== 0),
    )
  )
    throw new ScoutError(
      "The embedding response was incomplete or invalid. No vector results were fabricated.",
      502,
    );
}
export function fuse(keyword, vector, weight) {
  const rows = new Map();
  for (const [ranking, w, key] of [
    [keyword, 1 - weight, "keywordRank"],
    [vector, weight, "vectorRank"],
  ]) {
    ranking.forEach((d, i) => {
      const r = rows.get(d.id) || {
        id: d.id,
        score: 0,
        keywordRank: null,
        vectorRank: null,
      };
      r[key] = i + 1;
      r.score += w / (60 + i + 1);
      rows.set(d.id, r);
    });
  }
  return sorted([...rows.values()].filter((r) => r.score > 0));
}
export function metrics(ranking, relevant, k) {
  if (!relevant) return null;
  const top = ranking.slice(0, k),
    hits = top.filter((d) => relevant.includes(d.id)).length;
  const rank = top.findIndex((d) => relevant.includes(d.id));
  return {
    precision: hits / k,
    recall: hits / relevant.length,
    mrr: rank < 0 ? 0 : 1 / (rank + 1),
    hits,
  };
}
export async function compare(experiment, vectors, embeddingMs, usage) {
  const { documents, queries, topK, vectorWeight } = experiment;
  validateVectors(vectors, documents.length + queries.length);
  const results = queries.map((q, qi) => {
    let t = performance.now();
    const keyword = bm25(documents, q.text);
    const keywordMs = performance.now() - t;
    t = performance.now();
    const vector = sorted(
      documents.map((d, i) => ({
        id: d.id,
        score: cosine(vectors[i], vectors[documents.length + qi]),
      })),
    );
    const vectorMs = performance.now() - t;
    t = performance.now();
    const hybrid = fuse(keyword, vector, vectorWeight);
    const fusionMs = performance.now() - t;
    const rankings = { keyword, vector, hybrid };
    return {
      id: q.id,
      rankings,
      metrics: Object.fromEntries(
        METHODS.map((m) => [m, metrics(rankings[m], q.relevantIds, topK)]),
      ),
      timingMs: {
        keyword: keywordMs,
        vector: vectorMs,
        hybrid: keywordMs + vectorMs + fusionMs,
      },
    };
  });
  const labeled = results.filter((r) => r.metrics.keyword !== null);
  const aggregate = Object.fromEntries(
    METHODS.map((m) => [
      m,
      labeled.length
        ? Object.fromEntries(
            ["precision", "recall", "mrr"].map((metric) => [
              metric,
              labeled.reduce((n, r) => n + r.metrics[m][metric], 0) /
                labeled.length,
            ]),
          )
        : null,
    ]),
  );
  return {
    version: RETRIEVAL_VERSION,
    datasetHash: await hash(JSON.stringify({ documents, queries })),
    model: EMBEDDING_MODEL,
    dimensions: EMBEDDING_DIMENSIONS,
    bm25: { k1: 1.2, b: 0.75 },
    fusion: { method: "weighted RRF", k: 60, vectorWeight },
    topK,
    embeddingMs,
    usage,
    labeledQueries: labeled.length,
    aggregate,
    queries: results,
  };
}
export async function stepRetrieval({ store, provider, run, lease, cap }) {
  const state = structuredClone(run.state),
    at = Date.now();
  let status = "complete",
    output;
  try {
    const key = run.ownerId + ":" + run.id + ":" + run.version;
    await store.reserve(key, EMBEDDING_RESERVE, cap);
    const e = state.experiment;
    const input = [
      ...e.documents.map((d) => d.title + "\n" + d.text),
      ...e.queries.map((q) => q.text),
    ];
    const started = performance.now();
    const response = await provider.embed(input);
    const embeddingMs = performance.now() - started;
    await store.settle(key, response.cost, EMBEDDING_RESERVE);
    state.result = await compare(e, response.vectors, embeddingMs, {
      ...response.usage,
      estimatedCostMicroUsd: response.cost,
    });
    state.stage = "done";
    output = {
      documents: e.documents.length,
      queries: e.queries.length,
      model: EMBEDDING_MODEL,
      dimensions: EMBEDDING_DIMENSIONS,
      embeddingMs,
      usage: state.result.usage,
      datasetHash: state.result.datasetHash,
    };
  } catch (e) {
    status = "failed";
    state.stage = "done";
    state.errors.push({
      stage: "compare",
      message:
        e instanceof ScoutError
          ? e.message
          : "The experiment could not finish. It was not retried automatically.",
    });
    output = { error: state.errors.at(-1).message };
  }
  await store.finish(run, lease, state, status, {
    id: run.id + ":" + run.version,
    stage: "embed_and_compare",
    status,
    at,
    durationMs: Date.now() - at,
    input: {
      documentIds: state.experiment.documents.map((d) => d.id),
      queryIds: state.experiment.queries.map((q) => q.id),
      topK: state.experiment.topK,
      vectorWeight: state.experiment.vectorWeight,
    },
    output,
    message:
      status === "complete"
        ? "Three rankings saved for every query."
        : "Experiment failed; no synthetic results substituted.",
  });
  return { ownerId: run.ownerId, id: run.id, done: true };
}
