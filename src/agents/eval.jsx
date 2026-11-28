import React, { useState, useRef, useEffect } from "react";
import { SAMPLE_SUITE, CHECKS, validateSuite } from "../../shared/eval.mjs";
import "./retrieval.css";
import "./eval.css";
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
        Bring outputs from two agent configurations, or explore the synthetic
        sample. This version checks supplied records; it does not run models,
        verify facts, or authenticate traces.
      </p>
      {error && (
        <p role="alert" className="notice error">
          {error}
        </p>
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
            <p className="composer-note">
              Loading the sample replaces the draft. Text checks are
              case-sensitive. Missing approval evidence is not evaluated, never
              counted as a pass.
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
                                      e.target.value === "max_chars" ? 200 : "",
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
                      {["exact", "contains", "excludes", "max_chars"].includes(
                        k.type,
                      ) && (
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
                        checks: [...c.checks, { type: "contains", value: "" }],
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
                              observation(vi, c.id, { output: e.target.value })
                            }
                          />
                        </label>
                        <details>
                          <summary>Approval trace · {v.name}</summary>
                          <p>
                            Ordered events: approve, execute, revoke. Each needs
                            actionId and payloadHash. Empty means evidence
                            unavailable. Each approval authorizes one execution
                            of that exact payload.
                          </p>
                          <textarea
                            aria-label={`${c.id} variant ${vi === 0 ? "A" : "B"} trace`}
                            value={
                              traces[vi + ":" + c.id] ??
                              (o.trace ? JSON.stringify(o.trace, null, 2) : "")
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
            <div className="eval-toolbar">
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
              Copy suite
            </button>
          </div>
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
