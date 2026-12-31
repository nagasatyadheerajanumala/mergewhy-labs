import React, { useState, useEffect, useRef } from "react";
import {
  Layers,
  Plus,
  X,
  Download,
  Copy,
  ArrowRight,
  LoaderCircle,
  Upload,
} from "lucide-react";
import {
  SAMPLE_EXPERIMENT,
  validateExperiment,
  METHODS,
} from "../../shared/retrieval.mjs";
import "./retrieval.css";
import { SEARCH_TRADEOFFS_SAMPLE } from "./retrieval-sample.mjs";
const names = {
  keyword: "Keyword · BM25",
  vector: "Vector · cosine",
  hybrid: "Hybrid · rank fusion",
};
const percent = (n) => (n == null ? "—" : (n * 100).toFixed(1) + "%");
const ms = (n) => (n < 0.01 ? "<0.01" : n.toFixed(2));
export function RetrievalLab({
  run,
  api,
  onCreated,
  auth,
  account,
  history,
  onFork,
  draft,
}) {
  const [form, setForm] = useState(() =>
    structuredClone(draft?.experiment || SAMPLE_EXPERIMENT),
  );
  const [name, setName] = useState(draft?.name || "Support search comparison");
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [query, setQuery] = useState(0),
    [reference, setReference] = useState(null),
    [referenceId, setReferenceId] = useState("");
  const pending = useRef(null),
    file = useRef(),
    alive = useRef(true),
    comparison = useRef(0);
  useEffect(
    () => () => {
      alive.current = false;
      comparison.current++;
    },
    [],
  );
  const state = run?.retrieval,
    result = state?.result,
    e = state?.experiment;
  function edit(next) {
    setForm(next);
    pending.current = null;
    setError("");
  }
  function editDoc(i, key, value) {
    edit({
      ...form,
      documents: form.documents.map((d, n) =>
        n === i ? { ...d, [key]: value } : d,
      ),
    });
  }
  function editQuery(i, key, value) {
    edit({
      ...form,
      queries: form.queries.map((q, n) =>
        n === i ? { ...q, [key]: value } : q,
      ),
    });
  }
  async function start(event) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const experiment = validateExperiment(form);
      const signature = JSON.stringify({ name, experiment });
      if (pending.current?.signature !== signature)
        pending.current = {
          signature,
          body: {
            id: crypto.randomUUID(),
            agent: "retrieval-lab",
            question: name,
            experiment,
          },
        };
      const r = await api("/runs", "POST", pending.current.body);
      if (alive.current) {
        onCreated(r);
        pending.current = null;
      }
    } catch (e) {
      if (alive.current) setError(e.message);
    } finally {
      if (alive.current) setBusy(false);
    }
  }
  async function importFile(event) {
    const f = event.target.files?.[0];
    event.target.value = "";
    if (!f) return;
    try {
      if (!f.name.toLowerCase().endsWith(".json") || f.size > 100000)
        throw new Error(
          "Import a JSON experiment or review export up to 100 KB.",
        );
      const data = JSON.parse(await f.text());
      const experiment = validateExperiment(
        data.retrieval?.experiment || data.experiment || data,
      );
      if (alive.current) {
        edit(experiment);
        if (typeof data.question === "string")
          setName(data.question.slice(0, 120));
      }
    } catch (e) {
      if (alive.current)
        setError(
          e instanceof SyntaxError ? "That file is not valid JSON." : e.message,
        );
    }
  }
  function download() {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(run, null, 2)], { type: "application/json" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = `retrieval-lab-${run.id}.json`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
  async function chooseReference(id) {
    setReferenceId(id);
    setReference(null);
    setError("");
    const epoch = ++comparison.current;
    if (!id) return;
    try {
      const other = await api("/runs/" + id);
      if (alive.current && epoch === comparison.current) setReference(other);
    } catch (e) {
      if (alive.current && epoch === comparison.current) {
        setError(e.message);
        setReferenceId("");
      }
    }
  }
  const comparable =
    reference?.retrieval?.result?.datasetHash === result?.datasetHash &&
    reference?.retrieval?.result?.topK === result?.topK;
  const qr = result?.queries[query],
    q = e?.queries[query];
  return (
    <section
      className="retrieval-workspace"
      aria-label="Retrieval experiment workspace"
    >
      <div className="retrieval-intro">
        <Layers size={25} />
        <div>
          <h2>One corpus. Three ways to find it.</h2>
          <p>
            Inspect rankings, label relevance, and test the tradeoffs on your
            own questions.
          </p>
        </div>
      </div>
      {error && (
        <p className="notice error" role="alert">
          {error}
        </p>
      )}
      {!run ? (
        <form onSubmit={start} className="experiment-form">
          <div className="experiment-toolbar">
            <label>
              Experiment name
              <input
                value={name}
                onChange={(ev) => {
                  setName(ev.target.value);
                  pending.current = null;
                }}
                minLength={12}
                maxLength={120}
                required
                disabled={busy}
              />
            </label>
            <button
              type="button"
              className="button secondary"
              disabled={busy}
              onClick={() => file.current.click()}
            >
              <Upload size={16} /> Import JSON
            </button>
            <input
              ref={file}
              className="sr-only"
              type="file"
              accept=".json,application/json"
              aria-label="Import experiment JSON"
              onChange={importFile}
              disabled={busy}
            />
          </div>
          <div className="experiment-panel">
            <h3>Try exact matches vs. meaning</h3>
            <p>
              Six synthetic support documents and five labeled questions test
              exact error codes, paraphrases, and overlapping vocabulary.
              Compare the rankings; no method is guaranteed to win.
            </p>
            <button
              type="button"
              className="button secondary"
              disabled={busy}
              onClick={() => {
                edit(structuredClone(SEARCH_TRADEOFFS_SAMPLE));
                setName("Exact matches vs. meaning");
              }}
            >
              <Layers size={16} /> Load comparison sample
            </button>
            <p className="composer-note">
              Replaces this draft with 6 documents, 5 questions, relevance
              labels, Top K 3, and vector weight 0.5. Loading is free; select
              Run &amp; save experiment when ready.
            </p>
          </div>
          <p className="composer-note">
            Start with the synthetic support dataset below, or replace its
            documents and labels. Each document is one retrieval unit; there is
            no automatic chunking. Labels are your judgments, never
            model-generated ground truth.
          </p>
          <details className="experiment-panel" open>
            <summary>01 / Corpus · {form.documents.length} documents</summary>
            <p>
              3–12 documents · 1,600 UTF-8 bytes per body · 12 KB total
              including titles.
            </p>
            <div className="document-editor-grid">
              {form.documents.map((d, i) => (
                <article className="document-editor" key={d.id}>
                  <div>
                    <strong>{d.id}</strong>
                    <button
                      type="button"
                      className="icon-button"
                      aria-label={"Remove " + d.id}
                      disabled={busy || form.documents.length <= 3}
                      onClick={() =>
                        edit({
                          ...form,
                          documents: form.documents.filter((_, n) => n !== i),
                          topK: Math.min(form.topK, form.documents.length - 1),
                          queries: form.queries.map((q) => ({
                            ...q,
                            relevantIds: q.relevantIds?.filter(
                              (id) => id !== d.id,
                            ).length
                              ? q.relevantIds.filter((id) => id !== d.id)
                              : null,
                          })),
                        })
                      }
                    >
                      <X size={16} />
                    </button>
                  </div>
                  <label>
                    Title
                    <input
                      aria-label={d.id + " title"}
                      value={d.title}
                      maxLength={120}
                      required
                      disabled={busy}
                      onChange={(ev) => editDoc(i, "title", ev.target.value)}
                    />
                  </label>
                  <label>
                    Text
                    <textarea
                      aria-label={d.id + " text"}
                      value={d.text}
                      rows={4}
                      maxLength={1600}
                      required
                      disabled={busy}
                      onChange={(ev) => editDoc(i, "text", ev.target.value)}
                    />
                  </label>
                </article>
              ))}
            </div>
            <button
              type="button"
              className="button secondary"
              disabled={busy || form.documents.length >= 12}
              onClick={() =>
                edit({
                  ...form,
                  documents: [
                    ...form.documents,
                    {
                      id:
                        "D" +
                        Array.from({ length: 99 }, (_, i) => i + 1).find(
                          (n) => !form.documents.some((d) => d.id === "D" + n),
                        ),
                      title: "",
                      text: "",
                    },
                  ],
                })
              }
            >
              <Plus size={16} /> Add document
            </button>
          </details>
          <section className="experiment-panel">
            <div className="eyebrow">02 / TEST QUERIES & RELEVANCE</div>
            <h3>What should search find?</h3>
            {form.queries.map((q, i) => (
              <article className="query-editor" key={q.id}>
                <div className="query-editor-heading">
                  <label>
                    {q.id} query
                    <input
                      aria-label={q.id + " query"}
                      value={q.text}
                      maxLength={300}
                      required
                      disabled={busy}
                      onChange={(ev) => editQuery(i, "text", ev.target.value)}
                    />
                  </label>
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={"Remove " + q.id}
                    disabled={busy || form.queries.length <= 1}
                    onClick={() =>
                      edit({
                        ...form,
                        queries: form.queries.filter((_, n) => n !== i),
                      })
                    }
                  >
                    <X size={16} />
                  </button>
                </div>
                <fieldset disabled={busy}>
                  <legend>Relevant documents · optional</legend>
                  {form.documents.map((d) => (
                    <label key={d.id} className="relevance-checkbox">
                      <input
                        type="checkbox"
                        checked={q.relevantIds?.includes(d.id) || false}
                        onChange={(ev) => {
                          const ids = ev.target.checked
                            ? [...(q.relevantIds || []), d.id]
                            : (q.relevantIds || []).filter((id) => id !== d.id);
                          editQuery(i, "relevantIds", ids.length ? ids : null);
                        }}
                      />
                      {d.id}
                    </label>
                  ))}
                </fieldset>
                <small>
                  {q.relevantIds
                    ? "Unselected documents count as non-relevant in the metrics."
                    : "Unlabeled: rankings only; excluded from quality metrics."}
                </small>
              </article>
            ))}
            <button
              type="button"
              className="button secondary"
              disabled={busy || form.queries.length >= 5}
              onClick={() =>
                edit({
                  ...form,
                  queries: [
                    ...form.queries,
                    {
                      id:
                        "Q" +
                        Array.from({ length: 99 }, (_, i) => i + 1).find(
                          (n) => !form.queries.some((q) => q.id === "Q" + n),
                        ),
                      text: "",
                      relevantIds: null,
                    },
                  ],
                })
              }
            >
              <Plus size={16} /> Add query
            </button>
          </section>
          <section className="experiment-panel">
            <div className="eyebrow">03 / CONFIGURATION</div>
            <div className="experiment-controls">
              <label>
                Top K
                <select
                  value={form.topK}
                  disabled={busy}
                  onChange={(ev) =>
                    edit({ ...form, topK: Number(ev.target.value) })
                  }
                >
                  {Array.from(
                    { length: Math.min(5, form.documents.length) },
                    (_, i) => (
                      <option key={i} value={i + 1}>
                        {i + 1} results
                      </option>
                    ),
                  )}
                </select>
              </label>
              <label>
                Hybrid vector weight
                <select
                  value={form.vectorWeight}
                  disabled={busy}
                  onChange={(ev) =>
                    edit({ ...form, vectorWeight: Number(ev.target.value) })
                  }
                >
                  {[0, 0.25, 0.5, 0.75, 1].map((w) => (
                    <option key={w} value={w}>
                      {w * 100}% vector / {(1 - w) * 100}% keyword
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <p>
              BM25 keyword matching · text-embedding-3-small, 256 dimensions ·
              weighted reciprocal rank fusion, k=60. No generated answers or
              live web search.
            </p>
            {auth.isSignedIn ? (
              <button
                className="button"
                disabled={busy || name.trim().length < 12}
              >
                {busy ? (
                  <LoaderCircle className="spin" size={18} />
                ) : (
                  <ArrowRight size={18} />
                )}{" "}
                Run & save experiment
              </button>
            ) : (
              account
            )}
            <p className="composer-note">
              Documents and queries are sent to OpenAI for embeddings and stored
              privately for seven days. One embedding batch uses one daily lab
              run and the shared $5/day allowance. Labels stay in the lab. Don’t
              upload secrets.
            </p>
          </section>
        </form>
      ) : (
        <>
          <header className="experiment-heading">
            <div>
              <span className="eyebrow">SAVED EXPERIMENT</span>
              <h2>{run.question}</h2>
              <span className="pill" role="status">
                {run.status === "complete"
                  ? "Comparison ready"
                  : ["queued", "running"].includes(run.status)
                    ? "Embedding & comparing"
                    : run.status === "failed"
                      ? "Experiment failed"
                      : run.status}
              </span>
            </div>
            <div>
              <button
                className="button secondary"
                onClick={() =>
                  onFork({
                    experiment: e,
                    name: (run.question + " · copy").slice(0, 120),
                  })
                }
              >
                <Copy size={16} /> Copy to new experiment
              </button>
              <button className="button secondary" onClick={download}>
                <Download size={16} /> Export experiment
              </button>
            </div>
          </header>
          {["queued", "running"].includes(run.status) && (
            <p role="status" className="notice">
              <LoaderCircle className="spin" size={18} /> Embedding your corpus
              and queries once, then computing all three rankings. You can leave
              and reopen this experiment from history.
            </p>
          )}
          {state?.errors.map((err, i) => (
            <p className="notice error" key={i}>
              {err.message}
            </p>
          ))}
          {result && (
            <>
              <section className="experiment-panel">
                <div className="eyebrow">EXPERIMENT SCORECARD</div>
                <h3>Quality against your labels</h3>
                <p>
                  {result.labeledQueries} of {e.queries.length} queries labeled
                  · Top {result.topK} · {e.documents.length} documents
                </p>
                <div className="metric-table-wrap">
                  <table className="metric-table">
                    <caption>Macro-average over labeled queries only</caption>
                    <thead>
                      <tr>
                        <th>Approach</th>
                        <th>Precision@{result.topK}</th>
                        <th>Recall@{result.topK}</th>
                        <th>MRR@{result.topK}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {METHODS.map((m) => (
                        <tr key={m}>
                          <th>{names[m]}</th>
                          <td>{percent(result.aggregate[m]?.precision)}</td>
                          <td>{percent(result.aggregate[m]?.recall)}</td>
                          <td>{result.aggregate[m]?.mrr.toFixed(3) ?? "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <details>
                  <summary>How to read these metrics</summary>
                  <p>
                    Precision = relevant hits / K, including empty result slots.
                    Recall = relevant hits / all labeled relevant documents. MRR
                    = 1 / rank of the first relevant hit within K, or zero when
                    none is found. A query without labels contributes no metric.
                    Small synthetic examples are not a benchmark; the highest
                    score here does not establish the best approach for your
                    product.
                  </p>
                </details>
                <label className="reference-selector">
                  Compare with a saved experiment
                  <select
                    value={referenceId}
                    onChange={(ev) => chooseReference(ev.target.value)}
                  >
                    <option value="">Choose an experiment</option>
                    {history
                      .filter((h) => h.id !== run.id && h.status === "complete")
                      .map((h) => (
                        <option key={h.id} value={h.id}>
                          {h.question} ·{" "}
                          {new Date(h.createdAt).toLocaleString()}
                        </option>
                      ))}
                  </select>
                </label>
                {referenceId && !reference && (
                  <p role="status">Loading comparison…</p>
                )}
                {reference && (
                  <div className="reference-result">
                    <strong>{reference.question}</strong>
                    {comparable ? (
                      <>
                        <p>
                          Same documents, queries, labels and K. Change in mean
                          recall (current minus saved):
                        </p>
                        <ul>
                          {METHODS.map((m) => (
                            <li key={m}>
                              {names[m]}:{" "}
                              {result.aggregate[m] &&
                              reference.retrieval.result.aggregate[m]
                                ? (
                                    (result.aggregate[m].recall -
                                      reference.retrieval.result.aggregate[m]
                                        .recall) *
                                    100
                                  ).toFixed(1) + " percentage points"
                                : "No labeled queries"}
                            </li>
                          ))}
                        </ul>
                      </>
                    ) : (
                      <p>
                        The datasets, labels or K differ. Scores are not
                        directly comparable; no improvement claim is shown.
                      </p>
                    )}
                  </div>
                )}
              </section>
              <section className="experiment-panel query-picker">
                <label>
                  Inspect a query
                  <select
                    value={query}
                    onChange={(ev) => setQuery(Number(ev.target.value))}
                  >
                    {e.queries.map((q, i) => (
                      <option key={q.id} value={i}>
                        {q.id} · {q.text}
                      </option>
                    ))}
                  </select>
                </label>
                <p>
                  {q.relevantIds
                    ? "Labeled relevant: " + q.relevantIds.join(", ")
                    : "Unlabeled query — relevance is unknown."}
                </p>
              </section>
              <div className="ranking-lanes">
                {METHODS.map((m) => (
                  <section className={"ranking-lane " + m} key={m}>
                    <div className="eyebrow">
                      {m === "keyword" ? "01" : m === "vector" ? "02" : "03"} /
                      RANKED RESULTS
                    </div>
                    <h3>{names[m]}</h3>
                    <p className="ranking-metrics">
                      Recall {percent(qr.metrics[m]?.recall)} · MRR{" "}
                      {qr.metrics[m]?.mrr.toFixed(3) ?? "—"}
                    </p>
                    <small>Ranking compute: {ms(qr.timingMs[m])} ms</small>
                    <ol>
                      {qr.rankings[m].slice(0, e.topK).map((r, i) => {
                        const doc = e.documents.find((d) => d.id === r.id),
                          relevant = q.relevantIds?.includes(r.id);
                        return (
                          <li key={r.id}>
                            <div className="rank-heading">
                              <span className="rank-number">{i + 1}</span>
                              <strong>{doc.title}</strong>
                            </div>
                            <div className="rank-meta">
                              <code>{r.id}</code>
                              <span className={relevant ? "relevant" : ""}>
                                {q.relevantIds
                                  ? relevant
                                    ? "Labeled relevant"
                                    : "Not labeled relevant"
                                  : "Unjudged"}
                              </span>
                            </div>
                            <p>
                              {doc.text.slice(0, 170)}
                              {doc.text.length > 170 ? "…" : ""}
                            </p>
                            <details>
                              <summary>Document & score</summary>
                              <p>{doc.text}</p>
                              <p>
                                {m === "keyword"
                                  ? "BM25"
                                  : m === "vector"
                                    ? "Cosine similarity"
                                    : "Weighted RRF"}
                                : {r.score.toFixed(6)}
                              </p>
                              {m === "keyword" && (
                                <p>Matched tokens: {r.matched.join(", ")}</p>
                              )}
                              {m === "hybrid" && (
                                <p>
                                  Keyword rank: {r.keywordRank ?? "no match"} ·
                                  Vector rank: {r.vectorRank ?? "no match"}
                                </p>
                              )}
                            </details>
                          </li>
                        );
                      })}
                    </ol>
                    {!qr.rankings[m].length && (
                      <p className="notice">
                        No matching tokens. Keyword search returned no
                        documents.
                      </p>
                    )}
                  </section>
                ))}
              </div>
              <section className="experiment-panel">
                <h3>Reproduce this experiment</h3>
                <p>
                  Embedding batch: {ms(result.embeddingMs)} ms for all documents
                  and queries. Ranking times exclude embedding, network and
                  cold-start overhead and are not production latency benchmarks.
                  Scores use different scales and cannot be compared across
                  methods.
                </p>
                <p>
                  Embedding usage: {result.usage.total_tokens} tokens ·
                  estimated API cost $
                  {(result.usage.estimatedCostMicroUsd / 1e6).toFixed(6)}.
                  Hybrid reuses the same embeddings; it makes no extra model
                  call.
                </p>
                <details>
                  <summary>Saved configuration & dataset fingerprint</summary>
                  <pre>
                    {JSON.stringify(
                      {
                        algorithm: result.version,
                        model: result.model,
                        dimensions: result.dimensions,
                        bm25: result.bm25,
                        fusion: result.fusion,
                        topK: result.topK,
                        datasetHash: result.datasetHash,
                      },
                      null,
                      2,
                    )}
                  </pre>
                </details>
                <details>
                  <summary>Saved documents, queries & labels</summary>
                  <pre>{JSON.stringify(e, null, 2)}</pre>
                </details>
              </section>
            </>
          )}
          <details className="experiment-panel">
            <summary>
              Execution trace · {run.events.length} recorded step
              {run.events.length === 1 ? "" : "s"}
            </summary>
            {run.events.map((event) => (
              <article key={event.id}>
                <h3>{event.stage.replaceAll("_", " ")}</h3>
                <p>{event.message}</p>
                <pre>
                  {JSON.stringify(
                    {
                      input: event.input,
                      output: event.output,
                      durationMs: event.durationMs,
                    },
                    null,
                    2,
                  )}
                </pre>
              </article>
            ))}
          </details>
          <p className="composer-note">
            Saved to your account until{" "}
            {new Date(run.expiresAt * 1000).toLocaleString()}. Export includes
            the corpus, queries, settings and rankings. Embedding vectors are
            not retained; reruns may change if the provider updates the model.
          </p>
        </>
      )}
    </section>
  );
}
