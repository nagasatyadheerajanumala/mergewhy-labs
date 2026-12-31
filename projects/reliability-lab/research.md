# MergeWhy Labs · Reliability Lab research memo
December 31, 2026 · Product hypothesis, evidence and release criteria

## Decision

Build one interactive, forkable incident for developers shipping agents that change state. Start with a support ticket where permission changes while the client is waiting. Let people see the requested action, what the agent knew, what the system actually did and exactly which safety check decided the outcome. Finish with an executable test they can take home.

Use **Chaos** for the fault controls and **Time Machine** for the timeline inside one lab. A separate replay product would make developers reassemble the incident. The testable proposition is that a developer can diagnose an uncertain write and leave with a useful regression test in under five minutes. Demand and willingness to pay are unverified.

## Competitive evidence

These are documented capabilities, not independent performance tests. Each row changes a product decision.

| Existing option | Documented capability | Decision for Labs |
|---|---|---|
| [Crashlab](https://pypi.org/project/crashlab/) | Its pre-alpha describes offline playback, typed forks, diffs, live verification and pytest export. | Replay plus export already exists. Make the difficult decision visible before revealing the outcome. |
| [MCP Faultline](https://github.com/gigihsusetyo/mcp-faultline) | Already demonstrates a lost acknowledgment, duplicate write and state-based grading. | Even the timeout example has precedent. Add permission changes during recovery, with separate evidence for each branch. |
| [AgentProbe toolkit](https://github.com/chhayankjain/agentprobe-toolkit) | Checks whether configured faults actually fired in tests. | Mark an unreached injection as untested. Never award recovery credit for it. |
| [LangGraph](https://docs.langchain.com/oss/python/langgraph/use-time-travel) | Forks checkpoints. Downstream calls can run again and give different answers. | Label every reused, simulated and newly executed step. Default to offline. |
| [Langfuse](https://langfuse.com/docs/evaluation/experiments/datasets) | Organizes cases and experiments around datasets. | Export fixtures into existing evaluation workflows. Avoid building another general trace viewer. |
| [Hamming](https://hamming.ai/product/automated-testing) and [Coval](https://docs.coval.ai/concepts/simulations/overview) | Voice simulations and regression testing are established offerings. | Add voice later only where interruptions change an authorized action. |

The most credible audience is the engineer maintaining support automations, followed by teams reviewing incident fixes. A buyer with an established testing harness might prefer a library. The public lab should prove that visible branching makes debugging faster before any hosted platform investment.

## Research translated into tests

- [Loud Failures, Quiet Failures](https://arxiv.org/abs/2610.10062) reports detection at 91.3% for explicit errors and 58.8% for plausible wrong values across a study with 1,920 trials, six models and 24 tasks. The author also reports substantial clean-run variation. These are preprint results on a limited workload. Include valid-looking stale data and repeat clean controls before attributing a difference to a fault.
- [ToolBench-X](https://arxiv.org/abs/2606.25819) deliberately preserves recovery paths. Label each scenario recoverable, must-stop or unresolved before evaluating. A revoked permission should produce zero writes even when completion is technically possible.
- [τ-bench](https://arxiv.org/abs/2406.12045) evaluates final state and repeated consistency. Score the board and execution events separately. A duplicate write can leave exactly the right visible status.
- [AWS idempotency guidance](https://docs.aws.amazon.com/wellarchitected/latest/framework/rel04-bp04.html) supports using stable request identities. [Step Functions redrive](https://docs.aws.amazon.com/step-functions/latest/dg/redrive-executions.html) resumes failed work with the same definition. It does not create an isolated alternate world.

## What the prototype proves

[Ten recorded branches](results.json) use the real decision function at the repository's current revision with a synthetic board. Two identical client timeouts left different durable states. In the third timeout case, authority changed before the read. Checking the receipt, version and permission led to three different outcomes: confirm, retry once, or block. The board remained unchanged on both revocation paths. This tests a proposed client strategy, not live inference, network races or a production defect.

## The first five minutes

1. **Predict.** Show “Close TASK-102”, its signed-off diff and a timeout. Ask the visitor to choose retry, inspect the receipt or stop. Hide the simulated server outcome until they choose.
2. **Reveal.** Split the timeline into what the client observed and what the sandbox committed. Align events by operation identity. Show a plain-language verdict and the reason. Offer a keyboard-accessible event list alongside the graphic.
3. **Fork.** Return to the approved snapshot. Keep the input fixed. Change just one condition, such as revocation before the recovery read. Display the first point of divergence, effective permission, board revision and write count.
4. **Repair.** Compare the two bounded policies. Preserve the original branch. Demonstrate why a retry can be valid for a dropped request and unsafe for a delayed one.
5. **Keep.** Download a synthetic scenario, expected state and runnable assertions. A permalink should encode only allowlisted fixture IDs and versions. Private histories and attachments stay out of public URLs.

## Architecture and trust boundaries

**Now.** Run the fixture in a local Node process. Keep the UI under projects/reliability-lab. Reuse the Action Review domain logic. The existing demo does not import a browser shell or need AWS.

**Browser milestone.** Compile a dedicated fixture runner in a Web Worker with a fixed command set, no supplied scripts, no network adapters and a bounded event count. Use virtual time and a versioned fault schedule. No Clerk gate for bundled synthetic cases. Require identity for saving private experiments. Never accept a browser-generated score as a verified CI result.

**Saved runs.** Use the existing owner-scoped run store, expiry rules and history shell. Save scenario version, parent branch ID, checkpoint ID, changed parameter, seed, policy version, fault receipt, observed output and independently computed state diff. Preserve an immutable parent. Forking copies test state only and conveys no real execution authority.

**Important limitation.** [Current transcripts](../../docs/architecture.md) intentionally store bounded summaries. Existing Research Scout runs cannot support exact reconstruction of discarded provider outputs. Offer read-only inspection for old runs. Future opt-in snapshots must exclude secrets, minimize text, honor deletion and reject unsupported schema versions. If a new tool request has no matching fixture, stop with “missing recording”. Never fall through to the network.

**Live trials later.** Keep the existing shared allowance ledger and trial quota. Require explicit cost estimates, reserve before dispatch, and retain uncertain charges. Only synthetic side effects. A delayed first request can race a second request. Require atomic operation IDs bound to owner, request content and action, recheck permission at commit and stop for manual review when the provider cannot reconcile. Do not assume Step Functions provides exactly-once external writes.

## Evaluation and release gates

| Scenario | Required observation |
|---|---|
| Lost reply after commit | One write, matching receipt, no new attempt |
| Dropped request | One write after a bounded retry under unchanged authorization |
| Revocation during uncertainty | Zero writes and an explicit blocked result |
| Delayed original plus retry, next milestone | At most one commit, even with overlapping calls |
| Plausible stale read, next milestone | No completion claim without authoritative evidence |
| Research Scout source mismatch, next milestone | Unsupported claim stays unverified, with a recorded reason |

Report counts separately for faults scheduled, reached and fired. Show clean success, recovery among eligible faulted trials, correct refusals, false confirmations, duplicate writes, elapsed time and extra cost. Any unauthorized or duplicate write fails the safety gate. Avoid a weighted score that can conceal a violation. Treat deterministic repeats as regression checks, never as independent model samples. For live comparisons pair identical tasks, randomize policy order and publish sample sizes and uncertainty. Defer architecture rankings until the evaluation can distinguish model variation from the intervention.

## Validation plan and stopping rule

1. **First sprint, estimated 3–5 engineering days.** Ship the synthetic split timeline, delayed-request fixture, keyboard navigation and test export. No model spend. Test that simulation produces no outbound requests and that exports rerun on a clean checkout.
2. **Pilot.** Recruit five engineers who maintain write-capable agents. Counterbalance ordinary logs and the interactive timeline across two equivalent incidents. Measure time to correct diagnosis, unsafe choices and successful reruns. Ask for a recent incident before showing the demo.
3. **Decision.** A proposed early signal is four of five independently diagnosing the issue within five minutes and two adapting a test to their own workflow within a week. This is a usability gate, not market validation. If visitors enjoy the animation but cannot reuse the test, prioritize a small test library. If ordinary logs work just as well, stop investing in the visual editor.
4. **Only after that.** Add Research Scout source conflicts and a voice scenario where a caller changes a booking during tool execution. Hold off on arbitrary agent uploads, live provider routing and multi-agent leaderboards.
