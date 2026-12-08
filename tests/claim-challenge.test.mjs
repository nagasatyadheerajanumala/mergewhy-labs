import assert from "node:assert/strict";
import test from "node:test";
import {
  claim,
  replayChallenge as check,
} from "../scripts/replay-challenge.mjs";
test("a new hostname can contradict the frozen claim after a redraft", async () => {
  const c = await check("second.example.org", "S2:P1", (data) => {
    assert.equal(data.background, undefined);
    assert.deepEqual(data.challenge_source_ids, ["S2"]);
    assert.equal(data.claims.at(-1).claim, claim);
  });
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
