import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { classifyBackfield, conditionalWeekly, buildHandcuffBoard, rankHandcuffsForRoster, formatHandcuffFinder, HANDCUFF_WINDOW } from "../public/assets/handcuff-finder.js";
import { renderCoachHandcuffs } from "../public/assets/coach-handcuff-view.js";

const model = JSON.parse(await readFile(new URL("../public/data/handcuff-calibration.json", import.meta.url), "utf8"));

test("roles come from opportunities: committee at 60 % of RB1's volume, otherwise successor, then RB3", () => {
  const split = classifyBackfield([{ id: "a", oppsPerGame: 18, games: 3 }, { id: "b", oppsPerGame: 12, games: 3 }, { id: "c", oppsPerGame: 2, games: 1 }]);
  assert.equal(split.rb1.id, "a");
  assert.deepEqual(split.backups.map(row => [row.id, row.role]), [["b", "COMMITTEE"], ["c", "RB3"]]);
  const bellCow = classifyBackfield([{ id: "a", oppsPerGame: 20, games: 3 }, { id: "b", oppsPerGame: 5, games: 3 }]);
  assert.equal(bellCow.backups[0].role, "SUCCESSOR");
  // RB1 needs two games in the window: one game is no established role.
  assert.equal(classifyBackfield([{ id: "a", oppsPerGame: 20, games: 1 }, { id: "b", oppsPerGame: 5, games: 3 }]), null);
});

test("the calibration is real: the successor absorbs a share of RB1's volume and beats the current rate out of sample", () => {
  assert.equal(model.window, HANDCUFF_WINDOW);
  for (const role of ["SUCCESSOR", "COMMITTEE", "RB3"]) assert.ok(model.byRole[role].samples >= 50, role);
  assert.ok(model.byRole.SUCCESSOR.absorbedMedian > model.byRole.RB3.absorbedMedian);
  const oos = model.validation.outOfSample.SUCCESSOR;
  assert.ok(Math.abs(oos.biasModel) < Math.abs(oos.biasCurrentRate));
});

test("conditional estimate = (own + absorbed share of RB1's opportunities) × shrunk points per opportunity", () => {
  const fake = { byRole: { SUCCESSOR: { absorbedMedian: 0.5 } }, leaguePpo: 0.8 };
  const out = conditionalWeekly({ role: "SUCCESSOR", oppsPerGame: 6, pointsPerOpp: 0.8 }, { oppsPerGame: 20 }, fake);
  assert.equal(out.opps, 16);
  assert.equal(out.weekly, 12.8);
  // A negative median never removes the backup's own volume.
  assert.equal(conditionalWeekly({ role: "RB3", oppsPerGame: 2, pointsPerOpp: 0.8 }, { oppsPerGame: 20 }, { byRole: { RB3: { absorbedMedian: -0.1 } }, leaguePpo: 0.8 }).opps, 2);
});

const usagePlayers = [
  { playerId: "1", position: "RB", team: "TB", games: 3, opportunities: 20, ppg: 16 },
  { playerId: "2", position: "RB", team: "TB", games: 3, opportunities: 6, ppg: 5 },
  { playerId: "3", position: "RB", team: "BUF", games: 3, opportunities: 18, ppg: 15 },
  { playerId: "4", position: "RB", team: "BUF", games: 3, opportunities: 5, ppg: 4 },
  { playerId: "5", position: "RB", team: "DAL", games: 3, opportunities: 8, ppg: 6 }, // traded to BUF since
  { playerId: "9", position: "WR", team: "TB", games: 3, opportunities: 9, ppg: 12 }
];
const players = new Map([
  ["1", { name: "Starter TB", nflTeam: "TB", injuryStatus: "Questionable" }], ["2", { name: "Backup TB", nflTeam: "TB" }],
  ["3", { name: "Starter BUF", nflTeam: "BUF" }], ["4", { name: "Backup BUF", nflTeam: "BUF" }], ["5", { name: "Moved", nflTeam: "BUF" }]
]);
const holders = new Map([["1", { type: "ROSTERED", rosterId: 2, teamName: "Rival" }], ["3", { type: "ROSTERED", rosterId: 1, teamName: "Boukki" }], ["4", { type: "ROSTERED", rosterId: 1, teamName: "Boukki" }]]);

test("the board reads every backfield, keeps holders and skips a player whose old role belongs to another team", () => {
  const board = buildHandcuffBoard({ usagePlayers, players, holders, model, playoffGames: new Map([["TB", [{ week: 15, opponent: "NO" }]]]) });
  assert.equal(board.status, "OK");
  assert.deepEqual(board.rows.map(row => row.backup.sleeperId).sort(), ["2", "4"]);
  const tb = board.rows.find(row => row.nflTeam === "TB");
  assert.equal(tb.holder.type, "FREE_AGENT");
  assert.ok(tb.conditionalWeekly > tb.currentWeekly);
  assert.deepEqual(tb.playoffGames, [{ week: 15, opponent: "NO" }]);
  assert.equal(tb.priced, false);
  assert.equal(buildHandcuffBoard({ usagePlayers, players, holders, model: null }).status, "CALIBRATION_UNAVAILABLE");
});

test("seen from a roster: free agents only, RB1 alerts first, gain to my lineup, cut cost unknown when not ranked", () => {
  const board = buildHandcuffBoard({ usagePlayers, players, holders, model });
  const buildLineupTotal = pool => [...pool].map(p => p.rosPpg).sort((a, b) => b - a).slice(0, 2).reduce((a, b) => a + b, 0);
  const roster = [{ sleeperId: "3", rosPpg: 15 }, { sleeperId: "4", rosPpg: 4 }, { sleeperId: "8", rosPpg: 6 }];
  const result = rankHandcuffsForRoster(board, { roster, rosterId: 1, cut: { name: "Bench guy", ranked: false, totalCostPerWeek: 1 }, buildLineupTotal });
  assert.deepEqual(result.available.map(row => row.backup.sleeperId), ["2"]);
  assert.equal(result.available[0].rb1Alert, "Questionable");
  assert.ok(result.available[0].contingencyGain > 0);
  assert.deepEqual(result.mine.map(row => row.backup.sleeperId), ["4"]);
  // Backup BUF already mine at 4 pts: his conditional rate replaces that entry (not added twice).
  // He adds his conditional rate over my next best player (6), never counted twice.
  assert.equal(result.mine[0].contingencyGain, Math.round(Math.max(0, result.mine[0].conditionalWeekly - 6) * 10) / 10);
  assert.equal(result.cut.costPerWeek, null);
  const text = formatHandcuffFinder(result).join("\n");
  assert.match(text, /⚠ Starter TB Questionable/);
  assert.equal(result.available[0].absenceOngoing, false);
  const out = rankHandcuffsForRoster({ ...board, rows: board.rows.map(row => ({ ...row, rb1: { ...row.rb1, injuryStatus: "Out" } })) }, { roster, rosterId: 1, buildLineupTotal });
  assert.match(formatHandcuffFinder(out).join("\n"), /absence en cours : la projection Sleeper de la semaine fait foi/);
  assert.match(text, /coût inconnu/);
  assert.match(text, /Déjà chez toi : .*Backup BUF/);
  assert.match(renderCoachHandcuffs(result), /<h2>Handcuff Finder<\/h2>/);
  assert.match(formatHandcuffFinder({ status: "UNAVAILABLE" })[0], /indisponible/);
});

test("an absent backup leaves the board and the next man up takes his role", () => {
  const usage = [
    { playerId: "1", position: "RB", team: "TB", games: 3, opportunities: 26, ppg: 23 },
    { playerId: "2", position: "RB", team: "TB", games: 2, opportunities: 6, ppg: 7.6 },
    { playerId: "3", position: "RB", team: "TB", games: 1, opportunities: 1, ppg: 1.9 }
  ];
  const meta = new Map([["1", { name: "Irving", nflTeam: "TB" }], ["2", { name: "Gainwell", nflTeam: "TB", injuryStatus: "IR" }], ["3", { name: "Tucker", nflTeam: "TB" }]]);
  const board = buildHandcuffBoard({ usagePlayers: usage, players: meta, model });
  assert.deepEqual(board.rows.map(row => [row.backup.name, row.role]), [["Tucker", "SUCCESSOR"]]);
  assert.deepEqual(board.rows[0].unavailableAhead, [{ sleeperId: "2", name: "Gainwell", injuryStatus: "IR" }]);
  const result = rankHandcuffsForRoster(board, { roster: [], buildLineupTotal: pool => pool.reduce((sum, p) => sum + p.rosPpg, 0) });
  assert.match(formatHandcuffFinder(result).join("\n"), /Tucker \(TB, successeur direct de Irving\) \(promu : Gainwell IR indisponible/);
  // Better players already in my lineup: Tucker still shows, as a no-gain next man up.
  const full = rankHandcuffsForRoster(board, { roster: [{ sleeperId: "x", rosPpg: 30 }], buildLineupTotal: pool => Math.max(0, ...pool.map(p => p.rosPpg)) });
  assert.equal(full.available.length, 0);
  assert.match(formatHandcuffFinder(full).join("\n"), /sans gain pour ta lineup .*Tucker \(TB, .* promu après Gainwell\)/);
});
