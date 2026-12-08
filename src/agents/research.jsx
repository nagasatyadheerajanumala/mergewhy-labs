import React, { useState } from "react";
import {
  Search,
  Check,
  ChevronDown,
  FileText,
  AlertCircle,
  LoaderCircle,
  Square,
  Download,
} from "lucide-react";
const active = (r) => r && ["queued", "running"].includes(r.status);
const date = (n) =>
  new Date(n).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
const labels = {
  plan: "Planning the investigation",
  search: "Searching the web",
  read: "Reading a source",
  draft: "Drafting claims",
  verify: "Checking evidence",
  reflect: "Following up on gaps",
  done: "Report ready",
};
function exportJSON(run) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(run, null, 2)], { type: "application/json" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = `mergewhy-${run.agent}-${run.id}.json`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
export function Status({ status }) {
  return (
    <span className={"run-status " + status}>
      {status === "complete"
        ? "Complete"
        : status === "cancelled"
          ? "Stopped"
          : status.replaceAll("_", " ")}
    </span>
  );
}
export function ResearchTurn({ run, index, busy, stop }) {
  const report = run.report;
  return (
    <article
      className="research-turn"
      id={"turn-" + run.id}
      tabIndex={-1}
      aria-label={"Research turn " + (index + 1)}
    >
      <div className="turn-user">
        <div className="message-heading">
          <strong>Research brief</strong>
          <time>{date(run.createdAt)}</time>
          <span>Turn {index + 1}</span>
        </div>
        <p>{run.question}</p>
        {run.attachments?.length > 0 && (
          <div className="saved-attachments">
            {run.attachments.map((f, i) => (
              <details key={i}>
                <summary>
                  <FileText size={16} />
                  {f.name}
                  <span>{(f.bytes / 1024).toFixed(1)} KB</span>
                </summary>
                <pre>{f.text}</pre>
              </details>
            ))}
          </div>
        )}
      </div>
      <div className="turn-assistant">
        <div className="message-heading">
          <span className="assistant-symbol">
            <Search size={15} />
          </span>
          <strong>Research Scout</strong>
          <Status status={run.status} />
          {active(run) ? (
            <button className="turn-action" disabled={busy} onClick={stop}>
              <Square size={14} /> Stop
            </button>
          ) : (
            <button className="turn-action" onClick={() => exportJSON(run)}>
              <Download size={15} /> Export JSON
            </button>
          )}
        </div>
        <details
          className="activity-stack"
          key={active(run) ? "running" : "finished"}
          open={active(run) || undefined}
        >
          <summary>
            <span>Research activity</span>
            <span>{run.events.length} recorded steps</span>
            <ChevronDown size={15} />
          </summary>
          <div
            className="tool-transcript"
            aria-label={"Tool activity for turn " + (index + 1)}
          >
            {run.events.map((e, i) => (
              <details className={"tool-call " + e.status} key={e.id || i}>
                <summary>
                  {e.status === "failed" ? (
                    <AlertCircle size={16} />
                  ) : (
                    <Check size={16} />
                  )}
                  <span>{labels[e.stage] || e.stage}</span>
                  <code>{e.tool || e.stage}</code>
                  <small>{(e.durationMs / 1000).toFixed(1)}s</small>
                  <ChevronDown size={15} />
                </summary>
                <div className="tool-detail">
                  <p>
                    {e.message} {e.round ? `Round ${e.round}.` : ""}
                  </p>
                  {e.input ? (
                    <>
                      <h4>Input</h4>
                      <pre>{JSON.stringify(e.input, null, 2)}</pre>
                      <h4>Output</h4>
                      <pre>{JSON.stringify(e.output, null, 2)}</pre>
                      {e.usage && (
                        <p className="tool-usage">
                          {e.usage.inputTokens ?? 0} input tokens ·{" "}
                          {e.usage.outputTokens ?? 0} output tokens
                          {e.usage.cachedInputTokens != null &&
                            ` · ${e.usage.cachedInputTokens} cached input tokens`}
                          {e.usage.searchCalls
                            ? ` · ${e.usage.searchCalls} search calls`
                            : ""}
                        </p>
                      )}
                    </>
                  ) : (
                    <p className="tool-usage">
                      Detailed inputs and outputs weren’t recorded for this
                      older run.
                    </p>
                  )}
                </div>
              </details>
            ))}
          </div>
        </details>
        {active(run) && (
          <p className="live-progress" role="status">
            <LoaderCircle className="spin" size={17} />
            {run.status === "queued"
              ? "Queued for research"
              : labels[report.stage]}
            <span>You can leave; research continues in the background.</span>
          </p>
        )}
        {!active(run) && report.outcome && (
          <div className="notice" role="status">
            <strong>
              {report.outcome.status === "incomplete"
                ? "Incomplete research"
                : report.outcome.status === "limited"
                  ? "Research with limitations"
                  : "Research finished"}
            </strong>
            <p>{report.outcome.message}</p>
          </div>
        )}
        {report.errors?.map((e, i) => (
          <div className="notice error" key={i}>
            {e.message}
          </div>
        ))}
        {!active(run) &&
        (report.sources.length > 0 || report.claims.length > 0) ? (
          <Report report={report} />
        ) : !active(run) ? (
          <p className="no-report">
            {run.status === "cancelled"
              ? "Stopped. Completed tool steps are saved above."
              : "No report was produced. Review the tool activity before trying a new turn."}
          </p>
        ) : null}
      </div>
    </article>
  );
}
function Report({ report: r }) {
  const [filter, setFilter] = useState("all"),
    [view, setView] = useState("findings");
  const claims = r.claims.filter(
    (c) => filter === "all" || c.verdict === filter,
  );
  return (
    <div className="chat-report">
      <div className="report-summary">
        <strong>
          {r.sources.length}
          <span>sources read</span>
        </strong>
        <strong>
          {r.claims.filter((c) => c.verdict === "supported").length}
          <span>supported claims</span>
        </strong>
        <strong>
          {r.searches.length}
          <span>search rounds</span>
        </strong>
      </div>
      <nav className="research-views" aria-label="Research report views">
        <button
          aria-pressed={view === "findings"}
          onClick={() => setView("findings")}
        >
          Findings & verification
        </button>
        <button
          aria-pressed={view === "sources"}
          onClick={() => setView("sources")}
        >
          Source library · {r.sources.length}
        </button>
      </nav>
      {view === "findings" && (
        <>
          {r.challenge && (
            <section className="chat-claim">
              <h2>Does another source support this claim?</h2>
              <p>{r.challenge.claim}</p>
              <p>
                First-round support: {r.challenge.originalSourceIds.join(", ")}
              </p>
              <p>Follow-up search: {r.challenge.query}</p>
              <strong>
                New-hostname evidence: {r.challenge.result.verdict}
              </strong>
              <p>
                {r.challenge.result.reason}{" "}
                {r.challenge.result.sourceIds.join(", ")}
              </p>
            </section>
          )}
          <div className="report-heading">
            <h2>The findings</h2>
            <select
              aria-label="Filter claims"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            >
              <option value="all">All claims</option>
              <option value="supported">Supported</option>
              <option value="insufficient">Not verified</option>
              <option value="contradicted">Contradicted</option>
            </select>
          </div>
          {claims.length ? (
            claims.map((c) => (
              <article className="chat-claim" key={c.id}>
                <span className={"verdict " + c.verdict}>
                  {c.verdict === "insufficient"
                    ? "Not verified"
                    : c.verdict || "Not checked"}
                </span>
                <h3>{c.claim}</h3>
                <p>{c.reason}</p>
                {c.evidence?.some((e) => e.quote) && (
                  <details className="evidence">
                    <summary>View matched evidence</summary>
                    {c.evidence
                      .filter((e) => e.quote)
                      .map((e, i) => (
                        <blockquote key={i}>{e.quote}</blockquote>
                      ))}
                  </details>
                )}
                <div className="citation-links">
                  {[...new Set(c.evidence?.map((e) => e.source_id))].map(
                    (id) => {
                      const s = r.sources.find((x) => x.id === id);
                      return s ? (
                        <a
                          href={s.url}
                          target="_blank"
                          rel="noreferrer"
                          key={id}
                        >
                          {id} · {new URL(s.url).hostname}
                        </a>
                      ) : null;
                    },
                  )}
                </div>
              </article>
            ))
          ) : (
            <p>No claims in this category.</p>
          )}
          {r.gaps.length > 0 && (
            <div className="open-gaps">
              <h3>Still open</h3>
              <ul>
                {r.gaps.map((g, i) => (
                  <li key={i}>{g}</li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
      {view === "sources" && (
        <section className="source-library" aria-label="Source library">
          <h2>Read the original sources</h2>
          <p>
            These documents were fetched during this investigation. Attachments
            are background context and aren’t counted as verified sources.
          </p>{" "}
          <div className="report-sources">
            {r.sources.map((s) => (
              <a href={s.url} target="_blank" rel="noreferrer" key={s.id}>
                <span>{s.id}</span>
                {s.title}
              </a>
            ))}
            {r.searches.map((s, i) => (
              <div className="search-record" key={i}>
                <strong>Search round {s.round}</strong>
                <p>{s.query}</p>
              </div>
            ))}
          </div>
        </section>
      )}
      <p className="composer-note">{r.limitation}</p>
    </div>
  );
}
