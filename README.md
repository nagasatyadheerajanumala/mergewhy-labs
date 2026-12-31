# MergeWhy Labs

An open agent engineering lab: run a real task, inspect the evidence, and build on the code.

**Status:** live at [labs.mergewhy.com](https://labs.mergewhy.com), with AWS background execution and production Clerk sign-in. A live Research Scout acceptance run completed two search rounds, read six sources, and produced four supported claims plus one explicitly unverified claim. The shared $5/day allowance is enabled; the previous Cloudflare paid endpoint is paused with its usage preserved. See the [validation record](docs/validation.md).

Research Scout has a dedicated evidence workspace: findings, a source library, expandable tool inputs/outputs, follow-up turns, attachments and per-user history. Action Review has a dedicated proposal/diff workspace, separate approval and execution, private sandbox task boards, permission/staleness checks and an exportable audit trail. Retrieval Lab compares BM25 keyword search, real embedding cosine search and weighted rank fusion on a saved corpus and labeled queries. Its dedicated experiment UI includes editable documents, per-query rankings, metrics, history, copying, comparison and JSON import/export.

## Explore the projects

Run commands from the repository root with Node 24+. The [local setup](#run-locally) uses synthetic data. Each folder includes a first experiment and links to its implementation.

- [Research Scout](projects/research-scout/)
- [Action Review](projects/action-review/)
- [Retrieval Lab](projects/retrieval-lab/)
- [Agent Eval Lab](projects/agent-eval-lab/)
- [Gully Cricket](projects/gully-cricket/)
- [Reliability Lab — interactive fault injection and replay](projects/reliability-lab/) · `node projects/reliability-lab/demo.mjs`

## Run locally

Requires Node.js 24+.

```sh
npm ci
npm run dev
```

Open http://127.0.0.1:4174. The local server uses clearly labeled deterministic fixtures with a local-only identity. It makes no paid API requests and does not test production Clerk authentication. The server is bound to loopback. No production endpoint imports its fixture adapters.

```sh
npm test
npm run build
npm run infra:synth
```

## What is implemented

- A responsive catalog and research-specific workspace with findings, source library, expandable tool transcripts, turn navigation, JSON export and per-agent private history.
- Retrieval experiments: 3–12 documents, 1–5 queries, optional relevance labels, configurable K and hybrid weight. One bounded embedding batch, private immutable results and repeatable settings. See [retrieval design and limits](docs/retrieval.md).
- Follow-up research turns linked to their conversation, with bounded prior-question/claim/gap context.
- Up to three UTF-8 text/code attachments (8 KB each, 16 KB total), validated on both client and server. Up to 4 KB of relevant attachment excerpts reach each model step. Attachments are context, not verified evidence.
- Clerk React sign-in and backend session validation. Every run lookup is scoped to the verified Clerk user ID.
- A reusable research state machine: plan → search → read → draft → verify → follow up → report.
- Search provenance from native source records/citation annotations. Model-generated links never establish provenance.
- Exact quote checks. Malformed or unmatched evidence becomes unverified, not supported.
- Lambda workers orchestrated by Step Functions Standard. A browser is not responsible for advancing production jobs.
- DynamoDB conditional leases and an atomic shared allowance ledger. Paid steps are not automatically retried after ambiguous failures.
- Five runs/user/day and a $5/day shared model allowance when enabled. These are application controls, not provider or account-wide billing limits.
- Private S3 static hosting through CloudFront. Infrastructure is reproducible with AWS CDK.

See [deployment](docs/deployment.md), [architecture](docs/architecture.md), and [validation](docs/validation.md).

## Configuration

Frontend build variables:

- `VITE_CLERK_PUBLISHABLE_KEY`: public Clerk key for the app/environment.
- `VITE_API_URL`: API Gateway endpoint followed by `/api`, no trailing slash.

Production secrets live in AWS Secrets Manager: `OPENAI_API_KEY`, `CLERK_SECRET_KEY`, and `CLERK_PUBLISHABLE_KEY`. Never put secret keys or account passwords in source, frontend variables, infrastructure context, logs, or GitHub issues.

The CDK stack defaults to **paid execution disabled**. Configure and validate the accounts before enabling it. Preserve a single $5/day accounting authority during migration; do not enable independent $5 Cloudflare and AWS ledgers simultaneously.

## Build another agent

The `packages/scout` directory is a separately reusable research implementation, derived from revision `c9b673c` of the MIT-licensed [Research Scout](https://github.com/nagasatyadheerajanumala/research-scout). `server/core.mjs` adds owned runs, events, and execution limits. Add a versioned input contract, bounded runner, tool allowlist, evaluator, tests, and documentation before exposing another agent. Each agent supplies its own task-specific workspace and artifacts through `projects/`; identity, per-agent history and the bounded run envelope are shared. Catalog entries and interface plans alone are not working agents.

Clone this repository using GitHub's template action or normal Git. Use your own accounts and model credentials. This project does not execute arbitrary user-uploaded code.

## Limitations

This is a beta, not a research accuracy benchmark. Source reading supports public HTML/text, not PDFs, paywalls, or rendered JavaScript. Passage selection is lexical. The same model drafts and verifies by default; exact quotes do not establish that an interpretation is true. Sources are untrusted data. Reports can contain unsupported claims, explicitly labeled.

Reports expire after seven days at the API boundary; DynamoDB TTL removes underlying rows asynchronously. Application retention, backups and provider retention are different. The UI exports a report locally; public sharing is not implemented.

## License

MIT. Existing MergeWhy compliance-product code is not part of this repository.

## Agent Eval Lab

Compare two sets of recorded agent outputs with deterministic checks, a case-level failure inspector, private history, reusable suites, and JSON import/export. Includes a synthetic starter. No model judge or automatic model execution. See [the contract and grading semantics](docs/agent-eval.md).

### Challenge a first-round finding

Research Scout preserves the wording of the first supported finding and uses its existing follow-up search to look for an exception. The second verifier checks that wording alongside the final draft. Only passages from newly read hostnames qualify as evidence for this comparison. The report shows both source sets and records a missing check separately from an inconclusive check. Two hostnames can share an author or repeat the same material.

The verifier receives the current claims and retrieved evidence. Attachments, earlier conversations and planning notes stay out of that request. Each stage uses a stable instruction prefix and prompt cache key. The transcript reports cached input tokens when OpenAI supplies them. Budget reservations and charge estimates remain conservative. Cache savings and research accuracy require measurement on live traffic.

The design draws on [Anthropic’s context engineering guide](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents), [its tool design guidance](https://www.anthropic.com/engineering/writing-tools-for-agents), and [OpenAI’s prompt caching guide](https://developers.openai.com/api/docs/guides/prompt-caching).

Run the three-case evidence replay locally with Node 24 and `npm run demo:challenge`. It uses the Scout state machine and scripted verifier responses. Change the cited passage or second hostname in `scripts/replay-challenge.mjs` to see which results the application accepts.

## Gully Cricket

[Chase Lab](https://labs.mergewhy.com/gully.html) is a standalone browser experiment. Replay the 2024 final, change hypothetical overs and inspect an out-of-time evaluation. No account, paid inference or Labs API calls are required. [Gully source and extension](https://github.com/nagasatyadheerajanumala/gully-cricket) · [model and data](https://github.com/nagasatyadheerajanumala/gully-cricket/blob/v0.4.0/CHASE.md).

The static files in public/gully and public/gully.html come from Gully v0.4.0. Regenerate with `node scripts/import-gully.mjs /path/to/gully-cricket` from that tag. Preserve the MIT notice and Cricsheet attribution when updating.
