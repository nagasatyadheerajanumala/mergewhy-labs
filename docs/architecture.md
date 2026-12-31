# Architecture

The UI is React/Vite with Clerk identity. Public catalog pages do not need sign-in. Authenticated requests carry the Clerk session token to API Gateway. The Lambda API validates the token and derives the owner ID itself; caller-provided owner IDs are never trusted.

Runs are keyed by owner ID and run UUID. Creating a run conditionally consumes one daily trial, then starts a named Step Functions Standard execution. A Lambda worker advances exactly one durable research step at a time. Conditional versions and leases reject concurrent duplicate delivery. Work continues independently of the browser; the UI polls the saved state.

Each paid step reserves a conservative allowance through a DynamoDB transaction updating both the day's total and the unique step reservation. Successful reasoning steps settle down to measured token cost; search steps retain their allowance. Failed or ambiguous calls retain their reservation. The reservation day is preserved across midnight.

Research Scout uses web retrieval, not a vector database. Search source records and native URL citation annotations supply allowed candidates; generated URL preferences can only select within that evidence. The reader validates public HTTPS URLs and redirects, fetches bounded text, and selects passages. On AWS, a Node HTTPS adapter rejects private/special DNS answers and passes the checked addresses directly to the connection lookup, preventing a separate DNS lookup from rebinding to an internal endpoint. Every redirect is checked again. The model drafts claims, a separate call verifies them, and code validates exact quotes. Invalid claim evidence is downgraded. The second round targets gaps.

The production runtime imports no local fixture provider. Secrets Manager holds runtime credentials; frontend bundles contain only public configuration. All model work is disabled in an unconfigured stack.

The existing Python CLI and MergeWhy compliance product remain separate. This repository vendors the MIT research core deliberately so a clone is runnable without a private monorepo or local checkout.


## Agent-specific workspaces and shared history

`shared/contracts.mjs` is the agent registry and attachment contract. Only ready agents may create runs. The UI shell shares sign-in and history navigation; `projects/research-scout/research.jsx` owns Research Scout's evidence report and source library. `projects/retrieval-lab/retrieval.jsx` owns the corpus/query experiment editor, three ranking lanes and scorecards; `projects/action-review/action-review.jsx` owns proposal diffs and approval decisions. `projects/agent-eval-lab/eval.jsx` owns the evaluation dashboard. The unused planned-workspace fallback remains for future agents, which must implement their own validation, bounded runner and artifact renderer before being marked ready.

Each run has an agent, conversation ID and optional parent run. The API obtains the parent under the authenticated owner key, rejects active/foreign parents, and copies only the prior question, claims and open gaps as untrusted background. Every follow-up has its own trial and cost reservations. Files are not silently carried into later turns. History queries use projected metadata and consume every DynamoDB page. Thread reads fetch only matching owned runs; existing pre-conversation runs remain readable as single-turn threads.

Attachments are at most three UTF-8 text/code files, 8 KB per file and 16 KB combined. The backend checks names, extension, byte size and text content independently of the browser. They live within the private run with its seven-day expiry and contribute at most 4 KB of relevant excerpts per model step as untrusted context; uploaded code is never executed. They do not count as web sources or establish claim support. PDF/image parsing is not implemented.

A persisted tool event contains a stable ID, tool name, round, elapsed time, bounded input/output summaries and token usage when available. It excludes raw provider responses, hidden reasoning and full retrieved document bodies. Older records show an explicit notice when detailed tool payloads were not recorded. The UI polls saved state and renders each event as an expandable entry. The report distinguishes final claims from the activity transcript.

## Action Review

Action Review shares Clerk identity, owned DynamoDB records, seven-day retention, the five-runs-per-user daily limit and the global model allowance with Research Scout. Its UI and state machine are separate. One bounded structured model call proposes up to three allowlisted task status changes. The background workflow stops at awaiting approval; it never approves or executes a proposal.

Each review starts with its own three-task sandbox board. The server validates task IDs, statuses, unique targets and before-state, then hashes the exact proposal plus board revision. Approval records that digest, revision, owner and time. Execution checks all of them plus current execution permission and each task's before-state. A DynamoDB conditional write atomically persists the new board, terminal state and audit event only when the saved version, status and expiry still match. Concurrent decisions cannot both win. Permission revocation clears approval; manual edits invalidate the proposal. Rejection is terminal. Audit length is bounded to 100 events.

This is a human-in-the-loop architecture demonstration, not an external task integration. Sandbox permission toggles do not change IAM, Clerk roles or access to external services. The authenticated owner is both reviewer and operator; multi-person separation of duties is not implemented. The model may propose a poor decision, which is why the diff and rationale remain visible before approval. No shell, email, ticketing or arbitrary tool access is exposed.

## Retrieval Lab

A single leased worker embeds a bounded document/query batch and computes keyword, vector and hybrid rankings. Experiments use the same owner-scoped storage, history and shared spending ledger as the other agents. Labels are evaluation inputs only and do not reach the model or retrieval scoring. See [the retrieval design](retrieval.md) for exact algorithms, limits, cost accounting, retention and reproducibility caveats.

## Deterministic evaluation

Agent Eval Lab reuses the authenticated run API, owner-scoped DynamoDB history and leased worker, with bounded deterministic checks and no provider calls. See [Agent Eval Lab](agent-eval.md) for the input contract, approval-trace limitations and scoring rules.
