import React, { useEffect, useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import { ClerkProvider, SignInButton, UserButton, useAuth } from "@clerk/react";
import {
  ArrowUpRight,
  GitFork,
  GitBranch,
  FlaskConical,
  Search,
  Check,
  Clock,
  Layers,
  Play,
  Terminal,
  BookOpen,
  Download,
  ChevronRight,
  AlertCircle,
  LoaderCircle,
  Pause,
} from "lucide-react";
import "./style.css";
const REPO = "https://github.com/nagasatyadheerajanumala/mergewhy-labs";
const key = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY;
const local = import.meta.env.DEV && !key;
const API = import.meta.env.VITE_API_URL || "/api";
const sample =
  "When should a startup use hybrid search instead of vector-only search for a customer-support knowledge base? Consider exact product names, error codes, and paraphrased questions. Use official documentation and explain the tradeoffs.";
const stages = ["plan", "search", "read", "draft", "verify", "reflect"];
const labels = {
  plan: "Plan the investigation",
  search: "Search the web",
  read: "Read original sources",
  draft: "Draft grounded claims",
  verify: "Verify the evidence",
  reflect: "Find gaps & follow up",
  done: "Report ready",
};
function Authenticated() {
  const auth = useAuth();
  return (
    <Lab
      auth={auth}
      account={
        auth.isSignedIn ? (
          <UserButton />
        ) : (
          <SignInButton mode="modal">
            <button className="button small">Sign in</button>
          </SignInButton>
        )
      }
    />
  );
}
function Lab({
  auth = { isLoaded: true, isSignedIn: local, getToken: async () => null },
  account = null,
}) {
  const identity = useRef();
  identity.current = (auth.userId || "") + ":" + auth.isSignedIn;
  const [page, setPage] = useState("home"),
    [question, setQuestion] = useState(sample),
    [run, setRun] = useState(null),
    [history, setHistory] = useState([]),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [available, setAvailable] = useState(false),
    [filter, setFilter] = useState("all");
  async function api(path, method = "GET", body) {
    const startedFor = identity.current;
    const token = await auth.getToken();
    const response = await fetch(API + path, {
      method,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: "Bearer " + token } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await response.json();
    if (!response.ok)
      throw new Error(
        data.error ||
          "The request could not be completed. Check your run history before starting again.",
      );
    if (startedFor !== identity.current)
      throw new Error("Account changed. Reopen your run from My runs.");
    return data;
  }
  useEffect(() => {
    setRun(null);
    setHistory([]);
    setError("");
  }, [auth.userId, auth.isSignedIn]);
  useEffect(() => {
    fetch(API + "/config")
      .then((r) => r.json())
      .then((c) => setAvailable(c.available))
      .catch(() => setAvailable(false));
  }, []);
  useEffect(() => {
    if (page !== "history" || !auth.isSignedIn) return;
    let current = true;
    api("/runs")
      .then((d) => {
        if (current) setHistory(d.runs);
      })
      .catch((e) => {
        if (current) setError(e.message);
      });
    return () => {
      current = false;
    };
  }, [page, auth.isSignedIn, auth.userId]);
  useEffect(() => {
    if (!run || !auth.isSignedIn || !["queued", "running"].includes(run.status))
      return;
    let current = true;
    const timer = setInterval(() => {
      api("/runs/" + run.id)
        .then((r) => {
          if (current) setRun(r);
        })
        .catch((e) => {
          if (current) setError(e.message);
        });
    }, 2200);
    return () => {
      current = false;
      clearInterval(timer);
    };
  }, [run?.id, run?.status, auth.userId, auth.isSignedIn]);
  async function start(e) {
    e.preventDefault();
    if (!auth.isSignedIn) return;
    setError("");
    setBusy(true);
    try {
      const result = await api("/runs", "POST", {
        id: crypto.randomUUID(),
        question,
      });
      setRun(result);
      setPage("workbench");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function stop() {
    setBusy(true);
    try {
      setRun(await api("/runs/" + run.id + "/cancel", "POST"));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  function openLab() {
    setPage("workbench");
    setError("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  function exportRun() {
    const blob = new Blob([JSON.stringify(run, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "mergewhy-research-" + run.id + ".json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const active = run && ["queued", "running"].includes(run.status),
    r = run?.report;
  return (
    <>
      {local && (
        <div className="dev-banner">
          Local fixture preview · simulated research · no API charges · sign-in
          is not being tested
        </div>
      )}
      <header className="header">
        <button className="wordmark" onClick={() => setPage("home")}>
          <span className="brand-symbol">
            <GitBranch size={22} />
          </span>
          mergewhy<span className="labs">/ labs</span>
        </button>
        <nav aria-label="Main navigation">
          <button
            className={page === "home" ? "selected" : ""}
            onClick={() => setPage("home")}
          >
            Explore
          </button>
          <button
            className={page === "workbench" ? "selected" : ""}
            onClick={openLab}
          >
            Workbench
          </button>
          <button
            className={page === "history" ? "selected" : ""}
            onClick={() => setPage("history")}
          >
            My runs
          </button>
        </nav>
        <div className="header-actions">
          <a
            href={REPO}
            target="_blank"
            rel="noreferrer"
            className="source-link"
          >
            <GitFork size={16} /> Source
          </a>
          {account || (
            <span className="small-label">
              {local ? "Local preview" : "Sign-in setup pending"}
            </span>
          )}
        </div>
      </header>
      <main>
        {page === "home" && (
          <>
            <section className="hero">
              <div className="hero-copy">
                <div className="eyebrow">
                  <FlaskConical size={16} /> An open agent engineering lab
                </div>
                <h1>
                  Don’t just run
                  <br />
                  an agent.
                  <br />
                  <em>Understand it.</em>
                </h1>
                <p>
                  Real tasks. Visible decisions. Code you can make your own.
                  Explore how agents work—and where they break.
                </p>
                <div className="hero-actions">
                  <button className="button accent" onClick={openLab}>
                    Open the workbench <Play size={15} />
                  </button>
                  <a
                    href={REPO}
                    className="text-link"
                    target="_blank"
                    rel="noreferrer"
                  >
                    Explore the code <GitFork size={16} />
                  </a>
                </div>
                <div className="hero-footnote">
                  Built in the open. Evidence before confidence.
                </div>
              </div>
              <div
                className="blueprint"
                aria-label="Research Scout architecture illustration"
              >
                <div className="blueprint-head">
                  <span>Inside Research Scout</span>
                  <span className="mono">ARCHITECTURE / 01</span>
                </div>
                <div className="blueprint-body">
                  <div className="flow-node input-node">
                    <span className="node-icon">
                      <Terminal size={18} />
                    </span>
                    <div>
                      <small>THE INPUT</small>
                      <strong>A question worth asking.</strong>
                    </div>
                  </div>
                  <div className="connector" />
                  <div className="flow-pair">
                    <div className="flow-node">
                      <Search size={18} />
                      <strong>Search & read</strong>
                      <small>Original sources</small>
                    </div>
                    <div className="flow-node">
                      <Check size={18} />
                      <strong>Check claims</strong>
                      <small>Matched evidence</small>
                    </div>
                  </div>
                  <div className="feedback">
                    <GitBranch size={17} />
                    <span>Find the gaps. Ask again.</span>
                  </div>
                  <div className="flow-node output-node">
                    <Layers size={18} />
                    <div>
                      <small>THE OUTPUT</small>
                      <strong>An answer you can inspect.</strong>
                    </div>
                  </div>
                </div>
                <div className="blueprint-footer">
                  <span>Plan → retrieve → verify → follow up</span>
                  <span>Bounded by design</span>
                </div>
              </div>
            </section>
            <section className="catalog">
              <div className="section-top">
                <div>
                  <div className="eyebrow">The experiments</div>
                  <h2>A purpose for every agent.</h2>
                </div>
                <span className="section-note">
                  Start with a question. Leave with the code.
                </span>
              </div>
              <div className="agent-grid">
                <article className="agent-card featured">
                  <div className="card-top">
                    <div className="agent-icon">
                      <Search />
                    </div>
                    <span className="pill">First release</span>
                  </div>
                  <div className="card-type">Research / evidence</div>
                  <h3>Research Scout</h3>
                  <p>
                    Go beyond the first answer. Search original sources, follow
                    up on gaps, and check what the evidence supports.
                  </p>
                  <div className="tags">
                    <span>Plan & execute</span>
                    <span>Web retrieval</span>
                    <span>Verification</span>
                  </div>
                  <button className="card-link" onClick={openLab}>
                    Explore this agent <ChevronRight size={18} />
                  </button>
                </article>
                <article className="agent-card">
                  <div className="card-top">
                    <div className="agent-icon">
                      <Layers />
                    </div>
                    <span className="pill muted">Next experiment</span>
                  </div>
                  <div className="card-type">Retrieval / comparison</div>
                  <h3>Retrieval Lab</h3>
                  <p>
                    One corpus. Three approaches. Compare keyword, vector, and
                    hybrid retrieval against the same questions.
                  </p>
                  <div className="tags">
                    <span>Keyword</span>
                    <span>Vector</span>
                    <span>Hybrid</span>
                  </div>
                  <div className="card-bottom">In the build queue</div>
                </article>
                <article className="agent-card">
                  <div className="card-top">
                    <div className="agent-icon">
                      <GitBranch />
                    </div>
                    <span className="pill muted">Next experiment</span>
                  </div>
                  <div className="card-type">Tool use / human judgment</div>
                  <h3>Action Review</h3>
                  <p>
                    An agent proposes a change. You inspect the evidence and
                    decide what happens next. Approval is part of the
                    architecture.
                  </p>
                  <div className="tags">
                    <span>Tools</span>
                    <span>Routing</span>
                    <span>Human approval</span>
                  </div>
                  <div className="card-bottom">In the build queue</div>
                </article>
              </div>
            </section>
            <section className="principles">
              <div>
                <BookOpen size={23} />
                <h3>See the whole run.</h3>
                <p>
                  Inspect tool activity, source evidence, timings, and
                  failures—not just a polished final answer.
                </p>
              </div>
              <div>
                <FlaskConical size={23} />
                <h3>Question the architecture.</h3>
                <p>
                  Understand each design’s limits. Comparisons and evaluation
                  datasets are the next step.
                </p>
              </div>
              <div>
                <GitFork size={23} />
                <h3>Make it your starting point.</h3>
                <p>
                  Clone the repository, run the tests, and build with your own
                  model credentials.
                </p>
              </div>
            </section>
          </>
        )}
        {page === "workbench" && (
          <section className="workbench">
            <div className="crumb">
              <button onClick={() => setPage("home")}>The lab</button>
              <ChevronRight size={14} /> Research Scout
            </div>
            <div className="section-top">
              <div>
                <div className="eyebrow">The workbench</div>
                <h1>Follow the evidence.</h1>
              </div>
              <span className="pill">Research Scout · beta</span>
            </div>
            <p className="lead">
              Ask a focused question. Inspect the sources, the checks, and what
              remains uncertain.
            </p>
            <div className="work-grid">
              <aside>
                <h3>Under the hood</h3>
                <div className="stage-list">
                  {stages.map((s, i) => (
                    <div
                      key={s}
                      className={r?.stage === s && active ? "current" : ""}
                    >
                      <span>{i + 1}</span>
                      {labels[s]}
                    </div>
                  ))}
                </div>
                <div className="limits">
                  <strong>Small, deliberate boundaries.</strong>
                  <p>
                    Two search rounds. Up to six sources. Each claim checked
                    against retrieved passages.
                  </p>
                  <p>
                    Reports are private to your account and retained for seven
                    days.
                  </p>
                </div>
                <a
                  className="text-link"
                  href={REPO + "/tree/main/packages/scout"}
                  target="_blank"
                  rel="noreferrer"
                >
                  Read the implementation <GitFork size={15} />
                </a>
              </aside>
              <div className="bench-main">
                <form className="question-box" onSubmit={start}>
                  <label htmlFor="question">
                    What do you want to understand?
                  </label>
                  <textarea
                    id="question"
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    minLength={12}
                    maxLength={800}
                    disabled={active}
                    rows={5}
                  />
                  <div className="form-foot">
                    <span>{question.length} / 800</span>
                    {auth.isSignedIn ? (
                      <button
                        disabled={busy || active || !available}
                        className="button accent"
                      >
                        {busy ? (
                          <LoaderCircle className="spin" size={16} />
                        ) : (
                          <Play size={15} />
                        )}{" "}
                        Start research
                      </button>
                    ) : key ? (
                      <SignInButton mode="modal">
                        <button type="button" className="button accent">
                          Sign in to run
                        </button>
                      </SignInButton>
                    ) : (
                      <button disabled className="button">
                        Live setup pending
                      </button>
                    )}
                  </div>
                  <p className="privacy-note">
                    Questions and excerpts are sent to OpenAI. Avoid private or
                    sensitive information. Model checks can be wrong.
                  </p>
                </form>
                {!available && !local && (
                  <div className="notice">
                    Live research is being configured. The code and architecture
                    are available to explore.
                  </div>
                )}
                {error && (
                  <div className="notice error" role="alert">
                    <AlertCircle size={18} />
                    {error}
                  </div>
                )}
                {run && (
                  <>
                    <div className="run-toolbar">
                      <div>
                        <span
                          className={
                            "pill " + (run.status === "failed" ? "danger" : "")
                          }
                        >
                          {active ? "In progress" : run.status}
                        </span>
                        <span className="mono">{run.id.slice(0, 8)}</span>
                      </div>
                      {active ? (
                        <button
                          className="text-link"
                          disabled={busy}
                          onClick={stop}
                        >
                          <Pause size={15} /> Stop run
                        </button>
                      ) : (
                        <button className="text-link" onClick={exportRun}>
                          <Download size={15} /> Export JSON
                        </button>
                      )}
                    </div>
                    {active && (
                      <div className="running-state" role="status">
                        <LoaderCircle className="spin" size={19} />
                        <div>
                          <strong>
                            {run.status === "queued"
                              ? "Queued for research"
                              : labels[r.stage]}
                          </strong>
                          <p>
                            You can leave this page. The background workflow
                            will continue.
                          </p>
                        </div>
                      </div>
                    )}
                    {run.events.length > 0 && (
                      <details className="timeline" open={active}>
                        <summary>
                          Execution trail{" "}
                          <span>{run.events.length} completed steps</span>
                        </summary>
                        {run.events.map((e, i) => (
                          <div className="event" key={i}>
                            <span className={"event-icon " + e.status}>
                              {e.status === "failed" ? (
                                <AlertCircle size={14} />
                              ) : (
                                <Check size={14} />
                              )}
                            </span>
                            <div>
                              <strong>{labels[e.stage]}</strong>
                              <p>{e.message}</p>
                            </div>
                            <span>{(e.durationMs / 1000).toFixed(1)}s</span>
                          </div>
                        ))}
                      </details>
                    )}
                    {r.errors?.length > 0 && (
                      <div className="notice error">
                        <div>
                          <strong>
                            {r.sources.length
                              ? "Limits encountered"
                              : "Research stopped before a report was ready"}
                          </strong>
                          {r.errors.map((e, i) => (
                            <p key={i}>{e.message}</p>
                          ))}
                        </div>
                      </div>
                    )}
                    {!active &&
                      (r.sources.length > 0 || r.claims.length > 0) && (
                        <div className="results">
                          <div className="result-stats">
                            <div>
                              <strong>{r.sources.length}</strong>
                              <span>Sources read</span>
                            </div>
                            <div>
                              <strong>
                                {
                                  r.claims.filter(
                                    (c) => c.verdict === "supported",
                                  ).length
                                }
                              </strong>
                              <span>Supported claims</span>
                            </div>
                            <div>
                              <strong>{r.searches.length}</strong>
                              <span>Search rounds</span>
                            </div>
                          </div>
                          <div className="result-heading">
                            <h2>Claims, checked.</h2>
                            <label className="filter">
                              Show{" "}
                              <select
                                aria-label="Filter claims"
                                value={filter}
                                onChange={(e) => setFilter(e.target.value)}
                              >
                                <option value="all">All claims</option>
                                <option value="supported">Supported</option>
                                <option value="insufficient">
                                  Not verified
                                </option>
                                <option value="contradicted">
                                  Contradicted
                                </option>
                              </select>
                            </label>
                          </div>
                          {r.claims
                            .filter(
                              (c) => filter === "all" || c.verdict === filter,
                            )
                            .map((c) => (
                              <article className="claim" key={c.id}>
                                <span className={"verdict " + c.verdict}>
                                  {c.verdict === "insufficient"
                                    ? "Not verified"
                                    : c.verdict || "Not checked"}
                                </span>
                                <h3>{c.claim}</h3>
                                <p>{c.reason}</p>
                                {c.evidence?.map((e, i) => {
                                  const source = r.sources.find(
                                    (s) => s.id === e.source_id,
                                  );
                                  return (
                                    <div key={i}>
                                      {e.quote && (
                                        <blockquote>{e.quote}</blockquote>
                                      )}
                                      {source && (
                                        <a
                                          href={source.url}
                                          rel="noreferrer"
                                          target="_blank"
                                        >
                                          {source.id} ·{" "}
                                          {new URL(source.url).hostname}
                                        </a>
                                      )}
                                    </div>
                                  );
                                })}
                              </article>
                            ))}
                          {r.gaps.length > 0 && (
                            <div className="gaps">
                              <h3>What remains open</h3>
                              <ul>
                                {r.gaps.map((g, i) => (
                                  <li key={i}>{g}</li>
                                ))}
                              </ul>
                            </div>
                          )}
                          <h3 className="sources-title">Go to the source.</h3>
                          {r.sources.map((s) => (
                            <a
                              className="source-row"
                              href={s.url}
                              key={s.id}
                              target="_blank"
                              rel="noreferrer"
                            >
                              <span>{s.id}</span>
                              <div>
                                <strong>{s.title}</strong>
                                <small>{new URL(s.url).hostname}</small>
                              </div>
                              <ArrowUpRight size={17} />
                            </a>
                          ))}
                          <p className="privacy-note">{r.limitation}</p>
                        </div>
                      )}
                  </>
                )}
              </div>
            </div>
          </section>
        )}
        {page === "history" && (
          <section className="history">
            <div className="eyebrow">Your notebook</div>
            <h1>
              Every investigation,
              <br />
              <em>in one place.</em>
            </h1>
            <p className="lead">
              Return to a run. Inspect what happened. Take the evidence with
              you.
            </p>
            {!auth.isSignedIn ? (
              <div className="empty-state">
                <BookOpen size={30} />
                <h2>Your research stays yours.</h2>
                <p>Sign in to start research and see your private history.</p>
                {account}
              </div>
            ) : history.length === 0 ? (
              <div className="empty-state">
                <BookOpen size={30} />
                <h2>A clean notebook.</h2>
                <p>Your first investigation starts with a good question.</p>
                <button className="button accent" onClick={openLab}>
                  Start an investigation
                </button>
              </div>
            ) : (
              <div className="history-list">
                {history.map((item) => (
                  <button
                    key={item.id}
                    onClick={() => {
                      setRun(item);
                      setQuestion(item.question);
                      setPage("workbench");
                    }}
                  >
                    <div>
                      <span className="pill">{item.status}</span>
                      <small>{new Date(item.createdAt).toLocaleString()}</small>
                      <h3>{item.question}</h3>
                    </div>
                    <ChevronRight />
                  </button>
                ))}
              </div>
            )}
            {error && <div className="notice error">{error}</div>}
          </section>
        )}
      </main>
      <footer>
        <button className="wordmark" onClick={() => setPage("home")}>
          mergewhy<span className="labs">/ labs</span>
        </button>
        <p>Built to be understood. Open to be improved.</p>
        <a href="https://dheerajanumala.com" target="_blank" rel="noreferrer">
          By Dheeraj Anumala
        </a>
        <a href={REPO + "/blob/main/LICENSE"} target="_blank" rel="noreferrer">
          MIT licensed
        </a>
      </footer>
    </>
  );
}
createRoot(document.getElementById("root")).render(
  key ? (
    <ClerkProvider publishableKey={key}>
      <Authenticated />
    </ClerkProvider>
  ) : (
    <Lab />
  ),
);
