# Validation record

November 27, 2026.

- Local tests exercise owner isolation, denied anonymous access, duplicate creation, worker delivery, cancellation, private error handling, the research pipeline, accounting transactions and source/verification boundaries.
- All 16 local tests, the frontend production build, and CDK synthesis pass. Production dependency audit reported zero vulnerabilities.
- Browser verification completed a fixture run, reopened it from history and exported valid JSON. The workbench was checked at desktop size and 390px width with no horizontal overflow.
- Local UI execution uses fixtures and is not a live model or Clerk acceptance test.
- The original Cloudflare Research Scout live retest passed source selection and fetched three official documents. It exposed a second issue: one invalid verifier evidence list stopped the whole run. Research Scout commit `c9b673c` constrains response array sizes and downgrades malformed per-claim evidence; the portfolio deployment commit is `6d883f7`. A new live acceptance run is still required.
- AWS provisioning, real Clerk sign-in, background execution on AWS and mergewhy.com DNS cutover are not yet verified.

Do not describe this record as a benchmark or claim that the entire product is deployed. Update it with actual results as each release gate is completed.
