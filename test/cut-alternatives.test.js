import test from "node:test";
import assert from "node:assert/strict";
import { cutAlternativesText } from "../scripts/ai-context.js";

test("cut alternatives list up to three legal cuts and explain why fewer were compared (ADIN-20)", () => {
  const three = cutAlternativesText({ dropCandidates: ["A", "B", "C", "D"].map(name => ({ name, ranked: true, netGainTotal: 1 })) });
  assert.match(three, /1\) A .*2\) B .*3\) C net 1 pts$/);
  assert.doesNotMatch(three, /D|only/);
  const two = cutAlternativesText({ dropCandidates: [{ name: "Restrepo", ranked: true, netGainTotal: 0 }, { name: "Aubrey", ranked: true, netGainTotal: 0, playoffCutGuard: "PLAYOFF_LOSS_CHARGED", playoffCutLossTotal: 6 }],
    cutExclusions: [{ reason: "PROTECTED" }, { reason: "STARTER_AT_ANOTHER_POSITION" }, { reason: "STARTER_AT_ANOTHER_POSITION" }] });
  assert.match(two, /Aubrey net 0 pts, playoff loss 6 pts \(only 2 legal cuts compared; excluded: PROTECTED 1, STARTER_AT_ANOTHER_POSITION 2\)/);
  assert.match(cutAlternativesText({ dropCandidates: [{ name: "X", ranked: false }] }), /X net UNRANKED \(only 1 legal cut compared\)/);
  assert.equal(cutAlternativesText({ dropCandidates: [] }), "");
});
