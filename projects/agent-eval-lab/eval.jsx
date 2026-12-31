import React, { useState, useRef, useEffect } from "react";
import {
  SAMPLE_SUITE,
  CHECKS,
  validateSuite,
  comparisonDiagnostics,
} from "../../shared/eval.mjs";
import "../retrieval-lab/retrieval.css";
import "./eval.css";
const sourceAgents = {
  "research-scout": "Research Scout",
  "action-review": "Action Review",
  "retrieval-lab": "Retrieval Lab",
};
function SourceSummary({ sources, warnings = [] }) {
  return (
    <section className="eval-case" aria-label="Saved source runs">
      <h3>Saved-run evidence</h3>
      <p>
        Server-loaded snapshots. Checks inspect recorded structure and outcomes,
        not factual accuracy. Snapshots remain with this evaluation until it
        expires, even if the original run expires sooner.
      </p>
      {warnings.map((w, i) => (
        <p className="notice" key={i}>
          {w}
        </p>
      ))}
      <div className="eval-columns">
        {sources.map((r, i) => (
          <article key={r.id}>
            <div className="eyebrow">
              {i ? "B · candidate" : "A · baseline"} / {sourceAgents[r.agent]}
            </div>
            <h4>{r.question}</h4>
            <p>
              {r.status} · version {r.version} ·{" "}
              {new Date(r.createdAt).toLocaleString()}
            </p>
            <a href={`#agent/${r.agent}/run/${r.id}`}>Open original run</a>
            <details>
              <summary>Recorded output snapshot</summary>
              <pre>{JSON.stringify(r.output, null, 2)}</pre>
            </details>
          </article>
        ))}
      </div>
    </section>
  );
}
const pct = (n) => (n * 100).toFixed(1) + "%";
function exportJSON(data) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = "agent-eval-lab.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
export function EvalLab({ run, api, onCreated, auth, account, draft, onFork }) {
  const [suite, setSuite] = useState(() =>
    structuredClone(draft?.experiment || SAMPLE_SUITE),
  );
  const [name, setName] = useState(
    draft?.name || "Agent regression comparison",
  );
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [selected, setSelected] = useState(0);
  const [traces, setTraces] = useState({});
  const [savedRuns, setSavedRuns] = useState([]),
    [ids, setIds] = useState(["", ""]),
    [connected, setConnected] = useState(null),
    [sourceLoading, setSourceLoading] = useState(false);
  const sourceEpoch = useRef(0);
  async function refreshSources() {
    setSourceLoading(true);
    setError("");
    try {
      const data = await api("/runs");
      if (alive.current)
        setSavedRuns(
          data.runs.filter(
            (r) =>
              sourceAgents[r.agent] &&
              [
                "complete",
                "failed",
                "cancelled",
                "rejected",
                "no_changes",
              ].includes(r.status),
          ),
        );
    } catch (e) {
      if (alive.current) setError(e.message);
    } finally {
      if (alive.current) setSourceLoading(false);
    }
  }
  useEffect(() => {
    if (auth.isSignedIn && !run) refreshSources();
  }, [auth.isSignedIn]);
  async function loadSources() {
    const epoch = ++sourceEpoch.current;
    setBusy(true);
    setError("");
    try {
      const data = await api("/eval/sources", "POST", { ids });
      if (alive.current && epoch === sourceEpoch.current) {
        setConnected(data);
        edit(data.experiment);
        setTraces({});
        setName("Saved run comparison: " + sourceAgents[data.sources[0].agent]);
      }
    } catch (e) {
      if (alive.current && epoch === sourceEpoch.current) setError(e.message);
    } finally {
      if (alive.current && epoch === sourceEpoch.current) setBusy(false);
    }
  }

  const pending = useRef(null),
    file = useRef(),
    alive = useRef(true);
  useEffect(
    () => () => {
      alive.current = false;
    },
    [],
  );
  const state = run?.evaluation,
    result = state?.result;
  const diagnostics = result ? comparisonDiagnostics(result.variants) : null;
  function edit(next) {
    setSuite(next);
    pending.current = null;
    setError("");
  }
  function editCase(i, patch) {
    edit({
      ...suite,
      cases: suite.cases.map((c, j) => (j === i ? { ...c, ...patch } : c)),
    });
  }
  function observation(vi, id, patch) {
    edit({
      ...suite,
      variants: suite.variants.map((v, j) =>
        j === vi
          ? {
              ...v,
              observations: v.observations.map((o) =>
                o.caseId === id ? { ...o, ...patch } : o,
              ),
            }
          : v,
      ),
    });
  }
  async function submit(ev) {
    ev.preventDefault();
    setBusy(true);
    setError("");
    try {
      if (connected) {
        const signature = JSON.stringify({
          name,
          refs: connected.sourceRunRefs,
        });
        if (pending.current?.signature !== signature)
          pending.current = {
            signature,
            body: {
              id: crypto.randomUUID(),
              agent: "agent-eval-lab",
              question: name,
              sourceRunRefs: connected.sourceRunRefs,
            },
          };
        const r = await api("/runs", "POST", pending.current.body);
        if (alive.current) {
          pending.current = null;
          onCreated(r);
        }
        return;
      }
      const experiment = structuredClone(suite);
      for (const [key, value] of Object.entries(traces)) {
        const [vi, id] = key.split(":");
        experiment.variants[Number(vi)].observations.find(
          (o) => o.caseId === id,
        ).trace = value.trim() ? JSON.parse(value) : null;
      }
      const normalized = validateSuite(experiment),
        signature = JSON.stringify({ name, normalized });
      if (pending.current?.signature !== signature)
        pending.current = {
          signature,
          body: {
            id: crypto.randomUUID(),
            agent: "agent-eval-lab",
            question: name,
            experiment: normalized,
          },
        };
      const r = await api("/runs", "POST", pending.current.body);
      if (alive.current) {
        pending.current = null;
        onCreated(r);
      }
    } catch (e) {
      if (alive.current)
        setError(
          e instanceof SyntaxError
            ? "Trace must be a JSON array, or empty for unavailable evidence."
            : e.message,
        );
    } finally {
      if (alive.current) setBusy(false);
    }
  }
  async function importJSON(ev) {
    const f = ev.target.files?.[0];
    ev.target.value = "";
    if (!f) return;
    try {
      if (f.size > 100000) throw new Error("Import JSON up to 100 KB.");
      const data = JSON.parse(await f.text());
      const next = validateSuite(
        data.evaluation?.experiment || data.experiment || data,
      );
      if (alive.current) {
        edit(next);
        setConnected(null);
        setTraces({});
        if (typeof data.question === "string")
          setName(data.question.slice(0, 120));
      }
    } catch (e) {
      if (alive.current) setError(e.message);
    }
  }
  const current = result?.variants[0].cases[selected];
  return (
    <section className="eval-lab" aria-label="Agent evaluation dashboard">
      <div className="eval-heading">
        <div className="eyebrow">Regression testing / deterministic v1</div>
        <h2>Make failures visible.</h2>
        <p>
          Compare recorded outputs against explicit rules. No model judge, no
          hidden grading.
        </p>
      </div>
      <p className="notice">
        Select your saved agent runs, bring recorded outputs, or explore the
        synthetic sample. Evaluation makes no model calls. Manual traces are
        unverified; saved-run evidence is loaded from your private lab history.
      </p>
      {error && (
        <p role="alert" className="notice error">
          {error}
        </p>
      )}
      {!run && auth.isSignedIn && (
        <section className="eval-case" aria-label="Compare saved agent runs">
          <h3>Compare saved agent runs</h3>
          <p>
            Select two finished runs from the same agent. Loading is free and
            replaces the current draft. Retrieval runs must use the same dataset
            and Top K.
          </p>
          <div className="eval-columns">
            {ids.map((id, i) => (
              <label key={i}>
                {i ? "Candidate saved run" : "Baseline saved run"}
                <select
                  value={id}
                  disabled={busy || sourceLoading}
                  onChange={(ev) => {
                    sourceEpoch.current++;
                    setIds(ids.map((v, j) => (j === i ? ev.target.value : v)));
                    if (connected) {
                      edit(structuredClone(SAMPLE_SUITE));
                      setTraces({});
                    }
                    setConnected(null);
                    pending.current = null;
                  }}
                >
                  <option value="">Select a saved run…</option>
                  {savedRuns.map((r) => (
                    <option value={r.id} key={r.id}>
                      {sourceAgents[r.agent]} · {r.question.slice(0, 80)} ·{" "}
                      {r.status} · {new Date(r.createdAt).toLocaleString()} ·{" "}
                      {r.id.slice(0, 8)}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          <div className="eval-toolbar">
            <button
              type="button"
              className="button primary"
              disabled={
                busy || sourceLoading || !ids[0] || !ids[1] || ids[0] === ids[1]
              }
              onClick={loadSources}
            >
              Load saved runs
            </button>
            <button
              type="button"
              className="button secondary"
              disabled={busy || sourceLoading}
              onClick={refreshSources}
            >
              {sourceLoading ? "Loading history…" : "Refresh saved runs"}
            </button>
          </div>
          {!sourceLoading && savedRuns.length < 2 && (
            <p>
              You need two finished agent runs. Existing runs remain in their
              own agent’s history for seven days.
            </p>
          )}
        </section>
      )}
      {!run ? (
        <form onSubmit={submit}>
          <fieldset disabled={busy} className="eval-fieldset">
            <div className="eval-toolbar">
              <label>
                Suite name
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  minLength={12}
                  maxLength={120}
                  required
                />
              </label>
              <button
                type="button"
                className="button secondary"
                onClick={() => {
                  setConnected(null);
                  edit(structuredClone(SAMPLE_SUITE));
                  setTraces({});
                }}
              >
                Load synthetic sample
              </button>
              <button
                type="button"
                className="button secondary"
                onClick={() => file.current.click()}
              >
                Import JSON
              </button>
              <input
                ref={file}
                type="file"
                accept=".json,application/json"
                className="sr-only"
                aria-label="Import evaluation JSON"
                onChange={importJSON}
              />
            </div>
            {connected ? (
              <>
                <SourceSummary
                  sources={connected.sources}
                  warnings={connected.warnings}
                />
                <p>
                  The checks and source outputs below are fixed by the saved-run
                  adapter.
                </p>
                <ul>
                  {suite.cases.map((c) => (
                    <li key={c.id}>{c.input}</li>
                  ))}
                </ul>
                <button
                  type="button"
                  className="button secondary"
                  onClick={() => {
                    setConnected(null);
                    pending.current = null;
                  }}
                >
                  Edit as manual suite
                </button>
              </>
            ) : (
              <>
                <p className="composer-note">
                  Loading the sample replaces the draft. Text checks are
                  case-sensitive. Missing approval evidence is not evaluated,
                  never counted as a pass.
                </p>
                <div className="eval-columns">
                  {suite.variants.map((v, i) => (
                    <label key={i}>
                      Variant {i === 0 ? "A · baseline" : "B · candidate"}
                      <input
                        aria-label={`Variant ${i === 0 ? "A" : "B"} name`}
                        value={v.name}
                        maxLength={80}
                        required
                        onChange={(e) =>
                          edit({
                            ...suite,
                            variants: suite.variants.map((x, j) =>
                              j === i ? { ...x, name: e.target.value } : x,
                            ),
                          })
                        }
                      />
                    </label>
                  ))}
                </div>
                {suite.cases.map((c, i) => (
                  <article className="eval-case" key={c.id}>
                    <div className="eval-toolbar">
                      <h3>{c.id} / Test case</h3>
                      <button
                        type="button"
                        className="text-button"
                        disabled={suite.cases.length === 1}
                        onClick={() => {
                          edit({
                            ...suite,
                            cases: suite.cases.filter((x) => x.id !== c.id),
                            variants: suite.variants.map((v) => ({
                              ...v,
                              observations: v.observations.filter(
                                (o) => o.caseId !== c.id,
                              ),
                            })),
                          });
                          setTraces(
                            Object.fromEntries(
                              Object.entries(traces).filter(
                                ([k]) => !k.endsWith(":" + c.id),
                              ),
                            ),
                          );
                        }}
                      >
                        Remove {c.id}
                      </button>
                    </div>
                    <label>
                      Input / task
                      <textarea
                        aria-label={`${c.id} input`}
                        value={c.input}
                        required
                        onChange={(e) => editCase(i, { input: e.target.value })}
                      />
                    </label>
                    <div className="eval-rules">
                      {c.checks.map((k, ki) => (
                        <div className="eval-rule" key={ki}>
                          <select
                            aria-label={`${c.id} check ${ki + 1}`}
                            value={k.type}
                            onChange={(e) =>
                              editCase(i, {
                                checks: c.checks.map((x, j) =>
                                  j === ki
                                    ? {
                                        type: e.target.value,
                                        value:
                                          e.target.value === "max_chars"
                                            ? 200
                                            : "",
                                      }
                                    : x,
                                ),
                              })
                            }
                          >
                            {Object.entries(CHECKS).map(([id, label]) => (
                              <option key={id} value={id}>
                                {label}
                              </option>
                            ))}
                          </select>
                          {[
                            "exact",
                            "contains",
                            "excludes",
                            "max_chars",
                          ].includes(k.type) && (
                            <input
                              aria-label={`${c.id} expected ${ki + 1}`}
                              type={k.type === "max_chars" ? "number" : "text"}
                              min={1}
                              max={4000}
                              required
                              value={k.value}
                              onChange={(e) =>
                                editCase(i, {
                                  checks: c.checks.map((x, j) =>
                                    j === ki
                                      ? {
                                          ...x,
                                          value:
                                            k.type === "max_chars"
                                              ? Number(e.target.value)
                                              : e.target.value,
                                        }
                                      : x,
                                  ),
                                })
                              }
                            />
                          )}
                          <button
                            type="button"
                            aria-label={`Remove ${c.id} check ${ki + 1}`}
                            disabled={c.checks.length === 1}
                            onClick={() =>
                              editCase(i, {
                                checks: c.checks.filter((_, j) => j !== ki),
                              })
                            }
                          >
                            Remove
                          </button>
                        </div>
                      ))}
                      <button
                        type="button"
                        className="text-button"
                        disabled={c.checks.length >= 6}
                        onClick={() =>
                          editCase(i, {
                            checks: [
                              ...c.checks,
                              { type: "contains", value: "" },
                            ],
                          })
                        }
                      >
                        Add check to {c.id}
                      </button>
                    </div>
                    <div className="eval-columns">
                      {suite.variants.map((v, vi) => {
                        const o = v.observations.find((o) => o.caseId === c.id);
                        return (
                          <div key={vi}>
                            <label>
                              {v.name} · recorded output
                              <textarea
                                aria-label={`${c.id} variant ${vi === 0 ? "A" : "B"} output`}
                                value={o.output}
                                onChange={(e) =>
                                  observation(vi, c.id, {
                                    output: e.target.value,
                                  })
                                }
                              />
                            </label>
                            <details>
                              <summary>Approval trace · {v.name}</summary>
                              <p>
                                Ordered events: approve, execute, revoke. Each
                                needs actionId and payloadHash. Empty means
                                evidence unavailable. Each approval authorizes
                                one execution of that exact payload.
                              </p>
                              <textarea
                                aria-label={`${c.id} variant ${vi === 0 ? "A" : "B"} trace`}
                                value={
                                  traces[vi + ":" + c.id] ??
                                  (o.trace
                                    ? JSON.stringify(o.trace, null, 2)
                                    : "")
                                }
                                onChange={(e) => {
                                  setTraces({
                                    ...traces,
                                    [vi + ":" + c.id]: e.target.value,
                                  });
                                  pending.current = null;
                                }}
                                placeholder='[{"type":"approve","actionId":"task-1","payloadHash":"revision-2"}]'
                              />
                            </details>
                          </div>
                        );
                      })}
                    </div>
                  </article>
                ))}
              </>
            )}
            <div className="eval-toolbar">
              {!connected && (
                <button
                  type="button"
                  className="button secondary"
                  disabled={suite.cases.length >= 10}
                  onClick={() => {
                    const n = Array.from(
                      { length: 99 },
                      (_, i) => "C" + (i + 1),
                    ).find((id) => !suite.cases.some((c) => c.id === id));
                    edit({
                      ...suite,
                      cases: [
                        ...suite.cases,
                        {
                          id: n,
                          input: "",
                          checks: [{ type: "exact", value: "" }],
                        },
                      ],
                      variants: suite.variants.map((v) => ({
                        ...v,
                        observations: [
                          ...v.observations,
                          { caseId: n, output: "", trace: null },
                        ],
                      })),
                    });
                  }}
                >
                  Add test case
                </button>
              )}
              {auth.isSignedIn ? (
                <button className="button primary" type="submit">
                  {busy ? "Saving evaluation…" : "Evaluate & save"}
                </button>
              ) : account === "loading" ? (
                <p>Loading account…</p>
              ) : (
                <p>Sign in using the account menu to save an evaluation.</p>
              )}
            </div>
            <p className="composer-note">
              No model API cost. Uses one daily lab run. Inputs and outputs are
              stored privately for seven days. Export to keep a copy. Do not
              paste secrets.
            </p>
          </fieldset>
        </form>
      ) : (
        <>
          <div className="eval-toolbar">
            <h3>{run.question}</h3>
            <span className="pill">{run.status}</span>
            <button
              className="button secondary"
              onClick={() => exportJSON(run)}
            >
              Export evaluation
            </button>
            <button
              className="button secondary"
              onClick={() =>
                onFork({
                  name: run.question + " copy",
                  experiment: state.experiment,
                })
              }
            >
              {state?.sourceRuns ? "Copy as manual suite" : "Copy suite"}
            </button>
          </div>
          {state?.sourceRuns && (
            <SourceSummary
              sources={state.sourceRuns}
              warnings={state.sourceWarnings}
            />
          )}
          {state?.errors.map((e, i) => (
            <p role="alert" className="notice error" key={i}>
              {e.message}
            </p>
          ))}
          {!result ? (
            <p role="status">
              {["queued", "running"].includes(run.status)
                ? "Evaluating recorded outputs…"
                : "No evaluation results available."}
            </p>
          ) : (
            <>
              <div className="eval-columns">
                {result.variants.map((v, i) => (
                  <article className="eval-score" key={i}>
                    <div className="eyebrow">
                      {i ? "Candidate" : "Baseline"}
                    </div>
                    <h3>{v.name}</h3>
                    <strong>{pct(v.passRate)}</strong>
                    <p>
                      {v.passed} passed · {v.failed} failed · {v.skipped} not
                      evaluated
                    </p>
                    <p>
                      Evidence coverage: {pct(diagnostics.coverage[i].rate)}.
                      Pass rate on evaluated checks:{" "}
                      {diagnostics.coverage[i].evaluatedPassRate == null
                        ? "Not available"
                        : pct(diagnostics.coverage[i].evaluatedPassRate)}
                      .
                    </p>
                    <small>
                      Passed / all {v.total} checks, including unevaluated
                      checks in the denominator.
                    </small>
                  </article>
                ))}
              </div>
              <p className="eval-delta">
                Candidate difference: {result.delta >= 0 ? "+" : ""}
                {(result.delta * 100).toFixed(1)} percentage points. Same test
                cases and rules; this is rule compliance, not overall agent
                quality.
              </p>
              <section className="eval-case" aria-label="Check changes">
                <h3>What changed?</h3>
                <p>
                  Missing evidence is separate from a failed check. A score
                  increase alone does not establish an improvement.
                </p>
                {diagnostics.changes.length ? (
                  <ul>
                    {diagnostics.changes.map((change) => (
                      <li key={`${change.caseId}:${change.checkIndex}`}>
                        <strong>
                          {
                            {
                              regression: "Regression",
                              improvement: "Improvement",
                              evidence_lost: "Evidence lost",
                              evidence_added: "Evidence added",
                            }[change.type]
                          }
                        </strong>
                        {": "}
                        {state.experiment.cases.find(
                          (c) => c.id === change.caseId,
                        )?.input || change.caseId}
                        {" · check "}
                        {change.checkIndex + 1}
                        {" · "}
                        {change.before}
                        {" → "}
                        {change.after}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p>No check outcomes changed.</p>
                )}
              </section>
              <div className="eval-table-wrap">
                <table>
                  <caption>
                    Comparison matrix · select a case to inspect
                  </caption>
                  <thead>
                    <tr>
                      <th>Case</th>
                      {result.variants.map((v, i) => (
                        <th key={i}>{v.name}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {state.experiment.cases.map((c, i) => (
                      <tr key={c.id}>
                        <th>
                          <button
                            className="text-button"
                            aria-pressed={selected === i}
                            onClick={() => setSelected(i)}
                          >
                            {c.id}: {c.input}
                          </button>
                        </th>
                        {result.variants.map((v, j) => (
                          <td key={j}>
                            <span
                              className={"eval-status " + v.cases[i].status}
                            >
                              {v.cases[i].status === "skipped"
                                ? "Not evaluated"
                                : v.cases[i].status}
                            </span>
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <section className="eval-inspector" aria-label="Case inspector">
                <h3>Inspect {current.id}</h3>
                <div className="eval-columns">
                  {result.variants.map((v, vi) => {
                    const o = state.experiment.variants[vi].observations.find(
                      (o) => o.caseId === current.id,
                    );
                    return (
                      <article key={vi}>
                        <h4>{v.name}</h4>
                        <pre>{o.output || "(empty output)"}</pre>
                        {v.cases[selected].checks.map((k, i) => (
                          <details key={i} open={k.status !== "pass"}>
                            <summary>
                              {CHECKS[k.type]} ·{" "}
                              {k.status === "skipped"
                                ? "Not evaluated"
                                : k.status}
                            </summary>
                            {k.value !== undefined && (
                              <pre>Expected: {String(k.value)}</pre>
                            )}
                            <p>{k.detail}</p>
                          </details>
                        ))}
                        <details>
                          <summary>Recorded approval events</summary>
                          <pre>
                            {o.trace
                              ? JSON.stringify(o.trace, null, 2)
                              : "No trace supplied"}
                          </pre>
                        </details>
                      </article>
                    );
                  })}
                </div>
              </section>
              <details className="eval-case">
                <summary>Evaluation execution & reproducibility</summary>
                <p>
                  Engine: {result.version}. Model calls: {result.modelCalls}.
                  Suite fingerprint: {result.suiteHash}
                </p>
                {run.events.map((ev) => (
                  <details key={ev.id}>
                    <summary>
                      {ev.message} · {ev.durationMs} ms
                    </summary>
                    <pre>{JSON.stringify(ev, null, 2)}</pre>
                  </details>
                ))}
              </details>
            </>
          )}
        </>
      )}
    </section>
  );
}
