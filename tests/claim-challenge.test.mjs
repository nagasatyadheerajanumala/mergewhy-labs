import assert from "node:assert/strict";
import test from "node:test";
import {
  advance,
  initialState,
  publicReport,
} from "../packages/scout/agent.mjs";

const claim = "Every workspace supports automatic weekly exports.";
const exception = "Trial workspaces can only export records manually.";
function source(id, host, text) {
  return { id, url: "https://" + host, passages: [{ id: id + ":P1", text }] };
}
async function check(host, evidenceId) {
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
    assert.equal(data.background, undefined);
    if (data.challenge_source_ids) {
      assert.deepEqual(data.challenge_source_ids, ["S2"]);
      assert.equal(data.claims.at(-1).claim, claim);
    }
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
test("a new hostname can contradict the frozen claim after a redraft", async () => {
  const c = await check("second.example.org", "S2:P1");
  assert.equal(c.claim, claim);
  assert.equal(c.result.verdict, "contradicted");
  assert.deepEqual(c.result.sourceIds, ["S2"]);
});
test("a first-round quote cannot establish the second verdict", async () => {
  assert.equal(
    (await check("second.example.org", "S1:P1")).result.verdict,
    "insufficient",
  );
});
test("a www alias supplies no eligible second check", async () => {
  assert.equal(
    (await check("www.example.com", "S2:P1")).result.verdict,
    "unchecked",
  );
});
