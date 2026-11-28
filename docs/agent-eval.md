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
