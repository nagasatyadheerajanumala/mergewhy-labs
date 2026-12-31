import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import { ClerkProvider, SignInButton, UserButton, useAuth } from "@clerk/react";
import {
  ChartNoAxesCombined,
  GitFork,
  GitBranch,
  FlaskConical,
  Search,
  Check,
  Layers,
  Play,
  Terminal,
  BookOpen,
  ChevronRight,
} from "lucide-react";
import "./style.css";
import { AgentWorkspace } from "./workspace.jsx";
const REPO = "https://github.com/nagasatyadheerajanumala/mergewhy-labs";
const key = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY;
const local = import.meta.env.DEV && !key;
const API = import.meta.env.VITE_API_URL || "/api";
function Authenticated() {
  const auth = useAuth();
  return (
    <Lab
      auth={auth}
      account={
        !auth.isLoaded ? (
          <span role="status">Loading account…</span>
        ) : auth.isSignedIn ? (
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
  const [page, setPage] = useState(
    location.hash.startsWith("#agent/") ? "workbench" : "home",
  );
  function openLab(agentId = "research-scout") {
    if (typeof agentId === "string")
      window.history.replaceState(null, "", "#agent/" + agentId);
    setPage("workbench");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  return (
    <>
      {local && (
        <div className="dev-banner">
          Local fixture preview · simulated model outputs · no API charges ·
          sign-in is not being tested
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
                  <a className="button" href="/scout-demo.html">
                    Try the Scout demo
                  </a>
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
                  <h2>Explore the experiments.</h2>
                </div>
                <span className="section-note">
                  Start with a question. Leave with the code.
                </span>
              </div>
              <div className="agent-grid">
                <article className="agent-card">
                  <div className="card-top">
                    <div className="agent-icon">
                      <GitBranch />
                    </div>
                    <span className="pill">No sign-in</span>
                  </div>
                  <div className="card-type">Reliability / simulation</div>
                  <h3>Reliability Lab</h3>
                  <p>
                    Lose a reply, rewind the incident and compare recovery
                    strategies on a private simulated board.
                  </p>
                  <div className="tags">
                    <span>Fault injection</span>
                    <span>Time travel</span>
                  </div>
                  <a className="card-link" href="/reliability.html">
                    Open Reliability Lab <ChevronRight size={18} />
                  </a>
                </article>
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
                  <button
                    className="card-link"
                    onClick={() => openLab("research-scout")}
                  >
                    Explore this agent <ChevronRight size={18} />
                  </button>
                </article>
                <article className="agent-card">
                  <div className="card-top">
                    <div className="agent-icon">
                      <Layers />
                    </div>
                    <span className="pill">Live beta</span>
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
                  <button
                    className="card-link"
                    onClick={() => openLab("retrieval-lab")}
                  >
                    Open Retrieval Lab <ChevronRight size={18} />
                  </button>
                </article>
                <article className="agent-card">
                  <div className="card-top">
                    <div className="agent-icon">
                      <GitBranch />
                    </div>
                    <span className="pill">Live beta</span>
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
                  <button
                    className="card-link"
                    onClick={() => openLab("action-review")}
                  >
                    Open Action Review <ChevronRight size={18} />
                  </button>
                </article>
                <article className="agent-card">
                  <div className="card-top">
                    <div className="agent-icon">
                      <FlaskConical />
                    </div>
                    <span className="pill">Live beta</span>
                  </div>
                  <div className="card-type">
                    Testing / deterministic evaluation
                  </div>
                  <h3>Agent Eval Lab</h3>
                  <p>
                    Compare recorded outputs against the same test suite.
                    Inspect failed checks and approval traces, then save the
                    evidence.
                  </p>
                  <div className="tags">
                    <span>Test suites</span>
                    <span>Comparisons</span>
                    <span>Private history</span>
                  </div>
                  <button
                    className="card-link"
                    onClick={() => openLab("agent-eval-lab")}
                  >
                    Open Agent Eval Lab <ChevronRight size={18} />
                  </button>
                </article>
                <article className="agent-card" id="gully-cricket">
                  <div className="card-top">
                    <div className="agent-icon">
                      <ChartNoAxesCombined />
                    </div>
                    <span className="pill">No sign-in</span>
                  </div>
                  <div className="card-type">Sports / predictive modeling</div>
                  <h3>Gully Cricket</h3>
                  <p>
                    South Africa need 30 off 30. Change the next over, replay
                    the 2024 final and inspect how the chase forecast responds.
                  </p>
                  <div className="tags">
                    <span>In-browser ML</span>
                    <span>Replay</span>
                    <span>Model evaluation</span>
                  </div>
                  <a className="card-link" href="/gully.html">
                    Try Chase Lab <ChevronRight size={18} />
                  </a>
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
        {page !== "home" && (
          <AgentWorkspace
            auth={auth}
            account={account}
            apiBase={API}
            local={local}
            historyMode={page === "history"}
          />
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
