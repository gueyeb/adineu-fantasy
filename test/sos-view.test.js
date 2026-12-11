import test from "node:test";
import assert from "node:assert/strict";
import {
  buildSosSummaryCardModel,
  buildSosBarChartModel,
  buildSosRankTrendModel,
  buildOpponentTimelineModel,
  buildSosEvaluationViewModel
} from "../public/assets/sos-view.js";
import { renderSosEvaluation } from "../public/assets/sos-explorer.js";

test("Lot D: summary card and bar model respect units, unavailable teams, and never prescribe ADD/START", () => {
  const response = {
    rankedTeams: 31,
    leagueAverage: 32.4,
    teams: [
      { team: "KC", rank: 1, sosScore: 38.2, difficulty: "FAVORABLE", coverageStatus: "COMPLETE", coveredGames: 4, gamesInWindow: 4, coveragePct: 100 },
      { team: "BUF", rank: 16, sosScore: 32.1, difficulty: "NEUTRAL", coverageStatus: "PARTIAL", coveredGames: 2, gamesInWindow: 4, coveragePct: 50 },
      { team: "NYJ", rank: null, sosScore: null, difficulty: null, coverageStatus: "UNAVAILABLE", coveredGames: 0, gamesInWindow: 4, coveragePct: 0 }
    ]
  };

  const summary = buildSosSummaryCardModel(response, response.teams, { selectedTeam: "BUF", position: "WR" });
  assert.equal(summary.team, "BUF");
  assert.equal(summary.rank, 16);
  assert.match(summary.sentence, /WR PPR collectifs concédés/);
  assert.match(summary.sentence, /partielle/i);
  assert.doesNotMatch(summary.sentence, /\b(ADD|START)\b/);

  const unavailSummary = buildSosSummaryCardModel(response, response.teams, { selectedTeam: "NYJ", position: "RB" });
  assert.equal(unavailSummary.sosScore, null);
  assert.match(unavailSummary.sentence, /indisponible/i);

  const bars = buildSosBarChartModel(response, response.teams, { selectedTeam: "KC" });
  assert.equal(bars.rows[0].selected, true);
  assert.ok(bars.rows[0].barPct > 0 && bars.rows[0].barPct <= 100);
  // Unavailable row gets NO misleading bar
  assert.equal(bars.rows[2].barPct, null);
  assert.ok(bars.leagueAveragePct > 0);
});

test("Lot D: rank trend splits segments on gaps and filters incompatible methods/future snapshots", () => {
  const response = {
    methodologyVersion: "wr-sos-v2",
    asOf: "2026-11-15T12:00:00Z",
    window: { horizon: "FANTASY_ROS" }
  };
  const trends = [
    { week: 8, asOf: "2026-10-25T12:00:00Z", methodologyVersion: "wr-sos-v2", horizon: "FANTASY_ROS", teams: [{ team: "KC", rank: 5, sosScore: 35.1 }] },
    { week: 9, asOf: "2026-11-01T12:00:00Z", methodologyVersion: "wr-sos-v2", horizon: "FANTASY_ROS", teams: [{ team: "KC", rank: 3, sosScore: 36.4 }] },
    { week: 10, asOf: "2026-11-08T12:00:00Z", methodologyVersion: "wr-sos-v2", horizon: "FANTASY_ROS", teams: [{ team: "KC", rank: null, sosScore: null }] },
    { week: 11, asOf: "2026-11-15T12:00:00Z", methodologyVersion: "wr-sos-v2", horizon: "FANTASY_ROS", teams: [{ team: "KC", rank: 1, sosScore: 38.2 }] },
    // Incompatible methodology & future snapshot must be ignored
    { week: 12, asOf: "2026-11-22T12:00:00Z", methodologyVersion: "wr-sos-v2", horizon: "FANTASY_ROS", teams: [{ team: "KC", rank: 2, sosScore: 37.0 }] },
    { week: 9, asOf: "2026-11-01T12:00:00Z", methodologyVersion: "wr-sos-v1", horizon: "FANTASY_ROS", teams: [{ team: "KC", rank: 20, sosScore: 28.0 }] }
  ];

  const model = buildSosRankTrendModel(trends, response, "KC");
  assert.equal(model.points.length, 4);
  assert.equal(model.segments.length, 2); // gap at week 10 breaks the line into 2 segments!
  assert.deepEqual(model.segments[0].map(p => p.week), [8, 9]);
  assert.deepEqual(model.segments[1].map(p => p.week), [11]);
  assert.equal(model.hasLine, true);
});

test("Lot D: opponent timeline merges games and byes chronologically with explicit status badges", () => {
  const team = {
    opponents: [
      { week: 14, opponent: "BUF", adjustedDifficulty: 36.4, opponentWrPprAllowed: 37.1, opponentWrGames: 12, status: "COVERED" },
      { week: 12, opponent: "NYJ", adjustedDifficulty: null, opponentWrPprAllowed: null, opponentWrGames: 0, status: "UNAVAILABLE" }
    ],
    byeWeeks: [13]
  };
  const timeline = buildOpponentTimelineModel(team, { position: "WR" });
  assert.deepEqual(timeline.map(item => [item.week, item.statusLabel]), [
    [12, "Manquant"],
    [13, "Bye"],
    [14, "Couvert"]
  ]);
});

test("Lot D2: evaluation model keeps global KPIs distinct from filtered rows, handles zero error, and labels exclusions", () => {
  const evaluation = {
    sample: 2,
    total: 3,
    mae: 1.5,
    spearman: 0.62,
    classificationAccuracy: 0.5,
    reliability: "INSUFFICIENT_SAMPLE",
    exclusions: { BYE_WEEK: 1, MISSING_ACTUAL: 2, ZERO_COUNT: 0 },
    rows: [
      { targetWeek: 10, offensiveTeam: "KC", defense: "BUF", predictedAllowedPpr: 34.0, actualAllowedPpr: 34.0, absoluteError: 0 },
      { targetWeek: 11, offensiveTeam: "KC", defense: "NYJ", predictedAllowedPpr: 30.0, actualAllowedPpr: 33.0, absoluteError: 3.0 },
      { targetWeek: 11, offensiveTeam: "DAL", defense: "PHI", predictedAllowedPpr: 32.0, actualAllowedPpr: null, absoluteError: null, reason: "MISSING_ACTUAL" }
    ]
  };

  const full = buildSosEvaluationViewModel(evaluation);
  assert.equal(full.insufficientSample, true);
  assert.equal(full.totalExcluded, 3);
  assert.equal(full.exclusions.length, 2); // zero-count excluded
  assert.match(full.exclusions[0].label, /BYE/);
  assert.equal(full.points[0].absoluteError, 0); // zero error preserved as 0, never null
  assert.equal(full.points[0].signedDiff, 0);
  assert.equal(full.points[2].comparable, false);
  assert.match(full.points[2].reasonLabel, /manquant/i);

  const filtered = buildSosEvaluationViewModel(evaluation, { teamFilter: "KC", weekFilter: 10 });
  assert.equal(filtered.isFiltered, true);
  assert.equal(filtered.globalSample, 2); // global KPI unchanged
  assert.equal(filtered.filteredTotal, 1); // filtered scope distinct
  assert.equal(filtered.filteredComparable, 1);

  const html = renderSosEvaluation(evaluation, { position: "WR", teamFilter: "KC" });
  assert.match(html, /Périmètre global · un seul snapshot \(2 observations \/ 3\)/);
  assert.match(html, /Sous-ensemble filtré : 2 lignes \(2 comparables\)/);
  assert.match(html, /Échantillon insuffisant/);
  assert.match(html, /Semaine de repos \(BYE\)/);
  assert.match(html, /0 \(exact\)/);
  assert.doesNotMatch(html, /"BYE_WEEK":1/); // no raw JSON exclusions dump!
});
