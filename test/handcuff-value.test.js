import test from "node:test";
import assert from "node:assert/strict";
import { buildHandcuffContingency, formatHandcuffContingency } from "../public/assets/handcuff-value.js";

const p = (sleeperId, position, nflTeam, rosPpg) => ({ sleeperId, name: sleeperId, position, nflTeam, rosPpg });
// S14 2026 Boukki shape: Coleman RB1, Warren RB2, Monangai FLEX, Harvey bench behind Coleman (DEN).
const roster = [p("Coleman", "RB", "DEN", 13.7), p("Harvey", "RB", "DEN", 8.9), p("Warren", "RB", "PIT", 12), p("Monangai", "RB", "CHI", 10),
  p("WR1", "WR", "A", 14), p("WR2", "WR", "B", 13), p("QB", "QB", "C", 20), p("TE", "TE", "D", 9), p("K", "K", "E", 8), p("DEF", "DEF", "F", 7)];

test("Harvey protects Coleman: no standalone value, contingency value if Coleman is out (ADIN-21)", () => {
  const [pair] = buildHandcuffContingency(roster, { weeks: [15, 16, 17] });
  assert.deepEqual([pair.starter.name, pair.handcuff.name, pair.nflTeam], ["Coleman", "Harvey", "DEN"]);
  assert.equal(pair.standaloneGain, 0, "benched behind three better RBs: adds nothing while Coleman plays");
  assert.equal(pair.contingencyGain, 8.9, "Coleman out: Harvey fills the FLEX at his own current rate (lower bound)");
  assert.equal(pair.priced, false);
  assert.match(formatHandcuffContingency([pair])[0], /apport autonome 0 pt\/sem ; si Coleman est absent, 8.9 pts\/sem \(S15–17, borne basse/);
});

test("no pair without two RBs of one team; a missing rate is reported unpriced, never 0", () => {
  assert.deepEqual(buildHandcuffContingency(roster.filter(row => row.sleeperId !== "Harvey")), []);
  assert.match(formatHandcuffContingency([])[0], /Aucune paire/);
  const [pair] = buildHandcuffContingency([...roster.filter(row => row.sleeperId !== "Harvey"), { ...p("Harvey", "RB", "DEN", null) }]);
  assert.equal(pair.contingencyGain, null);
  assert.match(formatHandcuffContingency([pair])[0], /non chiffrée/);
});

test("outside handcuffs: rival-held backup is trade-only, free agent is reachable, value at his current rate", async () => {
  const { locateStarterHandcuffs, formatStarterHandcuffs } = await import("../public/assets/handcuff-value.js");
  const mine = roster.filter(row => row.sleeperId !== "Harvey");
  const rows = locateStarterHandcuffs(mine, {
    leagueTeams: [{ teamName: "Chase Your Allen", owner: "BigRuisma", declaredStarters: [], bench: [p("Harvey", "RB", "DEN", 8.9)], ir: [] }],
    freeAgents: [p("PitBackup", "RB", "PIT", 6), p("DenDeep", "RB", "DEN", 3)]
  });
  const byStarter = Object.fromEntries(rows.map(row => [row.starter.name, row]));
  assert.equal(byStarter.Coleman.handcuff.name, "Harvey", "best-rated DEN backup outside my roster");
  assert.equal(byStarter.Coleman.route, "TRADE_ONLY");
  assert.equal(byStarter.Coleman.contingencyGain, 8.9);
  assert.equal(byStarter.Warren.route, "WAIVER_OR_FREE_ADD");
  assert.equal(byStarter.Warren.contingencyGain, 6, "only three RBs left: without Warren the FLEX would be empty");
  assert.equal(byStarter.Monangai, undefined, "no CHI backup known");
  assert.match(formatStarterHandcuffs([byStarter.Coleman])[0], /Harvey, détenu par Chase Your Allen \(@BigRuisma\), accessible par trade seulement ; si Coleman est absent, il t'apporterait 8.9 pts\/sem/);
});

test("a same-team RB rated above my starter is the lead back, not insurance (Swift / Monangai S14)", async () => {
  const { locateStarterHandcuffs, formatStarterHandcuffs } = await import("../public/assets/handcuff-value.js");
  const [row] = locateStarterHandcuffs(roster, { freeAgents: [p("Swift", "RB", "CHI", 14.3)] }).filter(item => item.starter.name === "Monangai");
  assert.equal(row.role, "LEAD_BACK");
  assert.match(formatStarterHandcuffs([row])[0], /rôle partagé avec Swift, mieux projeté \(14.3 contre 10 pts\/sem\) ; ce n'est pas une protection/);
});
