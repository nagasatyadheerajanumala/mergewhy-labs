# Reliability Lab · Did the change go through?

A timeout tells you what the caller saw. Can you work out whether the action committed, and whether it is still authorized?

Run `npm ci` and `npm run build`, then `npx vite preview --port 4198` and open [the dashboard](http://127.0.0.1:4198/reliability.html). Try Lost response, rewind to Timeout, then fork. Compare the two clients’ conclusions against the board. Switch to Lost request and look for the extra attempt. History keeps the last 12 scenario selections in this browser. Export JSON to keep the snapshots.

For the browser test, install Playwright locally with `npm install --no-save --package-lock=false playwright` and `npx playwright install chromium`. With preview running, run `node scripts/reliability-smoke.cjs` from the repository root.

From the repository root with Node 24, no install, account or keys required:

```sh
node projects/reliability-lab/demo.mjs
node --test tests/reliability.test.mjs
node projects/reliability-lab/demo.mjs --json
```

[Recorded output](results.json) · [Experiment](experiment.mjs) · [Product research and design](research.md)

The experiment takes a synthetic approved snapshot of TASK-102, clones it for each trial and calls the real [Action Review decision function](../../server/actions.mjs) against a private in-memory adapter. “Stop” and “reconcile” are experimental client policies. Neither is a measurement of the deployed UI.

| What happened | Stop on timeout | Read back and reconcile | Final writes, stop / reconcile |
|---|---|---|---|
| Clean control | Confirmed | Confirmed | 1 / 1 |
| Request lost | Timeout | Confirmed after one retry | 0 / 1 |
| Reply lost after commit | Timeout | Confirmed by receipt | 1 / 1 |
| Permission removed before execution | Blocked | Blocked | 0 / 0 |
| Permission removed after request loss | Timeout | Blocked on read | 0 / 0 |

**Try changing the policy.** In a local copy, remove the matching receipt check and return “confirmed” for any timeout. Run the tests. Which scenario now reports success for a change that never happened?

These ten fixtures test deterministic software behavior. An approved snapshot is synthetic test data only. The adapter assumes an authoritative read and atomic local writes. Delayed arrivals, eventual consistency, external services and live models are outside this test. Never use a missing receipt alone as permission to retry an external write.
