# Reliability review — November 29, 2026

## Scope and controls

- Explicitly reject unknown provider stages before network access, including prototype-property names and misleading MCP/tool aliases. Only the search stage exposes a web-search tool. Reject completed open-page and other unexpected tool events rather than treating them as search provenance.
- Public source GETs retry once only for HTTP 502/503/504 without Retry-After. The entire redirect chain shares one retry and an 18-second deadline. Authentication denials, rate limits, network/timeout errors, malformed content, and SSRF denials do not trigger retries. Retry counts are retained in source metadata. No paid model call is automatically retried; uncertain calls keep their budget reservation.
- Source-read failures preserve other sources and continue the bounded research loop. Failed paid follow-ups preserve completed work. If a second verification fails, restore the earlier checked claims and explicitly report that limitation.
- Reports distinguish incomplete research from finished research with limitations. Finishing the loop without checked findings is not described as a completed answer. The workflow status still describes execution termination; report.outcome describes evidence completeness. Existing stored runs are evaluated on read without being rewritten.

## Dependency review

`npm audit --omit=dev` reported zero known vulnerabilities. `npm outdated` found only esbuild 0.27.7 → 0.28.2 and lucide-react 0.468.0 → 1.84.0 outside current ranges. No dependency versions or lockfile were changed. Registry audit results are a point-in-time advisory check, not proof of security. Hermes and vLLM Metal are not dependencies of this service; their upstream changes do not require an upgrade here.

## Validation

74 automated tests pass. New failure-injection coverage exercises unknown stage aliases, unexpected tool outputs, no tools during verification, bounded HTTP retry, shared deadline, Retry-After and denied/timeout requests, retained findings/accounting after a paid timeout, restored earlier verification, failed source continuation, and empty/limited report outcomes. Existing tests cover owner isolation, expired reviews, permission revocation, stale approval, cancellation, public-address validation and duplicate delivery.

These tests use deterministic fixtures; they do not claim to validate model factuality or external provider availability. Live verification reads saved runs and incurs no model cost.

## Follow-up: source selection

The fresh production acceptance run completed all 14 steps and two search rounds, but an unsupported PDF occupied a source slot and a tracking URL repeated a previously read AWS document. Source selection now ignores common tracking keys (`utm_*`, `trk`, `fbclid`, `gclid`, `msclkid`) for identity while preserving the provider-recorded URL for fetching. Meaningful query parameters remain distinct. Obvious unsupported file extensions are excluded before selection, with replacements drawn only from recorded provider results. Exclusion counts appear in search tool output. Content-type validation still handles URLs whose format is not visible in their path. This is URL deduplication, not a claim of universal content deduplication.

77 tests pass, including tracking aliases across rounds, preservation of meaningful parameters, supported-source backfill and all-PDF results with no fabricated replacement.
