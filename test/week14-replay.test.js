import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { evaluateRosterFit } from "../public/assets/waiver-model.js";
import { buildCoherenceWarnings } from "../public/assets/decision-coherence.js";
import { buildHandcuffContingency } from "../public/assets/handcuff-value.js";

// Replay of the S14 cases (ADIN-20/21) on an excerpt of the decision snapshot collected on 10/12/2026
// (Sleeper data as published that day; see meta). Regenerate with scripts/extract-week14-fixture.js.
const fx = JSON.parse(readFileSync(new URL("./fixtures/week14-2026-replay.json", import.meta.url), "utf8"));
const serial = fx.fitContext;
const weeklyPaceOf = (player, week) => serial.weeklyPaceById[player.sleeperId]?.[week] ?? null;
const context = { ...serial, protectedIds: new Set(serial.protectedIds), reserveIds: new Set(serial.reserveIds || []),
  lockedIds: new Set(serial.lockedIds), starterIds: new Set(serial.starterIds),
  paceOf: player => serial.paceById[player.sleeperId] ?? null, weeklyPaceOf,
  projectionCovered: (player, week) => Number.isFinite(weeklyPaceOf(player, week)) };
const candidate = name => fx.marketRows.find(row => row.name === name);
const nameOf = id => serial.myPlayers.find(player => String(player.sleeperId) === String(id))?.name ?? null;

test("S14 replay: a kicker add never cuts Aubrey, the playoff kicker on bye in S14 (ADIN-20)", () => {
  const marketRow = candidate("Justin Tucker");
  const guarded = evaluateRosterFit({ ...context, marketRow, week: fx.week });
  const unguarded = evaluateRosterFit({ ...context, marketRow, week: fx.week, playoffEndWeek: null });
  assert.equal(serial.playoffEndWeek, 17);
  assert.notEqual(guarded.dropCandidate?.name, "Brandon Aubrey");
  const aubrey = guarded.dropCandidates.find(row => row.name === "Brandon Aubrey");
  if (aubrey) assert.ok(aubrey.playoffCutLossTotal > 0, "if listed, his playoff loss is charged");
  assert.equal(unguarded.playoffCutGuard, "NOT_APPLICABLE");
  assert.equal(unguarded.dropCandidate?.name, "Brandon Aubrey", "without the guard the S14 bye made him the free cut");
  assert.equal(guarded.dropCandidate?.name, "Xavier Restrepo");
});

test("S14 replay: every acquisition lists up to three ranked cut alternatives, Restrepo first (ADIN-20)", () => {
  const fit = evaluateRosterFit({ ...context, marketRow: candidate("Darnell Mooney"), week: fx.week });
  assert.equal(fit.dropCandidates.length, 3);
  assert.equal(fit.dropCandidate?.name, "Xavier Restrepo");
  assert.ok(fit.dropCandidates.every(row => row.sleeperId && nameOf(row.sleeperId)), "only rostered players are offered");
  assert.ok(!fit.dropCandidates.some(row => ["Patrick Mahomes", "Jonah Coleman"].includes(row.name)), "no core starter among the cheapest cuts");
});

test("S14 replay: Mooney's usage/projection gap is a review trigger, not a gain (ADIN-21)", () => {
  const mooney = candidate("Darnell Mooney");
  assert.equal(mooney.weekProjection, 1.1);
  assert.equal(mooney.emergingRole.lastXfp, 20.1);
  const result = buildCoherenceWarnings({ boardRows: [], marketRows: fx.marketRows, myPlayers: serial.myPlayers });
  const divergence = result.warnings.find(item => item.code === "USAGE_PROJECTION_DIVERGENCE");
  assert.deepEqual(divergence?.playerIds, [String(mooney.sleeperId)]);
  assert.equal(divergence.details.rows[0].gap, 19);
  const fit = evaluateRosterFit({ ...context, marketRow: mooney, week: fx.week });
  assert.ok(fit.gainPerWeek < 2, "the xFP trend is never turned into lineup gain");
});

test("S14 replay: no roster handcuff pair once RJ Harvey left Boukki (ADIN-21)", () => {
  const roster = serial.myPlayers.map(player => ({ ...player, rosPpg: serial.paceById[player.sleeperId] ?? null }));
  assert.deepEqual(buildHandcuffContingency(roster.filter(player => !context.reserveIds.has(String(player.sleeperId))), { weeks: [15, 16, 17] }), []);
});
