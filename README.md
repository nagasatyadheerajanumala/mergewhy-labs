# MergeWhy Labs

An open agent engineering lab: run a real task, inspect the evidence, and build on the code.

**Status:** the lab frontend, AWS infrastructure, custom-domain HTTPS, and production Clerk sign-in are deployed at [mergewhy.com](https://mergewhy.com). Paid research is disabled pending the OpenAI runtime key, shared allowance migration, and live acceptance. Research Scout is the first implemented agent; Retrieval Lab and Action Review remain future experiments. See the [validation record](docs/validation.md).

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

- A responsive catalog, workbench, source/claim report, execution trail, export, and private history UI.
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

The `packages/scout` directory is a separately reusable research implementation, derived from revision `c9b673c` of the MIT-licensed [Research Scout](https://github.com/nagasatyadheerajanumala/research-scout). `server/core.mjs` adds owned runs, events, and execution limits. Add a versioned input contract, bounded runner, tool allowlist, evaluator, tests, and documentation before exposing another agent. Catalog entries alone are not working agents.

Clone this repository using GitHub's template action or normal Git. Use your own accounts and model credentials. This project does not execute arbitrary user-uploaded code.

## Limitations

This is a beta, not a research accuracy benchmark. Source reading supports public HTML/text, not PDFs, paywalls, or rendered JavaScript. Passage selection is lexical. The same model drafts and verifies by default; exact quotes do not establish that an interpretation is true. Sources are untrusted data. Reports can contain unsupported claims, explicitly labeled.

Reports expire after seven days at the API boundary; DynamoDB TTL removes underlying rows asynchronously. Application retention, backups and provider retention are different. The UI exports a report locally; public sharing is not implemented.

## License

MIT. Existing MergeWhy compliance-product code is not part of this repository.
