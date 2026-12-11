import test from "node:test";
import assert from "node:assert/strict";
import { buildStandingsViewModel, buildRankChartModel } from "../public/assets/standings-view.js";

test("standings view model separates live observations from Adineu estimates and preserves ties", () => {
  const rows = [
    { live_rank: 1, team_name: "Saitaamaa", owner_name: "Saitaamaa22", wins: 11, losses: 2, ties: 0, points_for: 1757.14, points_against: 1444.62 },
    { live_rank: 1, team_name: "Estocade", owner_name: "Bamba", wins: 11, losses: 2, ties: 0, points_for: 1757.14, points_against: 1500.00 },
    { live_rank: 9, team_name: "Boukki", owner_name: "t0z", wins: 6, losses: 7, ties: 0, points_for: 1380.10, points_against: 1490.00 }
  ];
  const extras = {
    luck: new Map([["Saitaamaa22", 2.1], ["t0z", -1.4]]),
    odds: new Map([["Saitaamaa22", 1.0], ["t0z", 0.12]]),
    projectedRecords: new Map([["Saitaamaa22", { wins: 11.7, losses: 2.3, ties: 0 }]])
  };
  const history = {
    weeks: [1, 2, 3],
    series: [{ manager: "Saitaamaa22", ranks: [3, 1, 1] }, { manager: "t0z", ranks: [8, 9, 9] }]
  };

  const vm = buildStandingsViewModel(rows, { isLive: true, seasonYear: 2026, extras, history, oddsStatus: "ready" });
  assert.equal(vm.items.length, 3);
  assert.equal(vm.items[0].rank, 1);
  assert.equal(vm.items[1].rank, 1); // tie preserved
  assert.equal(vm.items[0].inTopEight, true);
  assert.equal(vm.items[2].inTopEight, false);
  assert.match(vm.items[0].summary, /dans les huit aujourd’hui/i);
  assert.match(vm.items[0].summary, /100 % estimés Adineu/);
  assert.doesNotMatch(vm.items[0].summary, /qualifié d’office/i);
  assert.match(vm.items[2].summary, /hors des huit aujourd’hui/i);
  assert.equal(vm.items[1].luck, null); // missing stays null, never 0
  assert.equal(vm.items[1].odds, null);
  assert.deepEqual(vm.items[0].weeklyRanks, [{ week: 1, rank: 3 }, { week: 2, rank: 1 }, { week: 3, rank: 1 }]);
});

test("standings view model handles Yahoo archives without live estimates", () => {
  const rows = [
    { rank: 1, team: "Flemme", manager: "Tamsir", wins: 10, losses: 4, ties: 0, pf: 1710.5, pa: 1528.1 },
    { rank: 2, team: "Boukki", manager: "Babacar", wins: 9, losses: 5, ties: 0, pf: 1620.0, pa: 1510.0 }
  ];
  const vm = buildStandingsViewModel(rows, { isLive: false, seasonYear: 2025 });
  assert.equal(vm.items[0].isChampion, true);
  assert.equal(vm.items[0].luck, null);
  assert.equal(vm.items[0].odds, null);
  assert.equal(vm.items[0].inTopEight, null);
  assert.match(vm.items[0].summary, /champion 2025/);
  assert.match(vm.items[0].summary, /archive Yahoo/);
});

test("rank chart model locks under 2 weeks and assigns distinct non-color markers and selection state", () => {
  assert.equal(buildRankChartModel({ weeks: [1], series: [{ manager: "t0z", ranks: [4] }] }).ready, false);

  const history = {
    weeks: [1, 2, 3],
    series: [
      { manager: "Saitaamaa22", ranks: [3, 1, 1] },
      { manager: "t0z", ranks: [7, 8, 9] },
      { manager: "Bamba", ranks: [2, 3, 2] },
      { manager: "Shiro00", ranks: [5, 4, 4] }
    ]
  };
  const model = buildRankChartModel(history, "t0z");
  assert.equal(model.ready, true);
  assert.equal(model.hasSelection, true);
  assert.equal(model.selectedManager, "t0z");
  assert.equal(model.series[1].selected, true);
  assert.equal(model.series[0].dimmed, true);
  // First 4 series get 4 distinct non-color markers
  assert.equal(new Set(model.series.map(s => s.marker)).size, 4);
  assert.match(model.series[1].textSummary, /S1 7e → S2 8e → S3 9e/);
});
