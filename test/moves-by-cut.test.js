import test from "node:test";
import assert from "node:assert/strict";
import { buildMovesByCut, formatMovesByCut } from "../public/assets/moves-by-cut.js";

const row = (sleeperId, name, cuts, extra = {}) => ({ sleeperId, name, position: "WR", nflTeam: "NYG", marketScore: 10,
  waiver: { decision: { recommendedAction: "WATCH" }, fit: { dropCandidates: cuts.map(([id, cutName, net, ranked = true]) => ({ sleeperId: id, name: cutName, position: "WR", netGainTotal: net, ranked })) } }, ...extra });

test("moves are grouped by the player to cut, best personal net gain first (ADIN-22)", () => {
  const groups = buildMovesByCut([
    row("a", "Mooney", [["r", "Restrepo", 0], ["t", "Tucker", -0.8]]),
    row("b", "Higbee", [["r", "Restrepo", 1.5], ["s", "Schultz", -0.7]]),
    row("c", "Unknown", [["r", "Restrepo", null, false]])
  ]);
  const restrepo = groups.find(group => group.cut.name === "Restrepo");
  assert.deepEqual(restrepo.best.map(move => [move.name, move.netGainTotal]), [["Higbee", 1.5], ["Mooney", 0]]);
  assert.equal(restrepo.unrankedCount, 1, "a coverage gap is counted apart, never sorted as 0");
  assert.equal(groups[0].cut.name, "Restrepo", "groups ordered by their best net gain");
  assert.match(formatMovesByCut(groups)[0], /^Si tu coupes Restrepo \(WR\) : Higbee WR NYG net \+1.5 pt \[WATCH\] · marché 10 ; Mooney WR NYG net 0 pt \[WATCH\] · marché 10 ; 1 non classé \(couverture incomplète\)\.$/);
  assert.match(formatMovesByCut([])[0], /Aucune coupe/);
});

test("equal net gains: engine action then market score order the list; IGNORE moves are counted, not listed", () => {
  const [group] = buildMovesByCut([
    row("k", "Kamara", [["r", "Restrepo", 0]], { waiver: { decision: { recommendedAction: "IGNORE" }, fit: { dropCandidates: [{ sleeperId: "r", name: "Restrepo", netGainTotal: 0, ranked: true }] } } }),
    row("e", "Estime", [["r", "Restrepo", 0]], { marketScore: 28 }),
    row("m", "Mitchell", [["r", "Restrepo", 0]], { marketScore: 0 })
  ]);
  assert.deepEqual(group.best.map(move => move.name), ["Estime", "Mitchell"]);
  assert.equal(group.ignoredCount, 1);
  assert.match(formatMovesByCut([group])[0], /; 1 écarté \(IGNORE\)\.$/);
});

test("flat AI-context rows (dropCandidates at top level) are accepted too", () => {
  const [group] = buildMovesByCut([{ sleeperId: "x", name: "X", position: "RB", recommendedAction: "ADD_NOW", dropCandidates: [{ sleeperId: "c", name: "Cut", netGainTotal: 2, ranked: true }] }], { limit: 1 });
  assert.equal(group.best[0].action, "ADD_NOW");
});
