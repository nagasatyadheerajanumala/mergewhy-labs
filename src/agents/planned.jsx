import React from "react";
import {
  Database,
  GitPullRequest,
  ListChecks,
  ShieldCheck,
} from "lucide-react";
// These are explicitly labeled interface plans, not simulated working agents.
// Implemented agents supply their own workspace rather than inheriting a chat UI.
export function PlannedWorkspace({ agent, onResearch }) {
  return (
    <div className="agent-blueprint">
      <div className="blueprint-notice">
        Interface plan · This agent is not running yet
      </div>
      {agent.id === "retrieval-lab" ? (
        <>
          <div className="blueprint-intro">
            <Database size={28} />
            <h2>Compare retrieval, query by query.</h2>
            <p>
              A dataset and evaluation workspace built around relevance,
              latency, and the documents each approach actually finds.
            </p>
          </div>
          <div className="retrieval-inputs">
            <div>
              <span>DATASET</span>
              <h3>Documents & test questions</h3>
              <p>
                One corpus and labeled queries shared by all three retrieval
                methods.
              </p>
            </div>
            <div>
              <span>EXPERIMENT</span>
              <h3>Retrieval configuration</h3>
              <p>
                Chunking, embeddings, rank fusion, and a repeatable evaluation
                set.
              </p>
            </div>
          </div>
          <div className="retrieval-lanes">
            {["Keyword", "Vector", "Hybrid"].map((name) => (
              <div key={name}>
                <h3>{name}</h3>
                <p>Ranked documents</p>
                <div className="planned-lines" />
                <small>Relevance · latency · cost</small>
              </div>
            ))}
          </div>
          <div className="blueprint-result">
            <ListChecks size={20} />
            <div>
              <strong>Compare runs and inspect disagreements</strong>
              <p>
                Results and metrics belong beside each other, with a query-level
                comparison and an expandable retrieval trace.
              </p>
            </div>
          </div>
        </>
      ) : (
        <>
          <div className="blueprint-intro">
            <GitPullRequest size={28} />
            <h2>Review the action before it happens.</h2>
            <p>
              An approval workspace built around a proposed change, the evidence
              behind it, and the exact scope of execution.
            </p>
          </div>
          <div className="review-layout">
            <div>
              <span>PROPOSAL QUEUE</span>
              <h3>Changes awaiting review</h3>
              <p>
                Each proposal will show its target, risk, and approval state.
              </p>
              <div className="planned-lines" />
            </div>
            <div>
              <span>CHANGE REVIEW</span>
              <h3>Before / after diff</h3>
              <p>
                The actual proposed edit will appear here. No changes are
                proposed or executed in this interface plan.
              </p>
              <div className="diff-placeholder">
                <span>Current state</span>
                <span>Proposed state</span>
              </div>
            </div>
          </div>
          <div className="blueprint-result">
            <ShieldCheck size={20} />
            <div>
              <strong>Approve, reject, or request a revision</strong>
              <p>
                Permissions, tool inputs, execution outcome, and the reviewer’s
                decision will stay in the audit history.
              </p>
            </div>
          </div>
        </>
      )}
      <p className="blueprint-shared">
        Shared foundation: your account, this agent’s history, attachments, and
        export. The task interface and artifacts are specific to each agent.
      </p>
      <button className="button" onClick={onResearch}>
        Open the working Research Scout
      </button>
    </div>
  );
}
