# Architecture

The UI is React/Vite with Clerk identity. Public catalog pages do not need sign-in. Authenticated requests carry the Clerk session token to API Gateway. The Lambda API validates the token and derives the owner ID itself; caller-provided owner IDs are never trusted.

Runs are keyed by owner ID and run UUID. Creating a run conditionally consumes one daily trial, then starts a named Step Functions Standard execution. A Lambda worker advances exactly one durable research step at a time. Conditional versions and leases reject concurrent duplicate delivery. Work continues independently of the browser; the UI polls the saved state.

Each paid step reserves a conservative allowance through a DynamoDB transaction updating both the day's total and the unique step reservation. Successful reasoning steps settle down to measured token cost; search steps retain their allowance. Failed or ambiguous calls retain their reservation. The reservation day is preserved across midnight.

Research Scout uses web retrieval, not a vector database. Search source records and native URL citation annotations supply allowed candidates; generated URL preferences can only select within that evidence. The reader validates public HTTPS URLs and redirects, fetches bounded text, and selects passages. On AWS, a Node HTTPS adapter rejects private/special DNS answers and passes the checked addresses directly to the connection lookup, preventing a separate DNS lookup from rebinding to an internal endpoint. Every redirect is checked again. The model drafts claims, a separate call verifies them, and code validates exact quotes. Invalid claim evidence is downgraded. The second round targets gaps.

The production runtime imports no local fixture provider. Secrets Manager holds runtime credentials; frontend bundles contain only public configuration. All model work is disabled in an unconfigured stack.

The existing Python CLI and MergeWhy compliance product remain separate. This repository vendors the MIT research core deliberately so a clone is runnable without a private monorepo or local checkout.


## Agent-specific workspaces and shared history

`shared/contracts.mjs` is the agent registry and attachment contract. Only ready agents may create runs. The UI shell shares sign-in and history navigation; `src/agents/research.jsx` owns Research Scout's evidence report and source library. `src/agents/planned.jsx` contains explicitly non-operational design previews for a retrieval comparison workspace and an action-review queue/diff. Future agents must implement their own input validation, bounded runner and artifact renderer before the registry marks them ready.

Each run has an agent, conversation ID and optional parent run. The API obtains the parent under the authenticated owner key, rejects active/foreign parents, and copies only the prior question, claims and open gaps as untrusted background. Every follow-up has its own trial and cost reservations. Files are not silently carried into later turns. History queries use projected metadata and consume every DynamoDB page. Thread reads fetch only matching owned runs; existing pre-conversation runs remain readable as single-turn threads.

Attachments are at most three UTF-8 text/code files, 8 KB per file and 16 KB combined. The backend checks names, extension, byte size and text content independently of the browser. They live within the private run with its seven-day expiry and contribute at most 4 KB of relevant excerpts per model step as untrusted context; uploaded code is never executed. They do not count as web sources or establish claim support. PDF/image parsing is not implemented.

A persisted tool event contains a stable ID, tool name, round, elapsed time, bounded input/output summaries and token usage when available. It excludes raw provider responses, hidden reasoning and full retrieved document bodies. Older records show an explicit notice when detailed tool payloads were not recorded. The UI polls saved state and renders each event as an expandable entry. The report distinguishes final claims from the activity transcript.
