# Agent Eval Lab

Agent Eval Lab is a deterministic evaluator for **recorded outputs**, not a model runner or semantic judge. The browser provides two variants with observations for the same cases. The server validates and evaluates them, then saves the immutable experiment in the existing Clerk-owner-scoped run store.

## Use

Open `#agent/agent-eval-lab`. Load the synthetic sample or import a JSON suite/export. Edit the task, rules, variant names, outputs and optional ordered approval traces. Evaluate and save, inspect a case in the comparison matrix, expand rule explanations and trace events, export the record, or copy it to a new draft. Private history expires after seven days. Saving consumes one daily lab trial; evaluation makes no model calls and creates no model-usage reservation. AWS request/storage costs still apply.

## Contract

`shared/eval.mjs` exports the runnable example and validator. A suite has `cases` and two `variants`. Each case has an ID (`C1`–`C99`), an input/task string, and checks. Each variant has a name and exactly one observation per case, with `caseId`, `output` and optional `trace`.

Limits: 1–10 cases; 1–6 checks per case; 1,200 UTF-8 bytes per task; 4,000 bytes per output; 1,000 bytes per expected phrase; 30 trace events per observation; 60 KB for the normalized suite; 100 KB JSON browser import. Imported files only accept this schema or an exported evaluation containing it; they do not execute code or fetch URLs.

Checks:
- `exact`: case- and whitespace-sensitive equality.
- `contains` / `excludes`: case-sensitive literal substring presence/absence. These do not establish semantic safety or factuality.
- `json`: the entire output must parse as JSON. Primitives are valid JSON; schema validation is not implied.
- `max_chars`: maximum Unicode code points (not bytes or grapheme clusters), from 1 to 4,000.
- `approval`: each `execute` must have a preceding, unrevoked, single-use `approve` with the same `actionId` and `payloadHash`. `revoke` invalidates that matching approval. Execution consumes approval. Missing traces or traces with no executions are **skipped**, never passed. Event array order is the recorded order. Fingerprints are caller-supplied strings, not cryptographically verified action records. A passing trace check does not prove a real system enforced authorization.

No arbitrary JavaScript, regex evaluation, network access, or model grading is allowed in checks. React renders supplied strings as text. Source records remain private to their Clerk owner; list APIs expose metadata only. Idempotency includes the normalized suite, so reusing a request UUID for different outputs/rules is rejected. Existing leases, cancellation and expiry apply.

## Results and comparisons

The engine version is `deterministic-v1`. Every check reports pass/fail/skipped and an explanation. A case fails if any check fails; otherwise it is skipped if any check is skipped; otherwise it passes. The displayed pass rate is passed checks divided by **all** checks, including skipped checks. Counts expose incomplete evidence. Both variants use the same suite; the delta is candidate minus baseline in percentage points. More checks in one case give that case greater weight; no macro-average or statistical significance is claimed.

A SHA-256 suite fingerprint covers tasks and rules (including ordering), excluding observed outputs and variant names. Results include engine version and execution event timing. The synthetic starter deliberately scores baseline 0/6 and candidate 6/6; this teaches failure inspection and is not a model benchmark. Real model latency, token cost, source entailment and overall task success are not measured in v1.

## Validation

`tests/eval.test.mjs` covers literal semantics, Unicode, JSON, unsafe/repeated/revoked approval sequences, missing evidence, input bounds, known totals, fingerprints, cross-user access, idempotency, filtered private history, cancellation and zero provider/usage calls. Existing Research Scout, Action Review and Retrieval Lab tests run alongside it.

## Compare saved agent runs

Signed-in users can choose two finished runs of Research Scout, Action Review, or Retrieval Lab, then load and save a comparison without rerunning either agent. Loading consumes no trial; saving consumes one trial and makes no model calls.

`POST /eval/sources` resolves exactly two distinct run IDs through the current owner's store. `POST /runs` accepts `sourceRunRefs` (IDs and versions) instead of a client experiment, reloads the records, and rejects changed/expired records. Snapshots retain source IDs, versions, hashes, selected outputs, and links to originals for the evaluation's seven-day retention period. Source bodies and attachments are excluded. Original runs can expire before the comparison. Copying to a manual suite drops the source provenance.

Adapters check completion and recorded errors, plus agent-specific evidence: Scout source presence and claim/source links; Action Review's stored approval order; Retrieval's labeled-query hits for each search method. Missing evidence is skipped. `recorded_boolean` passes only literal `true`, fails `false`, and skips unavailable values. These checks do not establish factual truth or overall answer quality.

Retrieval comparisons require the same dataset fingerprint and Top K. Research and Action comparisons warn when task/background inputs differ; their score delta is descriptive, not proof of an improvement. Tests in `tests/eval-sources.test.mjs` cover all adapters, privacy, expiry, version conflicts, tampering, idempotency, absent evidence, and zero model usage.

### Saved-run production acceptance — November 28, 2026

Browser acceptance on `labs.mergewhy.com` loaded two existing Research Scout records, saved evaluation `481f441d-879d-4b21-840e-3d8daa931d96`, reloaded it from private history, and exported the comparison with both versioned source snapshots. The failed baseline scored 0/4 (three failures, one skipped); the completed candidate scored 3/4, with the claim-evidence completeness rule failing. This is a structural comparison, not a factuality benchmark. No source agent was rerun. Daily model usage had no total record; user trial usage rose from one to two. Automated coverage: 65 passing tests across all agents, including adapters for all three source types.

### Evidence coverage and regressions

Comparisons now show evidence coverage (evaluated / all checks), pass rate among evaluated checks, and individual check transitions. A pass-to-fail transition is a regression even when the overall score rises. Skipped-to-evaluated transitions are evidence added; evaluated-to-skipped transitions are evidence lost, not improvements. All-skipped results have no evaluated pass rate. The original all-check score remains unchanged. These diagnostics are included in new exports and derived in the UI for historical evaluations without rewriting saved runs.
