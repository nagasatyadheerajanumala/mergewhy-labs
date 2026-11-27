# Architecture

The UI is React/Vite with Clerk identity. Public catalog pages do not need sign-in. Authenticated requests carry the Clerk session token to API Gateway. The Lambda API validates the token and derives the owner ID itself; caller-provided owner IDs are never trusted.

Runs are keyed by owner ID and run UUID. Creating a run conditionally consumes one daily trial, then starts a named Step Functions Standard execution. A Lambda worker advances exactly one durable research step at a time. Conditional versions and leases reject concurrent duplicate delivery. Work continues independently of the browser; the UI polls the saved state.

Each paid step reserves a conservative allowance through a DynamoDB transaction updating both the day's total and the unique step reservation. Successful reasoning steps settle down to measured token cost; search steps retain their allowance. Failed or ambiguous calls retain their reservation. The reservation day is preserved across midnight.

Research Scout uses web retrieval, not a vector database. Search source records and native URL citation annotations supply allowed candidates; generated URL preferences can only select within that evidence. The reader validates public HTTPS URLs and redirects, fetches bounded text, and selects passages. On AWS, a Node HTTPS adapter rejects private/special DNS answers and passes the checked addresses directly to the connection lookup, preventing a separate DNS lookup from rebinding to an internal endpoint. Every redirect is checked again. The model drafts claims, a separate call verifies them, and code validates exact quotes. Invalid claim evidence is downgraded. The second round targets gaps.

The production runtime imports no local fixture provider. Secrets Manager holds runtime credentials; frontend bundles contain only public configuration. All model work is disabled in an unconfigured stack.

The existing Python CLI and MergeWhy compliance product remain separate. This repository vendors the MIT research core deliberately so a clone is runnable without a private monorepo or local checkout.
