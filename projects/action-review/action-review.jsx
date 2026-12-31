import React, { useState } from "react";
import {
  ShieldCheck,
  ArrowRight,
  Check,
  X,
  Download,
  LoaderCircle,
} from "lucide-react";
import "./action-review.css";
const labels = {
  queued: "Planning",
  running: "Planning",
  awaiting_approval: "Awaiting approval",
  approved: "Approved · ready to execute",
  complete: "Executed",
  rejected: "Rejected",
  stale: "Stale · new review required",
  failed: "Planning failed",
  no_changes: "No changes proposed",
  cancelled: "Stopped",
};
export function ActionReview({ run, api, onChange, onCreated, auth, account }) {
  const [goal, setGoal] = useState(
    "Close tasks that have shipped and passed QA. Leave unfinished work unchanged.",
  );
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [requestId, setRequestId] = useState(null);
  const s = run?.review,
    p = s?.proposal;
  async function create(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const id = requestId || crypto.randomUUID();
    setRequestId(id);
    try {
      const r = await api("/runs", "POST", {
        id,
        agent: "action-review",
        question: goal,
      });
      onCreated(r);
      setRequestId(null);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function decide(command, extra = {}) {
    setBusy(true);
    setError("");
    try {
      const r = await api(`/actions/${run.id}/${command}`, "POST", {
        version: run.version,
        digest: p?.digest,
        ...extra,
      });
      onChange(r);
    } catch (e) {
      setError(e.message);
      try {
        onChange(await api("/runs/" + run.id));
      } catch {}
    } finally {
      setBusy(false);
    }
  }
  function download() {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(run, null, 2)], { type: "application/json" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = `action-review-${run.id}.json`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
  return (
    <section className="action-workspace" aria-label="Action Review workspace">
      <div className="action-intro">
        <ShieldCheck size={24} />
        <div>
          <strong>A proposal is not permission.</strong>
          <p>
            Review the exact changes. Approve them. Then execute against the
            current state.
          </p>
        </div>
      </div>
      <p className="action-boundary">
        Private sandbox · Each review has its own three-task board. Only task
        statuses can change. No external accounts, code execution, emails or
        real tickets are involved. The model proposes; the server enforces
        approval.
      </p>
      {error && (
        <div role="alert" className="notice error">
          {error}
        </div>
      )}
      {!run ? (
        <form className="action-brief" onSubmit={create}>
          <label htmlFor="action-goal">What should the agent propose?</label>
          <textarea
            id="action-goal"
            value={goal}
            onChange={(e) => {
              setGoal(e.target.value);
              setRequestId(null);
            }}
            minLength={12}
            maxLength={800}
            required
            disabled={busy}
          />
          <div className="action-samples">
            <span>Sandbox context</span>
            <ul>
              <li>
                TASK-101 · Onboarding guide is reviewed, but not yet published.
              </li>
              <li>TASK-102 · Sign-in fix has shipped and passed QA.</li>
              <li>TASK-103 · CSV export has not started.</li>
            </ul>
          </div>
          {auth.isSignedIn ? (
            <button
              className="button"
              disabled={busy || goal.trim().length < 12}
            >
              {busy ? (
                <LoaderCircle className="spin" size={16} />
              ) : (
                <ArrowRight size={16} />
              )}{" "}
              Propose changes
            </button>
          ) : (
            account
          )}
          <p className="composer-note">
            One bounded model call. Uses the shared $5/day allowance and one of
            your five daily runs. Reviews and audit history are private to your
            account for seven days. Export to keep a copy.
          </p>
        </form>
      ) : (
        <>
          <div className="action-review-heading">
            <div>
              <span className="eyebrow">REVIEW CASE</span>
              <h2>{run.question}</h2>
              <span className="pill" role="status">
                {labels[run.status] || run.status}
              </span>
            </div>
            <button className="button secondary" onClick={download}>
              <Download size={16} /> Export review
            </button>
          </div>
          {["queued", "running"].includes(run.status) && (
            <p className="notice" role="status">
              <LoaderCircle size={18} className="spin" /> The agent is drafting
              a proposal. No tasks have changed.
            </p>
          )}
          {s?.errors?.map((e, i) => (
            <p className="notice error" key={i}>
              {e.message}
            </p>
          ))}
          <div className="action-columns">
            <section className="action-panel">
              <div className="eyebrow">01 / CURRENT BOARD</div>
              <h3>Your sandbox tasks</h3>
              {s?.tasks.map((t) => (
                <article className="sandbox-task" key={t.id}>
                  <small>{t.id}</small>
                  <strong>{t.title}</strong>
                  <span className="task-status">
                    {t.status.replaceAll("_", " ")}
                  </span>
                  <p>{t.context}</p>
                </article>
              ))}
            </section>
            <section className="action-panel">
              <div className="eyebrow">02 / PROPOSED CHANGES</div>
              <h3>Inspect the diff</h3>
              {!p ? (
                <p>The proposal will appear here after planning.</p>
              ) : (
                <>
                  <p>{p.summary}</p>
                  {!p.actions.length && (
                    <p>
                      The agent did not find a justified change. Nothing will
                      execute.
                    </p>
                  )}
                  {p.actions.map((a) => (
                    <article className="action-diff" key={a.taskId}>
                      <small>{a.taskId}</small>
                      <strong>{a.title}</strong>
                      <div className="status-diff">
                        <del>{a.before.replaceAll("_", " ")}</del>
                        <ArrowRight size={18} />
                        <ins>{a.after.replaceAll("_", " ")}</ins>
                      </div>
                      <p>{a.reason}</p>
                    </article>
                  ))}
                  <details>
                    <summary>Approval scope</summary>
                    <p>
                      All {p.actions.length} listed changes, bound to board
                      revision {p.boardRevision}. Approval never includes future
                      changes.
                    </p>
                    <code>{p.digest}</code>
                  </details>
                </>
              )}
            </section>
          </div>
          {p && p.actions.length > 0 && (
            <section className="action-panel approval-panel">
              <div>
                <div className="eyebrow">03 / YOUR DECISION</div>
                <h3>
                  {run.status === "complete"
                    ? "Approved changes executed"
                    : run.status === "approved"
                      ? "Approval recorded. Execution is separate."
                      : "You control what happens next."}
                </h3>
                <p>
                  {s.approval
                    ? `Approved ${new Date(s.approval.at).toLocaleString()}.`
                    : "No active approval."}{" "}
                  Permission: {s.canExecute ? "enabled" : "revoked"}.
                </p>
              </div>
              <div className="decision-buttons">
                <button
                  className="button"
                  disabled={
                    busy || run.status !== "awaiting_approval" || !s.canExecute
                  }
                  onClick={() => decide("approve")}
                >
                  <Check size={16} /> Approve these changes
                </button>
                <button
                  className="button"
                  disabled={busy || run.status !== "approved" || !s.canExecute}
                  onClick={() => decide("execute")}
                >
                  Execute approved changes <ArrowRight size={16} />
                </button>
                <button
                  className="button secondary"
                  disabled={
                    busy ||
                    !["awaiting_approval", "approved", "stale"].includes(
                      run.status,
                    )
                  }
                  onClick={() => decide("reject")}
                >
                  <X size={16} /> Reject proposal
                </button>
              </div>
              {run.status === "stale" && (
                <p role="alert">
                  The board changed after this proposal was created. Start a new
                  review; this proposal cannot execute.
                </p>
              )}
            </section>
          )}
          {["awaiting_approval", "approved", "stale"].includes(run.status) && (
            <details className="action-panel">
              <summary>Test the approval boundaries</summary>
              <p>
                These controls modify only this sandbox. Revoking permission
                clears approval. Editing a task invalidates the proposal, even
                when the proposed task is different.
              </p>
              <button
                className="button secondary"
                disabled={busy}
                onClick={() => decide("permission", { allowed: !s.canExecute })}
              >
                {s.canExecute
                  ? "Revoke execution permission"
                  : "Restore execution permission"}
              </button>
              <div className="sandbox-edits">
                {s.tasks.map((t) => (
                  <label key={t.id}>
                    {t.id} status
                    <select
                      aria-label={"Edit " + t.id + " status"}
                      value={t.status}
                      disabled={busy}
                      onChange={(e) =>
                        decide("edit", { taskId: t.id, status: e.target.value })
                      }
                    >
                      {["open", "in_progress", "done"].map((v) => (
                        <option value={v} key={v}>
                          {v.replaceAll("_", " ")}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
            </details>
          )}
          <section className="action-panel">
            <div className="eyebrow">04 / AUDIT HISTORY</div>
            <h3>What actually happened</h3>
            <p>
              Recorded tool inputs, decisions and outputs—not hidden model
              reasoning. Every event belongs to this review and your account.
            </p>
            <ol className="action-audit">
              {run.events.map((event) => (
                <li key={event.id}>
                  <details>
                    <summary>
                      <strong>{event.stage.replaceAll("_", " ")}</strong>
                      <span>
                        {new Date(event.at).toLocaleTimeString()} ·{" "}
                        {event.status}
                      </span>
                    </summary>
                    <p>{event.message}</p>
                    <h4>Input</h4>
                    <pre>{JSON.stringify(event.input, null, 2)}</pre>
                    <h4>Output</h4>
                    <pre>{JSON.stringify(event.output, null, 2)}</pre>
                  </details>
                </li>
              ))}
            </ol>
          </section>
        </>
      )}
    </section>
  );
}
