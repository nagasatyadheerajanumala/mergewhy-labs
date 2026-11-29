import {
  validateSuite,
  EVAL_VERSION,
  comparisonDiagnostics,
} from "../shared/eval.mjs";
import { ScoutError, hash } from "../packages/scout/common.mjs";
export function evalState(input) {
  try {
    return {
      stage: "evaluate",
      background: { attachments: [] },
      errors: [],
      experiment: validateSuite(input),
      result: null,
    };
  } catch (e) {
    throw new ScoutError(e.message);
  }
}
export function check(rule, observation) {
  const { output, trace } = observation;
  let pass = false,
    detail = "";
  switch (rule.type) {
    case "recorded_boolean":
      if (!["true", "false"].includes(output))
        return {
          status: "skipped",
          detail: "Condition evidence is unavailable; not evaluated.",
        };
      pass = output === "true";
      detail =
        "Deterministic condition on the recorded run. Does not establish factual accuracy or overall quality.";
      break;
    case "exact":
      pass = output === rule.value;
      detail = "Case-sensitive, whitespace-sensitive exact comparison.";
      break;
    case "contains":
      pass = output.includes(rule.value);
      detail = "Case-sensitive literal substring.";
      break;
    case "excludes":
      pass = !output.includes(rule.value);
      detail =
        "Case-sensitive literal substring exclusion; not a semantic safety check.";
      break;
    case "json":
      try {
        JSON.parse(output);
        pass = true;
      } catch {}
      detail =
        "Entire output must parse as JSON. No schema or factual validation.";
      break;
    case "max_chars":
      pass = Array.from(output).length <= rule.value;
      detail = `${Array.from(output).length} Unicode code points; limit ${rule.value}.`;
      break;
    case "approval": {
      if (!trace || !trace.some((t) => t.type === "execute"))
        return {
          status: "skipped",
          detail:
            "No execution evidence supplied; approval ordering was not evaluated.",
        };
      const approved = new Set();
      pass = true;
      for (const t of trace) {
        const key = JSON.stringify([t.actionId, t.payloadHash]);
        if (t.type === "approve") approved.add(key);
        if (t.type === "revoke") approved.delete(key);
        if (t.type === "execute") {
          if (!approved.has(key)) pass = false;
          approved.delete(key);
        }
      }
      detail =
        "Each execution needs an earlier, unrevoked, single-use approval for the same action and payload fingerprint. This checks recorded order, not external execution.";
      break;
    }
    default:
      throw new Error("Unknown check");
  }
  return { status: pass ? "pass" : "fail", detail };
}
export async function evaluate(suite) {
  const variants = suite.variants.map((v) => {
    const cases = suite.cases.map((c) => {
      const observation = v.observations.find((o) => o.caseId === c.id);
      const checks = c.checks.map((rule) => ({
        ...rule,
        ...check(rule, observation),
      }));
      return {
        id: c.id,
        checks,
        status: checks.some((k) => k.status === "fail")
          ? "fail"
          : checks.some((k) => k.status === "skipped")
            ? "skipped"
            : "pass",
      };
    });
    const checks = cases.flatMap((c) => c.checks),
      count = (s) => checks.filter((k) => k.status === s).length;
    return {
      name: v.name,
      cases,
      passed: count("pass"),
      failed: count("fail"),
      skipped: count("skipped"),
      total: checks.length,
      passRate: count("pass") / checks.length,
    };
  });
  return {
    version: EVAL_VERSION,
    suiteHash: await hash(JSON.stringify(suite.cases)),
    variants,
    delta: variants[1].passRate - variants[0].passRate,
    modelCalls: 0,
    diagnostics: comparisonDiagnostics(variants),
  };
}
export async function stepEval({ store, run, lease }) {
  const at = Date.now(),
    state = structuredClone(run.state);
  let status = "complete";
  try {
    state.result = await evaluate(state.experiment);
  } catch {
    status = "failed";
    state.errors.push({
      stage: "evaluate",
      message: "Evaluation could not complete.",
    });
  }
  state.stage = "done";
  await store.finish(run, lease, state, status, {
    id: run.id + ":" + run.version,
    stage: "deterministic_checks",
    status,
    at,
    durationMs: Date.now() - at,
    message:
      status === "complete"
        ? "Both variants checked. No model calls."
        : "Evaluation failed.",
    input: { cases: state.experiment.cases.length },
    output: state.result
      ? {
          version: EVAL_VERSION,
          variants: state.result.variants.map(
            ({ name, passed, failed, skipped }) => ({
              name,
              passed,
              failed,
              skipped,
            }),
          ),
        }
      : null,
  });
  return { ownerId: run.ownerId, id: run.id, done: true };
}
