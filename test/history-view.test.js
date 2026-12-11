import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  listArchiveManagers,
  pickDefaultHistoryManager,
  formatYearRanges,
  buildManagerAnnualPathModel,
  buildTradeChartsModel
} from "../public/assets/history-view.js";
import { buildTradeRanking, buildTradeRecords } from "../public/assets/trade-ledger.js";

const yahooHistory = JSON.parse(readFileSync(new URL("../public/data/yahoo-history.json", import.meta.url), "utf8"));
const yahooTrades = JSON.parse(readFileSync(new URL("../public/data/yahoo-trades.json", import.meta.url), "utf8"));

test("listArchiveManagers returns all 15 confirmed managers alphabetically", () => {
  const managers = listArchiveManagers(yahooHistory);
  assert.equal(managers.length, 15);
  assert.equal(managers[0], "Abdoulaye");
  assert.equal(managers.at(-1), "Tamsir");
});

test("pickDefaultHistoryManager matches saved manager or team name and falls back to latest champion", () => {
  assert.equal(pickDefaultHistoryManager(yahooHistory, { manager: "Birama", team: "The Bad Man" }), "Birama");
  assert.equal(pickDefaultHistoryManager(yahooHistory, { team: "El Fenomeno" }), "Birama");
  assert.equal(pickDefaultHistoryManager(yahooHistory, { team: "Unknown Team" }), "Tamsir");
  assert.equal(pickDefaultHistoryManager(yahooHistory, null), "Tamsir");
});

test("formatYearRanges formats single years and contiguous intervals cleanly", () => {
  assert.equal(formatYearRanges([]), "");
  assert.equal(formatYearRanges([2019]), "2019");
  assert.equal(formatYearRanges([2019, 2022, 2023, 2024, 2025]), "2019 et 2022–2025");
  assert.equal(formatYearRanges([2019, 2021, 2024]), "2019, 2021 et 2024");
});

test("buildManagerAnnualPathModel preserves Birama's 7 seasons and exact archive values", () => {
  const model = buildManagerAnnualPathModel(yahooHistory, "Birama");
  assert.equal(model.manager, "Birama");
  assert.deepEqual(model.years, [2019, 2020, 2021, 2022, 2023, 2024, 2025]);
  assert.equal(model.seasonsPlayed, 7);
  assert.deepEqual(model.absentYears, []);
  assert.equal(model.segments.length, 1);
  assert.equal(model.segments[0].length, 7);
  assert.equal(model.titles, 2);
  assert.deepEqual(model.bestYears, [2022, 2024]);
  assert.equal(model.bestRank, 1);
  assert.equal(model.maxRank, 14);

  const y2019 = model.points.find(p => p.year === 2019);
  assert.equal(y2019.team, "El Fenomeno");
  assert.equal(y2019.rank, 8);
  assert.equal(y2019.wins, 7);
  assert.equal(y2019.losses, 7);
  assert.equal(y2019.pf, 1815.7);

  const y2020 = model.points.find(p => p.year === 2020);
  assert.equal(y2020.team, "Ethan Hunt");
  assert.equal(y2020.rank, 11);
  assert.equal(y2020.teamCount, 14);
});

test("buildManagerAnnualPathModel breaks segments cleanly on absences and never invents points", () => {
  const erwan = buildManagerAnnualPathModel(yahooHistory, "Erwan");
  assert.equal(erwan.seasonsPlayed, 2);
  assert.deepEqual(erwan.absentYears, [2019, 2022, 2023, 2024, 2025]);
  assert.equal(erwan.segments.length, 1);
  assert.deepEqual(erwan.segments[0].map(p => p.year), [2020, 2021]);
  assert.equal(erwan.points.find(p => p.year === 2019).present, false);
  assert.equal(erwan.points.find(p => p.year === 2019).rank, null);
  assert.match(erwan.synthesis, /absent en 2019 et 2022–2025/);

  // Synthetic middle-gap test: present in 2019 and 2021–2022, absent in 2020 -> 2 separate segments
  const synthetic = {
    seasons: yahooHistory.seasons.filter(s => s.year <= 2022),
    managerHistory: [
      {
        manager: "TestGap",
        seasons: {
          "2019": "Binaries",
          "2021": "Binaries",
          "2022": "Binaries"
        }
      }
    ]
  };
  const gapped = buildManagerAnnualPathModel(synthetic, "TestGap");
  assert.equal(gapped.segments.length, 2);
  assert.deepEqual(gapped.segments[0].map(p => p.year), [2019]);
  assert.deepEqual(gapped.segments[1].map(p => p.year), [2021, 2022]);
  assert.deepEqual(gapped.absentYears, [2020]);
});

test("buildTradeChartsModel separates seasonal trade volume from retrospective Yahoo net value", () => {
  const seasonsPlayed = new Map(yahooHistory.managerHistory.map(e => [e.manager, Object.keys(e.seasons).length]));
  const liveSeason = { year: 2026, trades: [{ date: "2026-10-01", sides: [{ manager: "Birama" }, { manager: "Tamsir" }] }] };
  const ranking = buildTradeRanking([...yahooTrades.seasons, liveSeason], { seasonsPlayed });
  const records = buildTradeRecords(yahooTrades.seasons);

  const charts = buildTradeChartsModel(ranking, records, { liveYear: 2026, extractedAt: yahooTrades.extractedAt });

  // Volume includes 2019–2026 (live year flagged separately)
  assert.equal(charts.volume.period, "2019–2026");
  assert.equal(charts.volume.unit, "trades");
  assert.equal(charts.volume.totalTrades, yahooTrades.totalTrades + 1);
  assert.equal(charts.volume.bars.find(b => b.year === 2026).isLive, true);
  assert.equal(charts.volume.bars.find(b => b.year === 2025).isLive, false);
  assert.ok(charts.volume.bars.every(b => b.widthPct >= 0 && b.widthPct <= 100));

  // Retrospective net value stays strictly on Yahoo 2019–2025 judged trades
  assert.equal(charts.netValue.period, "2019–2025 (Yahoo jugés)");
  assert.equal(charts.netValue.unit, "pts au-dessus du remplaçant");
  assert.equal(charts.netValue.rows.length, records.length);

  // Exact match with buildTradeRecords values (no rewritten values)
  const recordByManager = new Map(records.map(r => [r.manager, r]));
  for (const row of charts.netValue.rows) {
    assert.equal(row.net, recordByManager.get(row.manager).net);
    assert.equal(row.won, recordByManager.get(row.manager).won);
    assert.equal(row.lost, recordByManager.get(row.manager).lost);
    assert.equal(row.even, recordByManager.get(row.manager).even);
  }
});

test("buildTradeChartsModel preserves ties in busiest seasons and net value ranks, and distinguishes zero", () => {
  const ranking = {
    years: [2024, 2025],
    totalTrades: 6,
    seasonTotals: [{ year: 2024, trades: 3 }, { year: 2025, trades: 3 }],
    busiestSeason: { year: 2024, trades: 3 },
    managers: [{ manager: "Alpha" }, { manager: "Beta" }, { manager: "Gamma" }, { manager: "Delta" }]
  };
  const records = [
    { manager: "Alpha", won: 2, lost: 1, even: 0, net: 40 },
    { manager: "Beta", won: 1, lost: 0, even: 0, net: 40 },
    { manager: "Gamma", won: 0, lost: 0, even: 1, net: 0 }
  ];
  const charts = buildTradeChartsModel(ranking, records);

  assert.deepEqual(charts.volume.busiestYears, [2024, 2025]);
  assert.match(charts.volume.synthesis, /pic ex aequo en 2024 et 2025/);

  assert.equal(charts.netValue.rows[0].rank, 1);
  assert.equal(charts.netValue.rows[1].rank, 1);
  assert.equal(charts.netValue.rows[2].rank, 3);
  assert.equal(charts.netValue.rows[2].sign, "zero");
  assert.equal(charts.netValue.rows[2].widthPct, 0);
  assert.deepEqual(charts.netValue.unjudgedManagers, ["Delta"]);
});
