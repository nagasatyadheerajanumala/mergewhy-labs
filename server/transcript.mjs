// Deliberate, bounded tool records. Never serialize raw provider messages,
// hidden reasoning, credentials, or fetched document bodies into the transcript.
export function toolEvent(before, after, status) {
  const stage = before.stage;
  const failed = status === "failed";
  const tools = {
    plan: "research.plan",
    search: "web.search",
    read: "web.read",
    draft: "claims.draft",
    verify: "claims.verify",
    reflect: "research.follow_up",
  };
  let input = {},
    output = {};
  if (stage === "plan") {
    input = {
      question: before.question,
      attachments: (before.background?.attachments || []).map((f) => f.name),
      followUp: Boolean(before.background?.previous_turn),
    };
    output = { subquestions: after.subquestions, query: after.query };
  } else if (stage === "search") {
    input = { query: before.query };
    const search = after.searches.at(-1);
    output = {
      executedQueries: search?.executed_queries || [],
      selectedURLs: search?.selected || [],
      selection: search?.selection || null,
    };
  } else if (stage === "read") {
    const source =
      after.sources.length > before.sources.length
        ? after.sources.at(-1)
        : null;
    input = { url: before.queue[0]?.url };
    output = source
      ? {
          sourceId: source.id,
          title: source.title,
          url: source.url,
          passages: source.passages.length,
        }
      : { error: after.errors.at(-1)?.message || "No readable text." };
  } else if (stage === "draft") {
    input = { sourceIds: before.sources.map((s) => s.id) };
    output = {
      claims: after.claims.map(({ id, claim, passage_ids }) => ({
        id,
        claim,
        passage_ids,
      })),
      gaps: after.gaps,
    };
  } else if (stage === "verify") {
    input = { claimIds: before.claims.map((c) => c.id) };
    output = {
      verdicts: after.claims.map(({ id, verdict, reason }) => ({
        id,
        verdict,
        reason,
      })),
    };
    if (after.challenge?.result) {
      input.challenge = before.challenge.claim;
      output.challenge = after.challenge.result;
    }
  } else if (stage === "reflect") {
    input = { previousQueries: before.searches.map((s) => s.query) };
    output = {
      gaps: after.gaps,
      query: after.query,
      challengedClaim: after.challenge?.claim,
    };
  }
  const usage =
    after.usage.length > before.usage.length ? after.usage.at(-1) : undefined;
  return {
    tool: tools[stage] || stage,
    round: before.round,
    input,
    output: failed
      ? { error: after.errors.at(-1)?.message || "Step did not complete." }
      : output,
    usage: usage
      ? {
          inputTokens: usage.input_tokens,
          cachedInputTokens: usage.cached_input_tokens,
          outputTokens: usage.output_tokens,
          searchCalls: usage.search_calls,
          providerCostMicrousd: usage.cost_microusd,
        }
      : undefined,
  };
}
