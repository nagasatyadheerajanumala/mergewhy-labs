import { pathToFileURL } from "node:url";
import {
  advance,
  initialState,
  publicReport,
} from "../packages/scout/agent.mjs";

export const claim = "Every workspace supports automatic weekly exports.";
const exception = "Trial workspaces can only export records manually.";
function source(id, host, text) {
  return { id, url: "https://" + host, passages: [{ id: id + ":P1", text }] };
}
export async function replayChallenge(host, evidenceId, observeRequest) {
  const state = initialState("Can trial workspaces schedule an export?");
  state.stage = "reflect";
  state.claims = [
    { id: "C1", claim, verdict: "supported", evidence: [{ source_id: "S1" }] },
  ];
  state.sources = [source("S1", "example.com", claim)];
  const respond = (data) => async () => ({ data, usage: {}, cost: 0 });
  await advance(
    state,
    respond({ query: "trial workspace export exceptions", gaps: [] }),
  );
  state.stage = "verify";
  state.sources.push(source("S2", host, exception));
  state.claims = [
    { id: "C1", claim: "A revised round-two claim", passage_ids: ["S2:P1"] },
  ];
  await advance(state, async (stage, instructions, data) => {
    if (observeRequest) observeRequest(data);
    return {
      data: {
        verdicts: [
          {
            claim_id: "H1",
            verdict: "contradicted",
            reason: "Trial accounts are excluded.",
            evidence: [
              {
                passage_id: evidenceId,
                quote: evidenceId === "S1:P1" ? claim : exception,
              },
            ],
          },
        ],
      },
      usage: {},
      cost: 0,
    };
  });
  return publicReport(state, "completed").challenge;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  console.log("Research Scout · deterministic evidence replay\n" + claim);
  for (const [label, host, passage] of [
    ["Fresh source, matching quote", "second.example.org", "S2:P1"],
    ["Fresh source, recycled citation", "second.example.org", "S1:P1"],
    ["Original host with www alias", "www.example.com", "S2:P1"],
  ]) {
    const { result } = await replayChallenge(host, passage);
    console.log(label + " → " + result.verdict + "\n  " + result.reason);
  }
}
