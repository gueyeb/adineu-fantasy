import test from "node:test";
import assert from "node:assert/strict";
import { renderCalculatorOffer, calculatorLineupBlocker } from "../public/assets/calculator-view.js";

const offer = extra => ({
  mine: { team: "Boukki" }, theirs: { team: "Kuro" },
  seasonAverage: { myDeltaPerWeek: 2.4, theirDeltaPerWeek: -1.1, calculationReliability: "HIGH" },
  scenarios: { weeks: { from: 15, to: 17 }, evidence: { quality: "HIGH", projectionGaps: [], emptySlotWeeks: [], notes: ["n1"], returnAssumptions: [{ name: "Brown", status: "IR", week: 16, basis: "STATUS_DURATION", traded: true }] },
    scenarios: [{ label: "hypothèse : retour dès la semaine suivante", returnWeeks: { Brown: 16 }, myTotal: 7.5, theirTotal: -3.2 }, { label: "hypothèse : absence prolongée", returnWeeks: { Brown: 19 }, myTotal: 4, theirTotal: -1 }] },
  ...extra
});

test("B2: average (pts/sem) and cumulative totals (pts) stay separate and equal the payload", () => {
  const html = renderCalculatorOffer(offer());
  const [average, scenarios] = html.split('<section class="calc-block calc-scenarios">');
  assert.match(average, /Boukki \+2,4, Kuro −1,1 pts\/sem estimés sur S15–S17/);
  assert.doesNotMatch(average, /pts au total|7,5/);
  assert.match(scenarios, /\+7,5 pts<\/td><td>−3,2 pts/);
  assert.match(scenarios, /\+4 pts<\/td><td>−1 pts/);
  assert.doesNotMatch(scenarios, /pts\/sem/);
  assert.match(html, /Brown \(IR\) : hypothèse S16, durée forfaitaire/);
});

test("B2: empty window and unknown average stay explicit", () => {
  const empty = renderCalculatorOffer(offer({ scenarios: { weeks: null, evidence: { quality: "LOW", projectionGaps: ["X"], emptySlotWeeks: [], notes: [] }, scenarios: [{ label: "aucun actif blessé", returnWeeks: {}, myTotal: 0, theirTotal: 0 }] } }));
  assert.match(empty, /Aucune semaine affectable/);
  assert.match(empty, /Aucun scénario/);
  assert.match(empty, /sans projection Sleeper : X/);
  const unknown = renderCalculatorOffer(offer({ seasonAverage: { myDeltaPerWeek: null, theirDeltaPerWeek: 1 } }));
  assert.match(unknown, /non déterminé/);
});

test("B2: unidentified or same roster is explained, never computed", () => {
  assert.equal(calculatorLineupBlocker({ giveCount: 0, receiveCount: 1, giveRoster: null, receiveRoster: 2 }), null);
  assert.match(calculatorLineupBlocker({ giveCount: 1, receiveCount: 1, giveRoster: null, receiveRoster: 2 }), /un seul roster/);
  assert.match(calculatorLineupBlocker({ giveCount: 1, receiveCount: 1, giveRoster: 2, receiveRoster: 2 }), /même roster/);
  assert.equal(calculatorLineupBlocker({ giveCount: 1, receiveCount: 1, giveRoster: 1, receiveRoster: 2 }), null);
});

test("B2 review: unknown totals print n/d, cuts are named after each team", () => {
  const base = offer();
  base.scenarios.scenarios[0].myTotal = null;
  base.seasonAverage.rosterConsequences = { mine: { cutsNeeded: 1 }, theirs: { cutsNeeded: 2 } };
  const html = renderCalculatorOffer(base);
  assert.match(html, /<td>n\/d<\/td><td>−3,2 pts<\/td>/);
  assert.doesNotMatch(html, /n\/d pts/);
  assert.match(html, /1 coupe nécessaire chez Boukki/);
  assert.match(html, /2 coupes chez Kuro/);
  assert.doesNotMatch(html, /chez toi|chez le partenaire/);
});
