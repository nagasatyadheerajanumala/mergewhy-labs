# Validation record

November 27, 2026.

- Local tests exercise owner isolation, denied anonymous access, duplicate creation, worker delivery, cancellation, private error handling, the research pipeline, accounting transactions and source/verification boundaries.
- All 19 local tests, the frontend production build, and CDK synthesis pass. Production dependency audit reported zero vulnerabilities.
- Browser verification completed a fixture run, reopened it from history and exported valid JSON. The workbench was checked at desktop size and 390px width with no horizontal overflow.
- Local UI execution uses fixtures and is not a live model or Clerk acceptance test.
- The original Cloudflare Research Scout live retest passed source selection and fetched three official documents. It exposed a second issue: one invalid verifier evidence list stopped the whole run. Research Scout commit `c9b673c` constrains response array sizes and downgrades malformed per-claim evidence; the portfolio deployment commit is `6d883f7`. A new live acceptance run is still required.
- AWS stack provisioning completed in us-east-2. The private S3 / CloudFront frontend returns HTTP 200. The API configuration endpoint responds with paid execution disabled.
- The registrar accepted the Route 53 nameservers, public resolvers return both CloudFront aliases, and custom-domain HTTPS passes. Clerk verified all five DNS records and its HTTPS endpoint works. Some resolvers may temporarily cache the earlier missing root record.
- Live non-billable checks reject anonymous and malformed-token API requests with HTTP 401. An allowed-origin preflight initially returned 401; the deployed early OPTIONS response now returns HTTP 204 with the expected CORS headers. Its regression test passes.
- Production Clerk Google sign-in completed and the private history page loaded without browser errors. The existing Google OAuth client still displays the owner's Clara branding; the owner confirmed ownership and authorized this test. It has not been relabeled or replaced.
- The Lambda source reader validates and pins resolved public addresses at the socket, rejecting private, metadata, mixed-public/private and special address answers. Regression checks pass; a real official AWS document was fetched and yielded two passages.
- The runtime OpenAI key, allowance migration, AWS background execution and live research acceptance are still pending. No paid AWS research call has been made. Paid execution remains disabled. Existing Cloudflare usage was read, not modified: 18 reservations totaling 1,431,175 microdollars at the checkpoint. Re-read after pausing Cloudflare before seeding the AWS ledger.

Do not describe this record as a benchmark or claim that the entire product is deployed. Update it with actual results as each release gate is completed.
