import test from "node:test";
import assert from "node:assert/strict";
import {
  buildPowerSectionModel,
  buildRaceSectionModel,
  buildProbabilitySectionModel,
  buildPowerSynthesis
} from "../public/assets/power-view.js";

test("power view models preserve locked state under 2 completed weeks", () => {
  const power = buildPowerSectionModel({ ready: false, reason: "insufficient_weeks", rankings: [] });
  const race = buildRaceSectionModel({ ready: false, playoffSpots: 8, standings: [] });
  const prob = buildProbabilitySectionModel(null);
  assert.equal(power.ready, false);
  assert.equal(race.ready, false);
  assert.equal(prob.ready, false);
  const synth = buildPowerSynthesis({ powerModel: power, raceModel: race, probModel: prob });
  assert.match(synth.text, /deux semaines régulières complètes/);
});

test("power, race and simulation stay strictly separate and handle unavailable simulation gracefully", () => {
  const powerResult = {
    ready: true,
    completedWeeks: [1, 2, 3],
    rankings: [
      { rank: 1, manager: "Saitaamaa22", team: "Saitaamaa", powerScore: 91.4, wins: 3, losses: 0, ties: 0, pointsPerGame: 138.2, recentMargin: 24.5 },
      { rank: 1, manager: "t0z", team: "Boukki", powerScore: 91.4, wins: 3, losses: 0, ties: 0, pointsPerGame: 138.2, recentMargin: 24.5 }
    ]
  };
  const raceResult = {
    ready: true,
    playoffSpots: 8,
    teamCount: 12,
    standings: [
      { seed: 1, manager: "Saitaamaa22", team: "Saitaamaa", wins: 3, losses: 0, ties: 0, pointsFor: 414.6, gamesBack: 0, inPlayoffs: true },
      { seed: 9, manager: "t0z", team: "Boukki", wins: 1, losses: 2, ties: 0, pointsFor: 310.0, gamesBack: 1, inPlayoffs: false }
    ]
  };

  const powerModel = buildPowerSectionModel(powerResult);
  const raceModel = buildRaceSectionModel(raceResult);
  const probUnavailable = buildProbabilitySectionModel(null);

  // Ties preserved in power rankings
  assert.equal(powerModel.rows[0].rank, 1);
  assert.equal(powerModel.rows[1].rank, 1);
  // Wording uses "Dans les huit aujourd'hui" / "Hors des huit aujourd'hui" (never clinched)
  assert.equal(raceModel.rows[0].statusLabel, "Dans les huit aujourd’hui");
  assert.equal(raceModel.rows[1].statusLabel, "Hors des huit aujourd’hui");
  assert.equal(probUnavailable.ready, false);

  // Arithmetic race works even when simulation is unavailable
  const synth = buildPowerSynthesis({ powerModel, raceModel, probModel: probUnavailable, focusManagerKey: "t0z" });
  assert.match(synth.text, /Boukki/);
  assert.match(synth.text, /hors des huit aujourd’hui/);
  assert.match(synth.text, /simulation de qualification étant séparément indisponible/);

  // With simulation ready, separate 0-100% scale is surfaced clearly
  const probReady = buildProbabilitySectionModel({
    ready: true,
    simulations: 5000,
    seed: 1,
    modelDate: "2026-12-10T00:00:00Z",
    probabilities: [
      { manager: "t0z", currentRecord: { wins: 1, losses: 2, ties: 0 }, probability: 0.34, projectedRecord: { wins: 6.4, losses: 7.6, ties: 0 }, coveragePct: 92 }
    ]
  }, new Map([["t0z", "Boukki"]]));
  assert.equal(probReady.ready, true);
  assert.equal(probReady.rows[0].probabilityPct, 34);
  const synthReady = buildPowerSynthesis({ powerModel, raceModel, probModel: probReady, focusManagerKey: "t0z" });
  assert.match(synthReady.text, /34 % estimés en simulation Adineu/);
});

test("E2: half-game deficit uses French comma and missing powerScore or probability renders n/d (never 0)", () => {
  const powerModel = buildPowerSectionModel({
    ready: true,
    completedWeeks: [1, 2, 3],
    rankings: [
      { rank: 10, manager: "t0z", team: "Boukki", powerScore: null, wins: 1, losses: 2, ties: 0, pointsPerGame: 110.2, recentMargin: -5.4 }
    ]
  });
  assert.equal(powerModel.rows[0].powerScore, null);
  assert.equal(powerModel.rows[0].powerScoreLabel, "n/d");
  assert.equal(powerModel.rows[0].barPct, null);

  const raceModel = buildRaceSectionModel({
    ready: true,
    playoffSpots: 8,
    teamCount: 12,
    standings: [
      { seed: 10, manager: "t0z", team: "Boukki", wins: 1, losses: 2, ties: 0, pointsFor: 330.6, gamesBack: 1.5, inPlayoffs: false }
    ]
  });

  const probModel = buildProbabilitySectionModel({
    ready: true,
    simulations: 5000,
    seed: 1,
    modelDate: "2026-12-10T00:00:00Z",
    probabilities: [
      { manager: "t0z", currentRecord: { wins: 1, losses: 2, ties: 0 }, probability: null, projectedRecord: { wins: 5.5, losses: 8.5, ties: 0 }, coveragePct: null }
    ]
  }, new Map([["t0z", "Boukki"]]));

  assert.equal(probModel.rows[0].probabilityPct, null);
  assert.equal(probModel.rows[0].probabilityLabel, "n/d");

  const synth = buildPowerSynthesis({ powerModel, raceModel, probModel, focusManagerKey: "t0z" });
  assert.match(synth.text, /1,5 match de retard/);
  assert.doesNotMatch(synth.text, /1\.5/);
  assert.match(synth.text, /\(n\/d\)/);
  assert.match(synth.text, /probabilité simulée n\/d/);
  assert.doesNotMatch(synth.text, /0 %/);
});
