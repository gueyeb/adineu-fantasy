import test from "node:test";
import assert from "node:assert/strict";
import { renderTradeImpact, tradeImpactScale, tradeReserves, tradeWindowLabel } from "../public/assets/trade-card-view.js";

const score = (mine, theirs, extra = {}) => ({ my_lineup_delta: mine, their_lineup_delta: theirs, warnings: [], ...extra });

test("shared scale is the largest absolute delta, at least 1", () => {
  assert.equal(tradeImpactScale([score(2, -4), score(0.5, 1)]), 4);
  assert.equal(tradeImpactScale([score(null, null)]), 1);
});

test("window label comes from averageWindow only", () => {
  assert.equal(tradeWindowLabel(score(1, 1, { averageWindow: { from: 15, to: 17 } })), "S15–S17");
  assert.equal(tradeWindowLabel(score(1, 1, { averageWindow: { from: 14, to: 14 } })), "S14");
  assert.equal(tradeWindowLabel(score(1, 1)), null);
});

test("positive, negative and zero gains keep sign and value as text", () => {
  const html = renderTradeImpact(score(2.5, -1.2, { averageWindow: { from: 14, to: 14 } }), { partnerName: "Team X", scale: 5 });
  assert.match(html, /Toi \+2,5, Team X −1,2 pts\/sem estimés sur S14\./);
  assert.match(html, /left:50%;width:25.0%/);
  assert.match(html, /left:38.0%;width:12.0%/);
  assert.match(renderTradeImpact(score(0, 0)), /tc-zero/);
});

test("incomplete coverage shows n/d, no bar and a reserve", () => {
  const html = renderTradeImpact(score(null, 1.5), { partnerName: "P" });
  assert.match(html, /non déterminé/);
  assert.match(html, /tc-bar-unknown/);
  assert.match(html, /Couverture incomplète/);
});

test("reserves name cuts, unvalued depth, warnings and unconfirmed return", () => {
  const reserves = tradeReserves(score(1, 1, {
    warnings: ["x"], calculationReliability: "MEDIUM",
    rosterConsequences: { mine: { cutsNeeded: 1, outgoingBench: [] }, theirs: { cutsNeeded: 0, outgoingBench: [{ name: "B" }] } }
  }));
  assert.deepEqual(reserves, ["1 avertissement de données", "1 coupe nécessaire chez toi", "Profondeur de banc cédée non valorisée", "Retour de blessé non confirmé"]);
});

test("partner name is escaped", () => {
  assert.doesNotMatch(renderTradeImpact(score(1, 1), { partnerName: "<i>x</i>" }), /<i>x<\/i>/);
});
