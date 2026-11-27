# Validation record

November 27, 2026.

- Local tests exercise owner isolation, denied anonymous access, duplicate creation, worker delivery, cancellation, private error handling, the research pipeline, accounting transactions and source/verification boundaries.
- All 28 local tests, the frontend production build, and CDK synthesis pass. Production dependency audit reported zero vulnerabilities.
- Browser verification completed a fixture run, reopened it from history and exported valid JSON. The workbench was checked at desktop size and 390px width with no horizontal overflow.
- Local UI execution uses fixtures and is not a live model or Clerk acceptance test.
- The original Cloudflare Research Scout live retest passed source selection and fetched three official documents. It exposed a second issue: one invalid verifier evidence list stopped the whole run. Research Scout commit `c9b673c` constrains response array sizes and downgrades malformed per-claim evidence; the portfolio deployment commit is `6d883f7`. The subsequent AWS acceptance run is recorded below.
- AWS stack provisioning completed in us-east-2. The private S3 / CloudFront frontend returns HTTP 200. The API configuration endpoint was initially disabled and was enabled only after the shared-ledger migration.
- The registrar accepted the Route 53 nameservers, public resolvers return both CloudFront aliases, and custom-domain HTTPS passes. Clerk verified all five DNS records and its HTTPS endpoint works. Some resolvers may temporarily cache the earlier missing root record.
- Live non-billable checks reject anonymous and malformed-token API requests with HTTP 401. An allowed-origin preflight initially returned 401; the deployed early OPTIONS response now returns HTTP 204 with the expected CORS headers. Its regression test passes.
- Production Clerk Google sign-in completed and the private history page loaded without browser errors. The existing Google OAuth client still displays the owner's Clara branding; the owner confirmed ownership and authorized this test. It has not been relabeled or replaced.
- The Lambda source reader validates and pins resolved public addresses at the socket, rejecting private, metadata, mixed-public/private and special address answers. Regression checks pass; a real official AWS document was fetched and yielded two passages.
- The runtime key is installed in Secrets Manager. An unbilled model metadata request succeeded before activation.
- Cloudflare paid execution was paused and redeployed, then confirmed unavailable. Its D1 history was preserved. An atomic import recorded 18 prior reservations totaling 1,431,175 microdollars in the AWS ledger before enabling the shared $5/day allowance.
- The first AWS live run exposed incomplete planner site filters (`site:docs OR site:learn`). It failed without fabricating sources; its run and allowance remained recorded. The query normalization fix has regression tests and is deployed.
- The corrected live AWS run completed with six sources, two search rounds, four supported claims and one unverified claim. It continued with the browser tab closed and was reopened through production Clerk history. The downloaded JSON parsed and matched the displayed report. This is a single acceptance case, not an accuracy benchmark.
- Workspace regression coverage verifies attachment byte/type limits, private content isolation, idempotency including attachment contents, per-agent history, owned parent turns, bounded prior context, all-page history reads and tool event payloads.
- The new workspace passed local browser checks for attachment submission, tool input/output expansion, two-turn research, turn navigation/focus, source-library switching, reload recovery, JSON export, and 390px layout with no horizontal overflow. The new feature browser checks use labeled fixtures; they do not substitute for live model research.

The deployed workspace was verified at `labs.mergewhy.com`: the existing Clerk session and history carried over, and a live follow-up with a public text attachment completed two search rounds and 14 recorded steps. It read five sources, marked two claims supported and three unverified, and continued after one source-read failure. Tool input/output details expanded correctly and both conversation turns returned after reloading. See [the workspace acceptance record](acceptance/2026-11-27-workspace.json). At that checkpoint Retrieval Lab and Action Review were interface plans. Action Review acceptance is recorded below. PDFs/images are not supported attachments. Do not interpret this record as an accuracy benchmark.

## Action Review acceptance — November 27, 2026

- All 42 automated tests pass. New coverage includes authenticated-owner isolation, forged owner fields, exact-digest approval, approval without execution, revocation, stale board changes, concurrent execution, terminal rejection, invalid targets/statuses, no-change proposals, expiry, atomic Dynamo writes and bounded audit history.
- Local fixture browser checks passed proposal → approve → revoke → restore → fresh approve → execute, rejection, stale-proposal blocking, reload and history. At 390 CSS pixels, the expanded approval scope and diff had no horizontal overflow.
- AWS deployment changed only the existing API and worker code. The frontend was published to the existing S3/CloudFront deployment. No new infrastructure resources were added.
- Production Clerk acceptance used one real model call. It proposed only TASK-102 from in_progress to done; unfinished tasks remained open. Approval alone left the board unchanged. Revocation cleared approval and disabled execution; restoring permission still required fresh approval. Execution completed exactly the proposed change.
- Reload and agent switching preserved the review and its six audit events. Research Scout history remained separately accessible. The execution input/output disclosure expanded correctly. The downloaded JSON parsed successfully and contained the complete review, six events and the expected final board.
- This verifies one live model case, not broad decision quality. The owner is both approver and operator. Every board is a private sandbox; there are no external ticket, email or shell integrations.
- See [the acceptance summary](acceptance/2026-11-27-action-review.json).
