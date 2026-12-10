import test from "node:test";
import assert from "node:assert/strict";
import { renderLineupChanges } from "../public/assets/start-sit-view.js";

const player = (id, name, extra = {}) => ({ sleeperId: id, name, ...extra });

test("no optimal reading renders nothing", () => {
  assert.equal(renderLineupChanges(null), "");
});

test("incomplete projections never show a gain nor bars", () => {
  const html = renderLineupChanges({ covered: false, gain: null, movementGroups: [] }, { week: 15 });
  assert.match(html, /non déterminés/);
  assert.doesNotMatch(html, /ss-bar"/);
  assert.match(html, /S15/);
});

test("identical lineup says so with its total", () => {
  const html = renderLineupChanges({ covered: true, gain: 0, currentTotal: 112.4, optimalTotal: 112.4, movementGroups: [] });
  assert.match(html, /Aucun changement/);
  assert.match(html, /112,4 pts/);
});

test("changes list entering, leaving, gain and bars with text values", () => {
  const optimal = {
    covered: true, gain: 6.2, currentTotal: 100, optimalTotal: 106.2,
    movementGroups: [{
      type: "SINGLE_REPLACEMENT", fillsEmptySlot: false, covered: true, gain: 6.2,
      assignments: [{ slot: "FLEX", in: player("1", "A"), out: player("2", "B"), gain: 6.2 }],
      entering: [player("1", "A")], leaving: [player("2", "B")]
    }]
  };
  const html = renderLineupChanges(optimal, { week: 15 });
  assert.match(html, /1 changement pour \+6,2 pts projetés : FLEX/);
  assert.match(html, /<small>Entre<\/small>A/);
  assert.match(html, /<small>Sort<\/small>B/);
  assert.match(html, /106,2 pts/);
  assert.match(html, /aria-label="Lineup actuelle 100 points projetés, optimale 106.2"/);
});

test("empty slot and Questionable entrant are named, small gains say pt", () => {
  const optimal = {
    covered: true, gain: 1.5, currentTotal: 90, optimalTotal: 91.5,
    movementGroups: [{
      type: "SINGLE_REPLACEMENT", fillsEmptySlot: true, covered: true, gain: 1.5,
      assignments: [{ slot: "TE", in: player("3", "C", { injuryStatus: "Questionable" }), out: null, gain: 1.5 }],
      entering: [player("3", "C", { injuryStatus: "Questionable" })], leaving: []
    }]
  };
  const html = renderLineupChanges(optimal);
  assert.match(html, /<small>Sort<\/small>slot vide/);
  assert.match(html, /\+1,5 pt</);
  assert.match(html, /C Questionable : confirmer au rapport des inactifs/);
});

test("names are escaped", () => {
  const optimal = {
    covered: true, gain: 3, currentTotal: 10, optimalTotal: 13,
    movementGroups: [{ fillsEmptySlot: false, gain: 3, assignments: [{ slot: "WR", in: player("4", "<b>x</b>"), out: player("5", "y"), gain: 3 }], entering: [player("4", "<b>x</b>")], leaving: [player("5", "y")] }]
  };
  assert.doesNotMatch(renderLineupChanges(optimal), /<b>x<\/b>/);
});
