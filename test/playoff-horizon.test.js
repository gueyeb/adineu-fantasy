import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { availabilityWindow, decisionAvailability, projectionHorizons } from "../public/assets/decision-horizons.js";
import { classifyWaiverDecision, decisionEndWeek, evaluateRosterFit } from "../public/assets/waiver-model.js";
import { evaluateNextUnlockScenario } from "../scripts/waiver-evaluator.js";
import { formatWeekAndRos } from "../scripts/league-context.js";

const scope = { week: 14, season: 2026, leagueId: "L", asOf: "2026-12-11T14:00:00Z" };
const injury = value => ({ type: "INJURY", source: "https://www.houstontexans.com/news/transactions", observedAt: "2026-12-10T12:00:00Z",
  expiresAt: "2026-12-15T12:00:00Z", targetWeek: 14, season: 2026, leagueId: "L", ...value });

test("return status is explicit: an unconfirmed return is never seasonEndingConfirmed false", () => {
  const unknown = availabilityWindow({ injuryStatus: "IR" }, { ...scope, endWeek: 17 });
  assert.equal(unknown.returnStatus, "RETURN_UNCONFIRMED");
  assert.equal(unknown.seasonEndingConfirmed, null);
  const over = availabilityWindow({ injuryStatus: "IR" }, { ...scope, endWeek: 17, evidence: injury({ seasonEndingConfirmed: true }) });
  assert.deepEqual([over.returnStatus, over.seasonEndingConfirmed, over.eligibleWeeks, over.fraction], ["SEASON_ENDING_CONFIRMED", true, [], 0]);
  const healthy = availabilityWindow({ injuryStatus: null }, { ...scope, endWeek: 17 });
  assert.equal(healthy.returnStatus, "NO_PLATFORM_ALERT");
});

test("confirmed season-ending injury or absence through the final is IGNORE; a playoff return stays WATCH", () => {
  const args = { position: "RB", marketScore: 30, injuryStatus: "IR", netGain: 0, targetWeekDelta: 0 };
  const over = classifyWaiverDecision({ ...args, availabilityWindow: availabilityWindow({ injuryStatus: "IR" }, { ...scope, endWeek: 17, evidence: injury({ seasonEndingConfirmed: true }) }) });
  assert.deepEqual([over.decisionClass, over.recommendedAction], ["UNAVAILABLE_HORIZON", "IGNORE"]);
  assert.ok(over.actionBlockers.includes("FANTASY_SEASON_OVER"));
  const throughFinal = classifyWaiverDecision({ ...args, availabilityWindow: availabilityWindow({ injuryStatus: "IR" }, { ...scope, endWeek: 17, evidence: injury({ outThroughWeek: 17 }) }) });
  assert.equal(throughFinal.recommendedAction, "IGNORE");
  // Out through S14 only, judged in week 11 on the qualification horizon: still a playoff stash.
  const stash = classifyWaiverDecision({ ...args, availabilityWindow: availabilityWindow({ injuryStatus: "IR" },
    { week: 11, season: 2026, leagueId: "L", asOf: "2026-11-20T20:00:00Z", endWeek: 14,
      evidence: injury({ targetWeek: 11, observedAt: "2026-11-20T18:00:00Z", expiresAt: "2026-11-21T18:00:00Z", outThroughWeek: 14 }) }) });
  assert.deepEqual([stash.decisionClass, stash.recommendedAction], ["UNAVAILABLE_HORIZON", "WATCH"]);
  const unknown = classifyWaiverDecision({ ...args, availabilityWindow: availabilityWindow({ injuryStatus: "IR" }, { ...scope, endWeek: 17 }) });
  assert.deepEqual([unknown.decisionClass, unknown.recommendedAction], ["INJURED_STASH", "WATCH"]);
});

test("decision availability spans the playoffs once the horizon does", () => {
  const projectionsByWeek = Object.fromEntries([14, 15, 16, 17].map(w => [w, { p: { pts_ppr: 10 } }]));
  const horizons = projectionHorizons({ ...scope, player: { sleeperId: "p", injuryStatus: "IR" }, projectionsByWeek, evidence: injury({ outThroughWeek: 14 }) });
  assert.equal(decisionAvailability(horizons, 14).fraction, 0, "qualification only: out the whole window");
  const playoffs = decisionAvailability(horizons, 17);
  assert.deepEqual([playoffs.from, playoffs.to, playoffs.eligibleWeeks, playoffs.fraction], [14, 17, [15, 16, 17], 0.75]);
  const verdict = classifyWaiverDecision({ position: "RB", marketScore: 30, injuryStatus: "IR", availabilityWindow: playoffs });
  assert.deepEqual([verdict.decisionClass, verdict.recommendedAction], ["INJURED_STASH", "WATCH"]);
});

// Excerpt of the S14 decision snapshot (10/12/2026), see test/week14-replay.test.js.
const fx = JSON.parse(readFileSync(new URL("./fixtures/week14-2026-replay.json", import.meta.url), "utf8"));
const serial = fx.fitContext;
const weeklyPaceOf = (player, week) => serial.weeklyPaceById[player.sleeperId]?.[week] ?? null;
const context = { ...serial, protectedIds: new Set(serial.protectedIds), reserveIds: new Set(serial.reserveIds || []),
  lockedIds: new Set(serial.lockedIds), starterIds: new Set(serial.starterIds),
  paceOf: player => serial.paceById[player.sleeperId] ?? null, weeklyPaceOf,
  projectionCovered: (player, week) => Number.isFinite(weeklyPaceOf(player, week)) };
const candidate = name => fx.marketRows.find(row => row.name === name);

test("from the last regular week the decision horizon runs through the final", () => {
  assert.deepEqual([decisionEndWeek(10), decisionEndWeek(13), decisionEndWeek(14), decisionEndWeek(16)], [14, 14, 17, 17]);
  const regular = evaluateRosterFit({ ...context, marketRow: candidate("Justin Tucker"), week: 14 });
  const playoffs = evaluateRosterFit({ ...context, marketRow: candidate("Justin Tucker"), week: 14, endWeek: decisionEndWeek(14) });
  assert.equal(regular.horizonWeeks, 1);
  assert.equal(playoffs.horizonWeeks, 4);
  assert.deepEqual(playoffs.weeklyLineupDeltas.map(row => row.week), [14, 15, 16, 17]);
  assert.ok(playoffs.assumptions.includes("PLAYOFF_WEEKS_ASSUME_QUALIFICATION"));
  assert.ok(!regular.assumptions.includes("PLAYOFF_WEEKS_ASSUME_QUALIFICATION"));
  // The playoff loss is now inside the gross gain, so it is not charged a second time.
  assert.equal(playoffs.playoffCutGuard, "NOT_APPLICABLE");
  assert.notEqual(playoffs.dropCandidate?.name, "Brandon Aubrey", "the playoff kicker is never the free cut");
});

test("a one-week rental keeps its window; an open-ended breakout is not cut at the regular season's end", () => {
  const rental = evaluateRosterFit({ ...context, marketRow: candidate("Tyler Higbee"), week: 14, endWeek: 17 });
  assert.deepEqual([rental.horizonWeeks, rental.horizonBasis], [1, "TEMPORARY_ROLE_WINDOW"]);
  const mooney = candidate("Darnell Mooney");
  const breakout = { ...mooney, events: { ...mooney.events, duration: "BREAKOUT", roleWeeks: 1 } };
  assert.deepEqual([evaluateRosterFit({ ...context, marketRow: breakout, week: 14, endWeek: 17 }).horizonWeeks], [4]);
  const confirmed = { ...breakout, marketEstimate: { ...breakout.marketEstimate, roleWindowSource: "CONFIRMED_ROLE_EVIDENCE" } };
  assert.equal(evaluateRosterFit({ ...context, marketRow: confirmed, week: 14, endWeek: 17 }).horizonWeeks, 1);
});

test("a player locked in the last regular week is re-evaluated for the playoffs", () => {
  const availability = { availability: "GAME_LOCKED", availabilityAsOf: "2026-12-11T14:00:00Z", waiverProcessesAt: "2026-12-16T08:00:00Z" };
  const horizonFor = () => ({ startWeek: 15, firstKickoffAt: null, bye: false, source: "test" });
  const row = candidate("Darnell Mooney");
  const regular = evaluateNextUnlockScenario({ row, availability, rosterContext: context, week: 14, horizonFor });
  assert.equal(regular.status, "NO_REGULAR_SEASON_WEEK_LEFT");
  const playoffs = evaluateNextUnlockScenario({ row, availability, rosterContext: { ...context, endWeek: 17 }, week: 14, horizonFor });
  assert.deepEqual([playoffs.status, playoffs.startWeek, playoffs.horizonWeeks], ["EVALUATED", 15, 3]);
});

test("the waiver report prints an absent player's week at 0 and his ROS as unknown", () => {
  const healthy = { injuryStatus: null, weekProjection: 7.9, waiver: { rosPpg: 7.9 } };
  assert.equal(formatWeekAndRos(healthy, 14), "S14 7.9 · ROS 7.9");
  const montgomery = { injuryStatus: "IR", weekProjection: 7.9, waiver: { rosPpg: 7.9 },
    projectionHorizons: { QUALIFICATION: { availability: { returnStatus: "RETURN_UNCONFIRMED" } } } };
  assert.equal(formatWeekAndRos(montgomery, 14), "S14 0 (IR, Sleeper 7.9) · ROS n/d (retour non confirmé ; Sleeper 7.9)");
  montgomery.projectionHorizons.QUALIFICATION.availability.returnStatus = "SEASON_ENDING_CONFIRMED";
  assert.equal(formatWeekAndRos(montgomery, 14), "S14 0 (IR, Sleeper 7.9) · ROS 0 (saison terminée, confirmé)");
});

test("a net gain that only starts in the playoffs is WATCH with its reason, never IGNORE", () => {
  const availability = { availability: "FREE_AGENT", canAddNow: true, canStartTargetWeek: true };
  const later = classifyWaiverDecision({ position: "WR", marketScore: 5, netGain: 0.45, targetWeekDelta: 0, horizonCovered: true, availability });
  assert.equal(later.recommendedAction, "WATCH");
  assert.match(later.interpretation, /later weeks of the horizon/);
  assert.equal(classifyWaiverDecision({ position: "WR", marketScore: 5, netGain: 0, targetWeekDelta: 0, horizonCovered: true }).recommendedAction, "IGNORE");
});
