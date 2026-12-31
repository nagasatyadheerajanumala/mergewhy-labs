import { EvalLab } from "../projects/agent-eval-lab/eval.jsx";
import { RetrievalLab } from "../projects/retrieval-lab/retrieval.jsx";
import { ActionReview } from "../projects/action-review/action-review.jsx";
import React, { useState, useEffect, useRef, useCallback } from "react";
import {
  Search,
  Plus,
  Paperclip,
  X,
  ChevronDown,
  AlertCircle,
  LoaderCircle,
  ArrowUp,
  History,
  FileText,
  GitBranch,
} from "lucide-react";
import {
  AGENTS,
  ATTACHMENT_EXTENSIONS,
  ATTACHMENT_LIMITS,
  validateAttachments,
} from "../shared/contracts.mjs";
import "./workspace.css";
import { ResearchTurn, Status } from "../projects/research-scout/research.jsx";
import { PlannedWorkspace } from "./agents/planned.jsx";
const active = (r) => r && ["queued", "running"].includes(r.status);
const date = (n) =>
  new Date(n).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
const keyFor = (auth) => `${auth.userId || "local"}:${auth.isSignedIn}`;
const hashRun = () =>
  location.hash.match(/^#agent\/([a-z-]+)\/run\/([a-f0-9-]{36})$/)?.slice(1);
export function AgentWorkspace({ auth, account, apiBase, local, historyMode }) {
  const [agentId, setAgentId] = useState(() => {
    const id = location.hash.match(/^#agent\/([a-z-]+)/)?.[1];
    return AGENTS.some((a) => a.id === id) ? id : "research-scout";
  });
  const [retrievalDraft, setRetrievalDraft] = useState(null);
  const [history, setHistory] = useState([]),
    [runs, setRuns] = useState([]),
    [question, setQuestion] = useState("");
  const [files, setFiles] = useState([]),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(false);
  const [ready, setReady] = useState(null),
    [search, setSearch] = useState(""),
    [statusFilter, setStatusFilter] = useState("all");
  const [selectedTurn, setSelectedTurn] = useState(""),
    [sidebarOpen, setSidebarOpen] = useState(false);
  const authRef = useRef(auth);
  authRef.current = auth;
  const generation = useRef(0),
    pending = useRef(null),
    fileInput = useRef(),
    composer = useRef();
  const historyNoun = ["retrieval-lab", "agent-eval-lab"].includes(agentId)
    ? "experiments"
    : agentId === "action-review"
      ? "reviews"
      : "conversations";
  const scrollToWorkbench = () =>
    requestAnimationFrame(() =>
      document
        .querySelector(".workspace-title")
        ?.scrollIntoView({ block: "start", behavior: "smooth" }),
    );
  const ExperimentLab = agentId === "agent-eval-lab" ? EvalLab : RetrievalLab;
  const agent = AGENTS.find((a) => a.id === agentId) || AGENTS[0];
  const api = useCallback(
    async (path, method = "GET", body) => {
      const forUser = keyFor(authRef.current),
        token = await authRef.current.getToken();
      const res = await fetch(apiBase + path, {
        method,
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      });
      const data = await res.json();
      if (forUser !== keyFor(authRef.current))
        throw new Error("Account changed. Reopen the conversation.");
      if (!res.ok)
        throw new Error(
          data.error ||
            "Request did not complete. Check history before trying again.",
        );
      return data;
    },
    [apiBase],
  );
  const refreshHistory = useCallback(async () => {
    const epoch = generation.current;
    const data = await api("/runs?agent=" + agentId);
    if (epoch === generation.current) setHistory(data.runs);
  }, [api, agentId]);
  async function openRun(id) {
    const epoch = ++generation.current;
    setLoading(true);
    setError("");
    try {
      const data = await api(`/runs/${id}/thread`);
      if (epoch !== generation.current) return;
      setRuns(data.runs);
      scrollToWorkbench();
      setRetrievalDraft(null);
      setQuestion("");
      setFiles([]);
      setSelectedTurn(id);
      setSidebarOpen(false);
      pending.current = null;
      historyReplace(id);
    } catch (e) {
      if (epoch === generation.current) setError(e.message);
    } finally {
      if (epoch === generation.current) setLoading(false);
    }
  }
  function historyReplace(id) {
    window.history.replaceState(
      null,
      "",
      `#agent/${agentId}${id ? "/run/" + id : ""}`,
    );
  }
  function fresh() {
    generation.current++;
    setRuns([]);
    setRetrievalDraft(null);
    setQuestion("");
    setFiles([]);
    setError("");
    setLoading(false);
    setSelectedTurn("");
    setSidebarOpen(false);
    pending.current = null;
    historyReplace();
    composer.current?.focus();
  }
  useEffect(() => {
    const controller = new AbortController();
    setReady(null);
    fetch(apiBase + "/config", { signal: controller.signal })
      .then((r) => {
        if (!r.ok) throw new Error("Could not check research availability");
        return r.json();
      })
      .then((c) => setReady(c.available === true))
      .catch(() => {
        if (!controller.signal.aborted) setReady(false);
      });
    return () => controller.abort();
  }, [apiBase]);
  useEffect(() => {
    generation.current++;
    setRuns([]);
    setRetrievalDraft(null);
    setHistory([]);
    setFiles([]);
    setQuestion("");
    setError("");
    setLoading(false);
    setBusy(false);
    pending.current = null;
    if (!auth.isSignedIn) return;
    let keep = true;
    api("/runs?agent=" + agentId)
      .then((d) => {
        if (keep) setHistory(d.runs);
      })
      .catch((e) => {
        if (keep) setError(e.message);
      });
    const deep = hashRun();
    if (deep?.[0] === agentId) openRun(deep[1]);
    return () => {
      keep = false;
      generation.current++;
    };
  }, [auth.userId, auth.isSignedIn, agentId, api]);
  const renderedGeneration = generation.current;
  const running = runs.filter(active);
  useEffect(() => {
    if (!running.length) return;
    const epoch = generation.current;
    let keep = true,
      inFlight = false;
    const timer = setInterval(async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        const updated = await Promise.all(
          running.map((r) => api("/runs/" + r.id)),
        );
        if (!keep || epoch !== generation.current) return;
        setRuns((old) =>
          old.map((r) => updated.find((u) => u.id === r.id) || r),
        );
        setHistory((old) =>
          old.map((r) => updated.find((u) => u.id === r.id) || r),
        );
      } catch (e) {
        if (keep && epoch === generation.current) setError(e.message);
      } finally {
        inFlight = false;
      }
    }, 2600);
    return () => {
      keep = false;
      clearInterval(timer);
    };
  }, [running.map((r) => r.id).join(","), api]);
  async function addFiles(list) {
    const epoch = generation.current;
    try {
      if (files.length + list.length > ATTACHMENT_LIMITS.count)
        throw new Error("Attach up to 3 text files.");
      const added = await Promise.all(
        [...list].map(async (f) => {
          if (f.size > ATTACHMENT_LIMITS.fileBytes)
            throw new Error("Use files up to 8 KB each and 16 KB total.");
          return {
            name: f.name,
            text: new TextDecoder("utf-8", { fatal: true }).decode(
              await f.arrayBuffer(),
            ),
          };
        }),
      );
      if (epoch !== generation.current) return;
      setFiles(validateAttachments([...files, ...added]));
      setError("");
    } catch (e) {
      setError(
        e.message.includes("encoded")
          ? "Use readable UTF-8 text files."
          : e.message,
      );
    } finally {
      if (fileInput.current) fileInput.current.value = "";
    }
  }
  async function submit(e) {
    e.preventDefault();
    if (busy || running.length || !auth.isSignedIn) return;
    setBusy(true);
    setError("");
    const epoch = generation.current;
    const payload = {
      agent: agentId,
      question,
      attachments: files,
      parentId: runs.at(-1)?.id || null,
    };
    const signature = JSON.stringify(payload);
    if (pending.current?.signature !== signature)
      pending.current = {
        signature,
        body: { ...payload, id: crypto.randomUUID() },
      };
    try {
      const next = await api("/runs", "POST", pending.current.body);
      if (epoch !== generation.current) return;
      setRuns((old) => [...old.filter((r) => r.id !== next.id), next]);
      setQuestion("");
      setFiles([]);
      setSelectedTurn(next.id);
      pending.current = null;
      historyReplace(next.id);
      await refreshHistory();
      requestAnimationFrame(() =>
        document
          .getElementById("turn-" + next.id)
          ?.scrollIntoView({ behavior: "smooth", block: "start" }),
      );
    } catch (e) {
      if (epoch === generation.current) setError(e.message);
    } finally {
      if (epoch === generation.current) setBusy(false);
    }
  }
  async function stop(r) {
    setBusy(true);
    setError("");
    const epoch = generation.current;
    try {
      const updated = await api(`/runs/${r.id}/cancel`, "POST");
      if (epoch === generation.current)
        setRuns((old) => old.map((x) => (x.id === r.id ? updated : x)));
    } catch (e) {
      if (epoch === generation.current) setError(e.message);
    } finally {
      if (epoch === generation.current) setBusy(false);
    }
  }
  function jump(r) {
    setSelectedTurn(r.id);
    const el = document.getElementById("turn-" + r.id);
    el?.scrollIntoView({ behavior: "smooth", block: "start" });
    el?.focus({ preventScroll: true });
  }
  const grouped = Object.values(
    history.reduce((acc, r) => {
      const k = r.conversationId || r.id;
      if (!acc[k])
        acc[k] = {
          id: r.id,
          root: k,
          title: r.question,
          last: r.createdAt,
          status: r.status,
          count: 0,
        };
      acc[k].count++;
      if (r.createdAt > acc[k].last)
        Object.assign(acc[k], {
          id: r.id,
          last: r.createdAt,
          status: r.status,
        });
      if (!r.parentId) acc[k].title = r.question;
      return acc;
    }, {}),
  ).sort((a, b) => b.last - a.last);
  const shown = grouped.filter(
    (c) =>
      c.title.toLowerCase().includes(search.toLowerCase()) &&
      (statusFilter === "all" || c.status === statusFilter),
  );
  return (
    <section
      className={
        "agent-workspace " +
        (agent.status !== "ready"
          ? "planned-workspace"
          : agentId === "action-review"
            ? "action-mode"
            : ["retrieval-lab", "agent-eval-lab"].includes(agentId)
              ? "retrieval-mode"
              : "")
      }
      aria-label="Agent workspace"
    >
      <button
        className="mobile-history"
        onClick={() => setSidebarOpen(!sidebarOpen)}
        aria-expanded={sidebarOpen}
      >
        <History size={18} /> Agents & history <ChevronDown size={16} />
      </button>
      <aside
        className={"workspace-sidebar " + (sidebarOpen ? "is-open" : "")}
        aria-label="Agents and private history"
      >
        <div className="sidebar-heading">
          <GitBranch size={18} />
          <strong>Your workspace</strong>
          <span>PRIVATE</span>
        </div>
        <label className="field-label" htmlFor="agent-select">
          Agent
        </label>
        <select
          id="agent-select"
          value={agentId}
          onChange={(e) => {
            fresh();
            setAgentId(e.target.value);
            window.history.replaceState(null, "", `#agent/${e.target.value}`);
            setSearch("");
            setStatusFilter("all");
          }}
        >
          {AGENTS.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
              {a.status !== "ready" ? " · coming soon" : ""}
            </option>
          ))}
        </select>
        <button
          className="new-conversation"
          onClick={fresh}
          disabled={agent.status !== "ready" || busy}
        >
          <Plus size={17} />{" "}
          {agentId === "action-review"
            ? "New review"
            : ["retrieval-lab", "agent-eval-lab"].includes(agentId)
              ? "New experiment"
              : "New conversation"}
        </button>
        <div className="history-heading">
          <span>
            {agentId === "action-review"
              ? "REVIEWS"
              : ["retrieval-lab", "agent-eval-lab"].includes(agentId)
                ? "EXPERIMENTS"
                : "CONVERSATIONS"}
          </span>
          <span>{grouped.length}</span>
        </div>
        <label className="history-search">
          <Search size={15} />
          <input
            aria-label={"Search " + historyNoun}
            placeholder="Search your history"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <select
          aria-label={"Filter " + historyNoun + " by status"}
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="status-filter"
        >
          <option value="all">All statuses</option>
          <option value="complete">Complete</option>
          <option value="running">Running</option>
          {agentId === "action-review" && (
            <>
              <option value="awaiting_approval">Awaiting approval</option>
              <option value="approved">Approved</option>
              <option value="rejected">Rejected</option>
              <option value="stale">Stale</option>
              <option value="no_changes">No changes</option>
            </>
          )}
          <option value="queued">Queued</option>
          <option value="failed">Failed</option>
          <option value="cancelled">Stopped</option>
        </select>
        <div className="conversation-list">
          {!auth.isLoaded ? (
            <p role="status">Loading your account…</p>
          ) : !auth.isSignedIn ? (
            <p>Sign in to see your history.</p>
          ) : shown.length ? (
            shown.map((c) => (
              <button
                key={c.root}
                className={
                  "conversation " +
                  ((runs[0]?.conversationId || runs[0]?.id) === c.root
                    ? "chosen"
                    : "")
                }
                onClick={() => openRun(c.id)}
                disabled={busy}
              >
                <strong>{c.title}</strong>
                <span>
                  <Status status={c.status} />
                  <small>
                    {c.count}{" "}
                    {agentId === "action-review"
                      ? "review"
                      : ["retrieval-lab", "agent-eval-lab"].includes(agentId)
                        ? "experiment"
                        : c.count === 1
                          ? "turn"
                          : "turns"}
                  </small>
                </span>
                <small>{date(c.last)}</small>
              </button>
            ))
          ) : (
            <p>
              {search
                ? `No matching ${historyNoun}.`
                : `No ${historyNoun} for this agent yet.`}
            </p>
          )}
        </div>
        <p className="sidebar-retention">
          Saved to your account for 7 days. Export to keep a copy.
        </p>
      </aside>
      <div className="workspace-main">
        <header className="workspace-title">
          <div>
            <div className="eyebrow">
              {historyMode ? "Your agent history" : "The workbench"}
            </div>
            <h1>{agent.name}</h1>
            <p>{agent.architecture}</p>
          </div>
          <span className="pill">
            {agent.status === "ready" ? "Live beta" : "Coming soon"}
          </span>
        </header>
        {agent.status !== "ready" ? (
          <PlannedWorkspace
            agent={agent}
            onResearch={() => {
              setAgentId("research-scout");
              window.history.replaceState(null, "", "#agent/research-scout");
            }}
          />
        ) : ["retrieval-lab", "agent-eval-lab"].includes(agentId) ? (
          <>
            {error && (
              <p role="alert" className="notice error">
                {error}
              </p>
            )}
            {loading ? (
              <p role="status">Loading experiment…</p>
            ) : (
              <ExperimentLab
                key={runs[0]?.id || retrievalDraft?.key || "new"}
                run={runs[0]}
                api={api}
                auth={auth}
                account={account}
                history={history}
                draft={retrievalDraft}
                onFork={(draft) => {
                  fresh();
                  setRetrievalDraft({ ...draft, key: crypto.randomUUID() });
                  scrollToWorkbench();
                }}
                onCreated={(r) => {
                  if (renderedGeneration !== generation.current) return;
                  setRuns([r]);
                  historyReplace(r.id);
                  scrollToWorkbench();
                  refreshHistory().catch((e) => setError(e.message));
                }}
              />
            )}
          </>
        ) : agentId === "action-review" ? (
          <>
            {error && (
              <p role="alert" className="notice error">
                {error}
              </p>
            )}
            {loading ? (
              <p role="status">Loading review…</p>
            ) : (
              <ActionReview
                key={runs[0]?.id || "new"}
                run={runs[0]}
                api={api}
                auth={auth}
                account={account}
                onChange={(r) => {
                  if (renderedGeneration !== generation.current) return;
                  setRuns([r]);
                  refreshHistory().catch((e) => setError(e.message));
                }}
                onCreated={(r) => {
                  if (renderedGeneration !== generation.current) return;
                  setRuns([r]);
                  historyReplace(r.id);
                  scrollToWorkbench();
                  refreshHistory().catch((e) => setError(e.message));
                }}
              />
            )}
          </>
        ) : (
          <>
            {loading ? (
              <div role="status" className="workspace-empty">
                <LoaderCircle className="spin" /> Loading conversation…
              </div>
            ) : runs.length ? (
              <div
                className="chat-transcript"
                aria-label="Research conversation"
              >
                {runs.map((r, i) => (
                  <ResearchTurn
                    key={r.id}
                    run={r}
                    index={i}
                    busy={busy}
                    stop={() => stop(r)}
                  />
                ))}
              </div>
            ) : (
              <div className="workspace-empty">
                <div className="empty-symbol">
                  <Search size={27} />
                </div>
                <h2>A question. A trail of evidence.</h2>
                <p>
                  Research original sources, inspect every tool step, and follow
                  up where the evidence falls short.
                </p>
                <div className="prompt-starters">
                  {[
                    "When is hybrid search better than vector-only search for a support knowledge base?",
                    "What failure modes should I test before shipping an MCP agent?",
                    "How can prompt caching reduce latency in a customer-support agent?",
                  ].map((q) => (
                    <button
                      key={q}
                      onClick={() => {
                        setQuestion(q);
                        composer.current?.focus();
                      }}
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div className="composer-wrap" id="composer">
              {error && (
                <div className="notice error" role="alert">
                  <AlertCircle size={18} />
                  <span>{error}</span>
                </div>
              )}
              {ready === null && (
                <p className="notice" role="status">
                  Connecting to the research service…
                </p>
              )}
              {ready === false && (
                <p className="notice">
                  Live research is currently unavailable. Saved conversations
                  are still accessible.
                </p>
              )}
              <form
                className="chat-composer"
                onSubmit={submit}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  if (!busy && !running.length) addFiles(e.dataTransfer.files);
                }}
              >
                <label htmlFor="research-question">
                  {runs.length
                    ? "Ask a follow-up"
                    : "What do you want to understand?"}
                </label>
                <textarea
                  ref={composer}
                  id="research-question"
                  placeholder={
                    runs.length
                      ? "Narrow the question, challenge a claim, or explore a gap…"
                      : "Ask a focused research question…"
                  }
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  minLength={12}
                  maxLength={800}
                  rows={3}
                  required
                  disabled={busy || running.length > 0}
                />
                {files.length > 0 && (
                  <div className="attachment-list">
                    {files.map((f, i) => (
                      <div className="attachment" key={i}>
                        <FileText size={16} />
                        <span>
                          {f.name}
                          <small>{(f.bytes / 1024).toFixed(1)} KB</small>
                        </span>
                        <button
                          type="button"
                          aria-label={"Remove " + f.name}
                          disabled={busy}
                          onClick={() =>
                            setFiles((old) => old.filter((_, n) => i !== n))
                          }
                        >
                          <X size={15} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                <div className="composer-actions">
                  <input
                    ref={fileInput}
                    type="file"
                    multiple
                    accept={ATTACHMENT_EXTENSIONS.map((x) => "." + x).join(",")}
                    aria-label="Attach text files"
                    className="sr-only"
                    onChange={(e) => addFiles(e.target.files)}
                    disabled={busy || running.length > 0}
                  />
                  <button
                    type="button"
                    className="attach-button"
                    onClick={() => fileInput.current.click()}
                    disabled={busy || running.length > 0}
                  >
                    <Paperclip size={18} /> Attach files
                  </button>
                  <span className="character-count">{question.length}/800</span>
                  {auth.isSignedIn ? (
                    <button
                      className="button send-button"
                      disabled={
                        busy ||
                        running.length > 0 ||
                        !ready ||
                        question.trim().length < 12
                      }
                    >
                      {busy ? (
                        <LoaderCircle className="spin" size={18} />
                      ) : (
                        <ArrowUp size={18} />
                      )}{" "}
                      {runs.length ? "Send follow-up" : "Start research"}
                    </button>
                  ) : (
                    account || <span>Sign in to research</span>
                  )}
                </div>
              </form>
              <p className="composer-note">
                Up to 3 UTF-8 text or code files · 8 KB each, 16 KB total. PDF
                and images aren’t supported yet. Scout uses up to 4 KB of
                relevant attachment excerpts per research step.
              </p>
              <p className="composer-note">
                Questions, attachments and excerpts are sent to OpenAI and
                stored privately for 7 days. Files are background context, not
                verified sources. Don’t upload secrets. Each turn uses one of 5
                daily runs and the shared $5/day allowance.
              </p>
              {runs.length > 0 && (
                <p className="composer-note">
                  Follow-ups receive the previous turn’s question, claims and
                  open gaps. Reattach any files needed again.
                </p>
              )}
            </div>
          </>
        )}
      </div>
      {agentId === "research-scout" && (
        <aside
          className="turn-navigation"
          aria-label={
            agentId === "action-review"
              ? "Review navigator"
              : "Chat turn navigator"
          }
        >
          <span className="field-label">IN THIS CHAT</span>
          {runs.length ? (
            runs.map((r, i) => (
              <button
                key={r.id}
                onClick={() => jump(r)}
                aria-current={selectedTurn === r.id ? "step" : undefined}
              >
                <span className="turn-number">{i + 1}</span>
                <span>{r.question}</span>
              </button>
            ))
          ) : (
            <p>Your research turns will appear here.</p>
          )}
          <a
            href="#composer"
            onClick={(e) => {
              e.preventDefault();
              composer.current?.focus();
              composer.current?.scrollIntoView({
                behavior: "smooth",
                block: "center",
              });
            }}
          >
            Jump to composer
          </a>
        </aside>
      )}
    </section>
  );
}
