import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  GitBranch,
  GitFork,
  ArrowLeft,
  Radio,
  ShieldOff,
  Clock3,
  Send,
  Check,
  Play,
  Pause,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  Download,
  History,
  Activity,
  CheckCircle2,
  AlertTriangle,
  ShieldCheck,
  ArrowRight,
  Database,
  Monitor,
  TimerReset,
} from "lucide-react";
import { checkpoint, simulate } from "./experiment.mjs";
import "./dashboard.css";

const faults = [
  ["after", "Lost response", "Reply drops after commit", Radio],
  ["before", "Lost request", "Write never reaches board", Send],
  ["revoked", "Permission revoked", "Access removed before write", ShieldOff],
  [
    "revoked-in-flight",
    "Revoked in flight",
    "Access lost during timeout",
    Clock3,
  ],
  ["none", "Clean control", "No disruption", CheckCircle2],
];
const title = (id) => faults.find((f) => f[0] === id)[1];
const key = "mw.reliability.v1";
function historyList() {
  try {
    return JSON.parse(localStorage.getItem(key) || "[]")
      .filter((h) => faults.some((f) => f[0] === h.fault))
      .slice(0, 12);
  } catch {
    return [];
  }
}
const policies = {
  stop: "Stop on timeout",
  reconcile: "Read back & reconcile",
};
const conclusions = {
  after:
    "The reply vanished after the write. Reading the matching receipt confirms success without sending a second write.",
  before:
    "The request never arrived. The unchanged approval allows one retry, which closes the task.",
  revoked:
    "Execution was denied. Both clients respect the permission change and leave the task untouched.",
  "revoked-in-flight":
    "The request disappeared and permission changed. Reading back the board prevents an unauthorized retry.",
  none: "Both clients receive the same receipt. Recovery adds no extra write on a clean run.",
};
function App({ start, initial }) {
  const [pair, setPair] = useState(initial),
    [chosen, setChosen] = useState("after"),
    [step, seek] = useState(initial[1].frames.length - 1),
    [playing, play] = useState(false),
    [history, remember] = useState(historyList),
    [open, show] = useState(false),
    [busy, lock] = useState(false),
    [message, msg] = useState("");
  const [a, b] = pair,
    fault = a.outcome.fault,
    last = Math.max(...pair.map((x) => x.frames.length)) - 1;
  const at = (r) => r.frames[Math.min(step, r.frames.length - 1)];
  const canFork = a.frames[2].observed === "timeout" && step === 2;
  function go(i) {
    play(false);
    seek(i);
  }
  useEffect(() => {
    if (!playing) return;
    if (step >= last) {
      play(false);
      return;
    }
    const t = setTimeout(() => seek(step + 1), 660);
    return () => clearTimeout(t);
  }, [step, playing, last, pair]);
  async function run(id, fork = false, save = true) {
    lock(true);
    play(false);
    msg("");
    try {
      const baseline = fork ? a : await simulate(start, id, "stop");
      const variant = await simulate(
        start,
        id,
        "reconcile",
        fork ? a.frames[2] : null,
      );
      if (fork) variant.frames = [...a.frames.slice(0, 3), ...variant.frames];
      setPair([baseline, variant]);
      setChosen(id);
      seek(fork ? 2 : 0);
      play(true);
      show(false);
      if (save) {
        const next = [{ fault: id, at: Date.now(), fork }, ...history].slice(
          0,
          12,
        );
        remember(next);
        try {
          localStorage.setItem(key, JSON.stringify(next));
        } catch {
          msg("History is only available until you leave this page.");
        }
      }
    } catch {
      msg("Simulation failed. Choose a scenario and try again.");
    } finally {
      lock(false);
    }
  }
  function download() {
    const url = URL.createObjectURL(
      new Blob(
        [
          JSON.stringify(
            {
              version: 1,
              scenario: fault,
              fixture: "TASK-102",
              branches: pair,
            },
            null,
            2,
          ),
        ],
        { type: "application/json" },
      ),
    );
    const link = document.createElement("a");
    link.download = "reliability-" + fault + ".json";
    link.href = url;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <>
      <header>
        <nav>
          <a href="/" className="brand">
            <i>
              <GitBranch />
            </i>
            mergewhy <span>/ labs</span>
          </a>
          <a href="/">
            <ArrowLeft /> Explore labs
          </a>
        </nav>
      </header>
      <main>
        <div className="intro">
          <div>
            <small>
              <Activity /> ACTION REVIEW &nbsp;/&nbsp; SIMULATOR
            </small>
            <h1>Reliability Lab</h1>
            <p>
              Break a request, rewind the incident and compare two recovery
              policies.
            </p>
          </div>
          <div className="tools">
            <button aria-expanded={open} onClick={() => show(!open)}>
              <History /> History ({history.length})
            </button>
            <button onClick={download}>
              <Download /> Export JSON
            </button>
          </div>
        </div>
        {open && (
          <section className="history">
            <b>Recent experiments · this browser</b>
            <p>
              Replay a saved scenario using the current simulator. Only the last
              12 settings are stored.
            </p>
            {history.length === 0
              ? "Run a comparison to save it here."
              : history.map((h) => (
                  <button key={h.at} onClick={() => run(h.fault, false, false)}>
                    {title(h.fault)} {h.fork ? "· fork" : ""} ·{" "}
                    {new Date(h.at).toLocaleString()} <ArrowRight />
                  </button>
                ))}
          </section>
        )}
        {message && <p role="alert">{message}</p>}
        <div className="layout">
          <aside>
            <small>01 &nbsp; / &nbsp; FAULT INJECTION</small>
            <h2>Choose a fault</h2>
            {faults.map(([id, name, desc, Icon]) => (
              <button
                className="fault"
                key={id}
                aria-pressed={id === chosen}
                onClick={() => setChosen(id)}
              >
                <Icon />
                <span>
                  {name}
                  <em>{desc}</em>
                </span>
                {chosen === id && <Check />}
              </button>
            ))}
            <button
              className="primary"
              disabled={busy}
              onClick={() => run(chosen)}
            >
              <Play /> Run comparison
            </button>
            <p className="fine">
              Synthetic board · Runs locally. <br />
              No account or API credits required
            </p>
          </aside>
          <div className="arena">
            <section className="screen">
              <div className="row">
                <small>
                  <TimerReset /> 02 &nbsp; / &nbsp; TIME TRAVEL
                </small>
                <span className="badge">{title(fault)}</span>
              </div>
              <h2>
                Close the sign-in fix <span>TASK-102</span>
              </h2>
              <div className="graph">
                {pair.map((r, j) => (
                  <div className="lane" style={{ "--steps": last + 1 }} key={j}>
                    <b>{j ? "B" : "A"}</b>
                    {r.frames.map((f, i) => (
                      <button
                        key={i}
                        className={
                          "node " +
                          (i <= step ? "passed " : "") +
                          (i === 2 && fault !== "none" ? "hit " : "") +
                          (i === Math.min(step, r.frames.length - 1)
                            ? "now"
                            : "")
                        }
                        aria-label={
                          (j ? "B" : "A") + " " + f.label + " step " + (i + 1)
                        }
                        onClick={() => go(i)}
                      >
                        <i />
                        <span className="long">{f.label}</span>
                        <span className="short">
                          {{
                            Approved: "Start",
                            Dispatch: "Send",
                            Confirmed: "Done",
                            "Read back": "Read",
                            Stopped: "Stop",
                            Timeout: "Lost",
                            Blocked: "Block",
                            Denied: "Deny",
                            Receipt: "OK",
                          }[f.label] || f.label}
                        </span>
                      </button>
                    ))}
                  </div>
                ))}
              </div>
              <div className="player">
                <button aria-label="Rewind to approval" onClick={() => go(0)}>
                  <RotateCcw />
                </button>
                <button
                  aria-label="Previous step"
                  disabled={!step}
                  onClick={() => go(step - 1)}
                >
                  <ChevronLeft />
                </button>
                <button
                  className="play"
                  aria-label={playing ? "Pause" : "Play timeline"}
                  onClick={() => {
                    if (step === last) seek(0);
                    play(!playing);
                  }}
                >
                  {playing ? <Pause /> : <Play />}
                </button>
                <button
                  aria-label="Next step"
                  disabled={step === last}
                  onClick={() => go(step + 1)}
                >
                  <ChevronRight />
                </button>
                <input
                  aria-label="Timeline"
                  type="range"
                  min="0"
                  max={last}
                  value={step}
                  onChange={(e) => go(+e.target.value)}
                />
                <code>
                  {step + 1} / {last + 1}
                </code>
              </div>
            </section>
            <div className="fork">
              <p>
                {canFork
                  ? "Fork the saved timeout to rerun recovery only."
                  : step === 0
                    ? "Change the fault and run again from this approval."
                    : step === last
                      ? conclusions[fault]
                      : at(b).note}
              </p>
              {a.frames[2].observed === "timeout" && (
                <button
                  disabled={busy}
                  onClick={() => (canFork ? run(fault, true) : go(2))}
                >
                  {canFork ? <GitFork /> : <RotateCcw />}
                  {canFork ? "Fork & reconcile" : "Rewind to timeout"}
                </button>
              )}
            </div>
            <div className="row compare">
              <small>03 &nbsp; / &nbsp; SIDE BY SIDE</small>
              <span aria-live="polite">
                {playing
                  ? "Replaying…"
                  : step === last
                    ? "Comparison complete"
                    : "Inspecting checkpoint"}
              </span>
            </div>
            <div className="cards">
              {pair.map((r, j) => {
                const f = at(r),
                  state = f.board.state,
                  task = state.tasks.find((t) => t.id === "TASK-102");
                return (
                  <section key={j} className="card">
                    <h3>
                      <b>{j ? "B" : "A"}</b>
                      {policies[r.outcome.policy]}
                    </h3>
                    <div className={"status " + f.observed}>
                      {f.observed === "confirmed" ? (
                        <CheckCircle2 />
                      ) : f.observed === "timeout" ? (
                        <AlertTriangle />
                      ) : f.observed === "blocked" ? (
                        <ShieldCheck />
                      ) : (
                        <Activity />
                      )}
                      {f.observed}
                    </div>
                    <div className="metric">
                      <span>
                        <Monitor /> Attempts
                      </span>
                      <strong>{f.attempts}</strong>
                    </div>
                    <div className="metric">
                      <span>
                        <Database /> Writes
                      </span>
                      <strong>{f.writes}</strong>
                    </div>
                    <div className="metric">
                      <span>Task status</span>
                      <strong>{task.status.replace("_", " ")}</strong>
                    </div>
                    <div className="metric">
                      <span>Permission</span>
                      <strong>
                        {state.canExecute ? "Allowed" : "Revoked"}
                      </strong>
                    </div>
                    <details>
                      <summary>Inspect checkpoint</summary>
                      <p>{f.note}</p>
                      <pre>
                        {JSON.stringify(
                          {
                            request: f.request,
                            revision: state.boardRevision,
                            events: f.trace,
                          },
                          null,
                          2,
                        )}
                      </pre>
                    </details>
                  </section>
                );
              })}
            </div>
          </div>
        </div>
        <footer>
          Deterministic simulation · No production writes{" "}
          <a href="https://github.com/nagasatyadheerajanumala/mergewhy-labs/tree/main/projects/reliability-lab">
            Source & test cases <ArrowRight />
          </a>
        </footer>
      </main>
    </>
  );
}
async function mount() {
  const start = await checkpoint();
  const initial = await Promise.all(
    ["stop", "reconcile"].map((p) => simulate(start, "after", p)),
  );
  createRoot(document.getElementById("root")).render(
    <App start={start} initial={initial} />,
  );
}
mount().catch(
  () =>
    (document.getElementById("root").textContent =
      "Cannot initialize the simulator. Open this page over HTTPS or localhost in a modern browser."),
);
