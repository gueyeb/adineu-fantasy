import test from "node:test";
import assert from "node:assert/strict";
import { buildOpportunitySignals, computeRosPpg, detectEvents, effectivePpg, evaluateMarket, evaluateRosterFit } from "../public/assets/waiver-model.js";

test("computeRosPpg averages future weeks and counts the bye as 0", () => {
  const projectionsByWeek = { 12: { p: { pts_ppr: 10 } }, 13: { p: { pts_ppr: 10 } }, 14: { p: { pts_ppr: 10 } } };
  // Unknown team = no bye in the window.
  assert.equal(computeRosPpg({ playerId: "p", nflTeam: "XXX", projectionsByWeek, week: 12 }), 10);
  assert.equal(computeRosPpg({ playerId: "none", nflTeam: "XXX", projectionsByWeek, week: 12 }), null);
  // One lone 20-pt week out of three loaded weeks is not a 20-pt season -> rank fallback.
  const sparse = { 12: { lone: { pts_ppr: 20 } }, 13: {}, 14: {} };
  assert.equal(computeRosPpg({ playerId: "lone", nflTeam: "XXX", projectionsByWeek: sparse, week: 12 }), null);
  // A week that failed to load (missing key) never shrinks the horizon of one player only.
  const failed = { 12: { p: { pts_ppr: 10 } }, 14: { p: { pts_ppr: 10 } } };
  assert.equal(computeRosPpg({ playerId: "p", nflTeam: "XXX", projectionsByWeek: failed, week: 12 }), 10);
});

test("market ranking gives a small transparent bonus to a buy-low usage signal", () => {
  const base = { position: "WR", effectivePpg: 10, usageSignal: null };
  const [buyLow, neutral] = evaluateMarket({ rows: [base, { ...base, usageSignal: "BUY_LOW" }], week: 4 });
  assert.equal(buyLow.usageSignal, "BUY_LOW");
  assert.equal(buyLow.marketScore - neutral.marketScore, 5);
});

test("a first recorded game is never a snap surge (no baseline)", () => {
  const signals = { last: { week: 1, snapShare: 0.9, opportunities: 5 }, prevSnapShare: null, prevOpportunities: null };
  assert.equal(detectEvents({ player: { id: "r", position: "WR" }, signals }).newsOverride, false);
});

test("committee: two close backups share an injured starter's role; a deep third gets nothing", () => {
  const starter = { id: "s", name: "Starter", position: "RB", injuryStatus: "IR", injuryBodyPart: "Knee - ACL", searchRank: 10 };
  const a = { id: "a", position: "RB", searchRank: 100 };
  const b = { id: "b", position: "RB", searchRank: 120 };
  const deep = { id: "d", position: "RB", searchRank: 400 };
  const teammates = [starter, a, b, deep];
  const eventA = detectEvents({ player: a, teammates, signals: {} });
  assert.equal(eventA.share, 0.5);
  assert.match(eventA.reasons[0], /rôle partagé/);
  assert.equal(detectEvents({ player: deep, teammates, signals: {} }).newsOverride, false);
});

test("buildOpportunitySignals reads snaps/opportunities from Sleeper stats, not league matchups (free agents included)", () => {
  const signals = buildOpportunitySignals("p", [
    { week: 2, stats: { p: { off_snp: 20, tm_off_snp: 70, rush_att: 3, rec_tgt: 1, pts_ppr: 3 } } },
    { week: 3, stats: { p: { off_snp: 60, tm_off_snp: 70, rush_att: 15, rec_tgt: 4, rush_rz_att: 2, pts_ppr: 15 } } }
  ]);
  assert.equal(signals.gamesPlayed, 2);
  assert.equal(signals.last.opportunities, 19);
  assert.equal(signals.last.redZone, 2);
  assert.equal(signals.recentPpg, 9);
});

test("detectEvents: an Out starter ahead suggests a rental; ACL does not confirm season ending", () => {
  const player = { id: "b", position: "RB", searchRank: 150 };
  const out = detectEvents({ player, teammates: [{ id: "s", name: "Starter", position: "RB", injuryStatus: "Out", injuryBodyPart: "Thigh", searchRank: 27 }], signals: {} });
  assert.deepEqual([out.flags, out.duration], [["PROMOTION"], "RENTAL_1W"]);
  const acl = detectEvents({ player, teammates: [{ id: "s", name: "Starter", position: "RB", injuryStatus: "IR", injuryBodyPart: "Knee - ACL", searchRank: 8 }], signals: {} });
  assert.equal(acl.duration, "UNCERTAIN");
  assert.ok(acl.newsOverride);
  const behind = detectEvents({ player, teammates: [{ id: "s", position: "RB", injuryStatus: "IR", searchRank: 400 }], signals: {} });
  assert.equal(behind.newsOverride, false, "an injured player BEHIND him changes nothing");
});

test("detectEvents: QB carries+targets never count as a usage surge", () => {
  const signals = { last: { week: 3, snapShare: 0.5, opportunities: 12 }, prevSnapShare: 0.5, prevOpportunities: 4 };
  assert.equal(detectEvents({ player: { id: "q", position: "QB" }, signals }).flags.length, 0);
  assert.deepEqual(detectEvents({ player: { id: "w", position: "WR" }, signals }).flags, ["USAGE_SURGE"]);
});

test("market pace does not turn a touchdown spike or inferred share into durable role value", () => {
  const args = { rosPpg: 6, weekProjection: 6, recentPpg: 8, lastRolePoints: 40, week: 4 };
  for (const duration of [null, "SEASON_LONG", "BREAKOUT", "RENTAL_1W", "UNCERTAIN"]) {
    const result = effectivePpg({ ...args, duration, share: 0.5 });
    assert.equal(result.effective, 6);
    assert.equal(result.recentScoresUsed, false);
    assert.equal(result.inferredShareUsed, false);
    assert.equal(result.contingencyValue, null);
  }
});

test("market pace values a rental projection only inside its explicit window", () => {
  const result = effectivePpg({ rosPpg: 6, weekProjection: 17, recentPpg: 40, duration: "RENTAL_1W", week: 4 });
  assert.equal(result.rolePpg, 17);
  assert.equal(result.roleWeeks, 1);
  assert.equal(effectivePpg({ rosPpg: 6, weekProjection: 17, duration: "RENTAL_1W", week: 4, confirmedRoleWeeks: 2 }).effective, 8);
  assert.equal(result.effective, 7);
  assert.equal(effectivePpg({ rosPpg: 6, weekProjection: 17, duration: "SEASON_LONG", week: 4 }).effective, 6);
});

test("confirmed role duration overrides heuristic labels and is capped at the regular season", () => {
  for (const duration of [null, "BREAKOUT", "SEASON_LONG", "RENTAL_1W"]) {
    const result = effectivePpg({ rosPpg: 6, weekProjection: 17, duration, week: 4, confirmedRoleWeeks: 2 });
    assert.equal(result.roleWeeks, 2);
    assert.equal(result.effective, 8);
    assert.equal(result.roleWindowSource, "CONFIRMED_ROLE_EVIDENCE");
  }
  const end = effectivePpg({ rosPpg: 6, weekProjection: 17, duration: null, week: 14, confirmedRoleWeeks: 4 });
  assert.equal(end.roleWeeks, 1);
  assert.equal(end.effective, 17);
});

test("market vs fit: a strong market add can be worth 0 $ to a roster where he never starts (Sadiq/McBride case)", () => {
  const fa = (id, position, effectivePpg) => ({ sleeperId: id, name: id, position, effectivePpg });
  const rows = [fa("TE breakout", "TE", 13), ...["a", "b", "c", "d", "e", "f"].map((id, i) => fa(id, "TE", 7 - i * 0.2))];
  const market = evaluateMarket({ rows, week: 4 });
  const te = market.find(row => row.sleeperId === "TE breakout");
  const capped = evaluateMarket({ rows: [fa("Mega", "WR", 60), ...["a", "b", "c", "d", "e", "f"].map(id => fa(id, "WR", 5))], week: 4 })[0];
  assert.ok(capped.faabMarket[1] <= 1000 && capped.faabPct[1] <= 100, "never above the league budget");
  assert.ok(te.faabMarket[1] > 0 && te.marketScore > 50);
  const core = [["QB", 20], ["RB", 15], ["RB", 14], ["WR", 16], ["WR", 15], ["WR", 14], ["K", 8], ["DEF", 7]].map(([position, pace], i) => ({ sleeperId: `m${i}`, name: `m${i}`, position, pace }));
  const withElite = [...core, { sleeperId: "elite", name: "Elite TE", position: "TE", pace: 17 }];
  const paceOf = player => player.pace ?? player.effectivePpg;
  assert.equal(evaluateRosterFit({ marketRow: te, myPlayers: withElite, paceOf, week: 4, faabRemaining: 900 }).faabMaxForMe, 0);
  const withWeak = [...core, { sleeperId: "weak", name: "Weak TE", position: "TE", pace: 6 }];
  const fit = evaluateRosterFit({ marketRow: te, myPlayers: withWeak, paceOf, week: 4, faabRemaining: 50 });
  assert.equal(fit.slot, "TE");
  assert.ok(fit.fitScore > 50);
  assert.ok(fit.faabMaxForMe <= 50, "capped by remaining FAAB");
});

test("roster fit prices the likely bench cut and reports net gain instead of treating the roster spot as free", () => {
  const candidate = { sleeperId: "new", name: "New WR", position: "WR", effectivePpg: 12, surplusPoints: 50, faabMarket: [30, 50] };
  const starters = [
    ["QB", 20], ["RB", 15], ["RB", 14], ["WR", 16], ["WR", 13], ["TE", 10], ["WR", 11], ["K", 8], ["DEF", 7]
  ].map(([position, pace], index) => ({ sleeperId: `s${index}`, name: `s${index}`, position, pace }));
  const bench = [
    { sleeperId: "valuable", name: "Valuable bench RB", position: "RB", pace: 10 },
    { sleeperId: "cut", name: "Likely cut WR", position: "WR", pace: 8 }
  ];
  const paceOf = player => player.pace ?? player.effectivePpg;
  const fit = evaluateRosterFit({
    marketRow: candidate,
    myPlayers: [...starters, ...bench],
    paceOf,
    week: 4,
    faabRemaining: 100,
    protectedIds: new Set(starters.map(player => player.sleeperId)),
    replacementByPosition: { QB: 15, RB: 7, WR: 7, TE: 7, K: 7, DEF: 6 }
  });

  assert.equal(fit.dropCandidate.sleeperId, "cut");
  assert.equal(fit.dropCostPerWeek, 0, "lineup loss is accounted for by the complete transaction, not charged twice");
  assert.equal(fit.gainPerWeek, 1);
  assert.equal(fit.netGainPerWeek, 1);
  assert.ok(fit.faabMaxForMe > 0);
});

test("drop cost preserves a high-usage buy-low stash instead of treating every below-replacement bench player as free", () => {
  const candidate = { sleeperId: "new", name: "New WR", position: "WR", effectivePpg: 12, surplusPoints: 50, faabMarket: [30, 50] };
  const starters = [["QB", 20], ["RB", 15], ["RB", 14], ["WR", 16], ["WR", 13], ["TE", 10], ["WR", 11], ["K", 8], ["DEF", 7]]
    .map(([position, pace], index) => ({ sleeperId: `s${index}`, name: `s${index}`, position, pace }));
  const highOption = { sleeperId: "high", name: "High-option stash", position: "WR", pace: 6, projectedPpg: 8, usageScore: 85, usageSignal: "BUY_LOW" };
  const lowOption = { sleeperId: "low", name: "Low-option stash", position: "WR", pace: 7, projectedPpg: 7, usageScore: 52 };
  const paceOf = player => player.pace ?? player.effectivePpg;
  const fit = evaluateRosterFit({ marketRow: candidate, myPlayers: [...starters, highOption, lowOption], paceOf, week: 4, faabRemaining: 100, protectedIds: new Set(starters.map(player => player.sleeperId)), replacementByPosition: { WR: 8 } });
  assert.equal(fit.dropCandidate.sleeperId, "low");
  assert.ok(fit.dropOptionValuePerWeek > 0);
  assert.ok(fit.dropCostPerWeek > 0, "even a below-replacement stash has non-zero option value");
});

test("a backup with a stale deep rank but ≥ 50 % of the snaps suggests an unconfirmed promotion (Gordon case)", () => {
  const starter = { id: "s", name: "Starter", position: "RB", injuryStatus: "IR", injuryBodyPart: "Knee - ACL", searchRank: 8 };
  const rival = { id: "r", position: "RB", searchRank: 150 };
  const gordon = { id: "g", position: "RB", searchRank: 466 };
  const signals = { last: { week: 3, snapShare: 0.84, opportunities: 20 }, prevSnapShare: 0.15, prevOpportunities: 2 };
  const event = detectEvents({ player: gordon, teammates: [starter, rival, gordon], signals });
  assert.ok(event.flags.includes("PROMOTION"));
  assert.equal(event.duration, "UNCERTAIN");
  assert.equal(event.share, 1);
});

test("an injured player with a projected return is never offered as a cut", () => {
  const myPlayers = [
    { sleeperId: "ir", name: "Star on IR", position: "WR", injuryStatus: "IR", rosPpg: 12.6 },
    { sleeperId: "gone", name: "Season over", position: "WR", injuryStatus: "IR", rosPpg: 0 },
    { sleeperId: "bench", name: "Bench WR", position: "WR", rosPpg: 4 }
  ];
  const fit = evaluateRosterFit({ marketRow: { sleeperId: "fa", name: "FA", position: "WR", surplusPoints: 10 }, myPlayers,
    paceOf: p => p.rosPpg ?? 0, week: 6, faabRemaining: 100 });
  assert.deepEqual(fit.cutExclusions, [{ playerId: "ir", name: "Star on IR", reason: "INJURED_RETURN_EXPECTED" }]);
  assert.ok(fit.dropCandidates.every(row => row.sleeperId !== "ir"));
  assert.equal(fit.comparedCutCount, 2);
});

test("an injured player worth less than every healthy cut is compared, not excluded (Coleman case)", () => {
  const myPlayers = [
    { sleeperId: "love", name: "Love", position: "RB", injuryStatus: "Out", rosPpg: 8.2 },
    { sleeperId: "coleman", name: "Coleman", position: "RB", injuryStatus: "IR", rosPpg: 3.2 },
    { sleeperId: "washington", name: "Washington", position: "RB", rosPpg: 5.2 },
    { sleeperId: "kamara", name: "Kamara", position: "RB", rosPpg: 6.2 }
  ];
  const fit = evaluateRosterFit({ marketRow: { sleeperId: "fa", name: "FA", position: "RB", surplusPoints: 10 }, myPlayers,
    paceOf: p => p.rosPpg ?? 0, week: 6, faabRemaining: 100 });
  assert.deepEqual(fit.cutExclusions, [{ playerId: "love", name: "Love", reason: "INJURED_RETURN_EXPECTED" }]);
  assert.ok(fit.dropCandidates.some(row => row.sleeperId === "coleman"));
  assert.equal(fit.comparedCutCount, 3);
});

test("a season-long add does not make cutting an organic riser free (Washington case)", () => {
  const riser = { sleeperId: "riser", name: "Riser", position: "RB", rosPpg: 4, emergingRole: { progression: "RISING", progressionSource: "ORGANIC", optionValuePerWeek: 2.5 } };
  const flat = { sleeperId: "flat", name: "Flat", position: "RB", rosPpg: 4.2, emergingRole: { progression: "STABLE", optionValuePerWeek: 0 } };
  const fit = evaluateRosterFit({ marketRow: { sleeperId: "fa", name: "FA", position: "RB", surplusPoints: 10, events: {} }, myPlayers: [riser, flat],
    paceOf: p => p.rosPpg ?? 6, week: 6, faabRemaining: 100 });
  assert.equal(fit.horizonBasis, "REST_OF_SEASON");
  assert.equal(fit.dropCandidate.sleeperId, "flat");
  const riserRow = fit.dropCandidates.find(row => row.sleeperId === "riser");
  assert.ok(riserRow.progressionSacrificeTotal > 0);
  assert.ok(riserRow.netGainTotal >= fit.dropCandidates.find(row => row.sleeperId === "flat").netGainTotal); // the gain itself is unchanged
});

test("week-14 qualification cut does not sacrifice a playoff starter on bye (Aubrey case, S14 2026)", () => {
  // Elite kicker on bye in week 14 (0 that week) but the better kicker for weeks 15–17.
  const candidate = { sleeperId: "rb", name: "Free RB", position: "RB", effectivePpg: 6, surplusPoints: 0 };
  const starters = [["QB", 20], ["RB", 14], ["RB", 11], ["WR", 13], ["WR", 12], ["TE", 9], ["RB", 10], ["K", 9], ["DEF", 8]]
    .map(([position, pace], index) => ({ sleeperId: `s${index}`, name: `s${index}`, position, pace }));
  const aubrey = { sleeperId: "aubrey", name: "Aubrey", position: "K", byeWeek: 14 };
  const wr = { sleeperId: "wr", name: "Bench WR", position: "WR", pace: 7, projectedPpg: 7, usageScore: 50 };
  const weekly = { aubrey: { 14: 0, 15: 11, 16: 11, 17: 11 }, wr: { 14: 7, 15: 7, 16: 7, 17: 7 } };
  const paceOf = player => player.pace ?? player.effectivePpg ?? 0;
  const weeklyPaceOf = (player, week) => weekly[player.sleeperId]?.[week] ?? paceOf(player);
  const base = { marketRow: candidate, myPlayers: [...starters, aubrey, wr], paceOf, weeklyPaceOf, week: 14, faabRemaining: 200,
    protectedIds: new Set(starters.map(player => player.sleeperId)), projectionCovered: () => true };
  const qualificationOnly = evaluateRosterFit(base);
  assert.equal(qualificationOnly.dropCandidate.sleeperId, "aubrey", "without the guard a week-14 bye looks free");
  const guarded = evaluateRosterFit({ ...base, playoffEndWeek: 17 });
  assert.equal(guarded.dropCandidate.sleeperId, "wr");
  const wrScenario = qualificationOnly.dropCandidates.find(row => row.sleeperId === "wr");
  assert.equal(guarded.netGainTotal, wrScenario.netGainTotal, "playoff loss only orders cuts, never changes a scenario's net gain");
  const aubreyRow = guarded.dropCandidates.find(row => row.sleeperId === "aubrey");
  assert.equal(aubreyRow.playoffCutGuard, "PLAYOFF_LOSS_CHARGED");
  assert.equal(aubreyRow.playoffCutLossTotal, 6, "11 − 9 per playoff week over three weeks");
  assert.equal(aubreyRow.regretRisk, "HIGH");
  // A missing playoff projection leaves the playoff loss unpriced, never 0.
  const unpriced = evaluateRosterFit({ ...base, playoffEndWeek: 17, projectionCovered: (player, week) => !(player.sleeperId === "aubrey" && week > 14) });
  assert.equal(unpriced.dropCandidates.find(row => row.sleeperId === "aubrey").playoffCutGuard, "UNPRICED");
});

test("acquisitionTiming: a gain first used after next week is deferrable, bench weeks counted (ADIN-20)", async () => {
  const { acquisitionTiming } = await import("../public/assets/waiver-model.js");
  const rows = [{ week: 11, delta: 0, slot: null }, { week: 12, delta: 0, slot: null }, { week: 13, delta: 7.5, slot: "TE" }];
  assert.deepEqual(acquisitionTiming(rows, 11), { status: "DEFERRABLE", firstUseWeek: 13, useWeeks: [13], benchWeeks: 2, deferrable: true, assumption: "LATER_AVAILABILITY_NOT_GUARANTEED" });
  assert.equal(acquisitionTiming([{ week: 11, delta: 0, slot: null }, { week: 12, delta: 3, slot: "FLEX" }], 11).status, "IMMEDIATE");
  assert.equal(acquisitionTiming([{ week: 11, delta: 0, slot: null }], 11).status, "NO_LINEUP_USE");
  assert.equal(acquisitionTiming([{ week: 11, delta: null, slot: null }], 11).status, "UNKNOWN", "missing data never reads as deferrable");
});

test("simultaneous byes are charged to the cut: the bench WR covering three byes is kept (Pat Bryant case, S12–13 2026)", () => {
  // Week 12 add, horizon to week 14. Tucker, Bech and Mitchell (two WR starters + the FLEX) are all on bye in week 13.
  const candidate = { sleeperId: "te2", name: "Free TE", position: "TE", effectivePpg: 5, surplusPoints: 0 };
  const core = [["QB", 20], ["RB", 14], ["RB", 11], ["TE", 9], ["K", 8], ["DEF", 7]].map(([position, pace], index) => ({ sleeperId: `c${index}`, name: `c${index}`, position, pace }));
  const byeWrs = ["tucker", "bech", "mitchell"].map(id => ({ sleeperId: id, name: id, position: "WR", pace: 11 }));
  const bryant = { sleeperId: "bryant", name: "Pat Bryant", position: "WR", pace: 6, usageScore: 40 };
  const rb3 = { sleeperId: "rb3", name: "RB3", position: "RB", pace: 5, usageScore: 40 };
  const paceOf = player => player.pace ?? player.effectivePpg ?? 0;
  const weeklyPaceOf = (player, week) => byeWrs.some(wr => wr.sleeperId === player.sleeperId) && week === 13 ? 0 : paceOf(player);
  const fit = evaluateRosterFit({ marketRow: candidate, myPlayers: [...core, ...byeWrs, bryant, rb3], paceOf, weeklyPaceOf, week: 12, endWeek: 14,
    faabRemaining: 200, protectedIds: new Set([...core, ...byeWrs].map(player => player.sleeperId)), projectionCovered: () => true });
  assert.equal(fit.dropCandidate.sleeperId, "rb3", "the bench RB costs 5 in week 13 (FLEX), Bryant 6");
  const bryantRow = fit.dropCandidates.find(row => row.sleeperId === "bryant");
  assert.ok(bryantRow.netGainTotal < fit.netGainTotal, "cutting Bryant leaves a week-13 WR slot to a worse fill");
});
