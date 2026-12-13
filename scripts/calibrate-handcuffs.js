#!/usr/bin/env node
/**
 * Handcuff Finder calibration (docs/prd-handcuff-finder.md). For every NFL team-week 2021–2025 where the
 * team's RB1 (most RB opportunities over the previous three team games, at least two played) did not play,
 * measures how much of his opportunities (carries + targets) each other RB absorbed, by role class read from
 * those same three games (classifyBackfield in public/assets/handcuff-finder.js). Fits on 2021–2023, then
 * checks 2024–2025 out of sample against the naive "current rate" estimate. Writes
 * public/data/handcuff-calibration.json. Data: nflverse weekly player stats (team, carries, targets, PPR
 * points), cached in .cache/backtest/nflverse-stats-SEASON.csv (downloaded on first run).
 */
import { readFile, writeFile } from "node:fs/promises";
import { parseNflverseCsv } from "./nflverse-player-stats.js";
import { classifyBackfield, conditionalWeekly, HANDCUFF_WINDOW } from "../public/assets/handcuff-finder.js";

const CACHE = new URL("../.cache/backtest/", import.meta.url);
const OUT = new URL("../public/data/handcuff-calibration.json", import.meta.url);
const FIT_SEASONS = [2021, 2022, 2023];
const TEST_SEASONS = [2024, 2025];
const round = (value, digits = 3) => Math.round(value * 10 ** digits) / 10 ** digits;
const median = values => { const s = [...values].sort((a, b) => a - b); return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : null; };
const mean = values => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : null);

async function seasonEvents(season) {
  const rows = parseNflverseCsv(await readFile(new URL(`nflverse-stats-${season}.csv`, CACHE), "utf8"));
  // games[team][week] = Map(playerId -> { opps, points }) for RBs with at least one carry or target that week.
  const games = new Map();
  for (const row of rows) {
    if (row.season_type !== "REG" || row.position !== "RB" || !row.team) continue;
    const opps = Number(row.carries || 0) + Number(row.targets || 0);
    if (opps <= 0) continue;
    const week = Number(row.week);
    if (!games.has(row.team)) games.set(row.team, new Map());
    const byWeek = games.get(row.team);
    if (!byWeek.has(week)) byWeek.set(week, new Map());
    byWeek.get(week).set(row.player_id, { opps, points: Number(row.fantasy_points_ppr || 0) });
  }
  const events = [];
  for (const [team, byWeek] of games) {
    const weeks = [...byWeek.keys()].sort((a, b) => a - b);
    for (let i = HANDCUFF_WINDOW; i < weeks.length; i++) {
      const window = weeks.slice(i - HANDCUFF_WINDOW, i).map(week => byWeek.get(week));
      const totals = new Map();
      for (const game of window) for (const [id, row] of game) {
        const t = totals.get(id) || { id, opps: 0, points: 0, games: 0 };
        t.opps += row.opps; t.points += row.points; t.games += 1; totals.set(id, t);
      }
      const backfield = classifyBackfield([...totals.values()].map(t => ({ id: t.id, oppsPerGame: t.opps / HANDCUFF_WINDOW, games: t.games,
        pointsPerOpp: t.opps ? t.points / t.opps : null })));
      if (!backfield) continue;
      const current = byWeek.get(weeks[i]);
      if (current.has(backfield.rb1.id)) continue; // RB1 played: not an absence.
      for (const backup of backfield.backups) {
        const now = current.get(backup.id);
        events.push({ season, team, week: weeks[i], role: backup.role, rb1Opps: backfield.rb1.oppsPerGame, baseOpps: backup.oppsPerGame,
          basePpo: backup.pointsPerOpp, opps: now?.opps ?? 0, points: now?.points ?? 0, played: Boolean(now),
          absorbed: ((now?.opps ?? 0) - backup.oppsPerGame) / backfield.rb1.oppsPerGame });
      }
    }
  }
  return events;
}

function fit(events) {
  const byRole = {};
  for (const role of ["SUCCESSOR", "COMMITTEE", "RB3"]) {
    const rows = events.filter(e => e.role === role);
    byRole[role] = { samples: rows.length, absorbedMedian: round(median(rows.map(e => e.absorbed))), absorbedMean: round(mean(rows.map(e => e.absorbed))),
      playedRate: round(mean(rows.map(e => (e.played ? 1 : 0)))) };
  }
  const withPpo = events.filter(e => e.played && e.opps > 0);
  const leaguePpo = round(withPpo.reduce((s, e) => s + e.points, 0) / withPpo.reduce((s, e) => s + e.opps, 0));
  return { byRole, leaguePpo };
}

function evaluate(events, model) {
  const rows = events.map(e => {
    const predicted = conditionalWeekly({ oppsPerGame: e.baseOpps, pointsPerOpp: e.basePpo, role: e.role }, { oppsPerGame: e.rb1Opps }, model);
    const naive = e.baseOpps * (e.basePpo ?? model.leaguePpo);
    return { role: e.role, actual: e.points, predicted: predicted.weekly, naive };
  });
  const out = {};
  for (const role of ["SUCCESSOR", "COMMITTEE", "RB3", "ALL"]) {
    const r = role === "ALL" ? rows : rows.filter(row => row.role === role);
    out[role] = { samples: r.length, maeModel: round(mean(r.map(x => Math.abs(x.actual - x.predicted))), 2), maeCurrentRate: round(mean(r.map(x => Math.abs(x.actual - x.naive))), 2),
      biasModel: round(mean(r.map(x => x.predicted - x.actual)), 2), biasCurrentRate: round(mean(r.map(x => x.naive - x.actual)), 2) };
  }
  return out;
}

const all = [];
for (const season of [...FIT_SEASONS, ...TEST_SEASONS]) all.push(...await seasonEvents(season));
const fitModel = fit(all.filter(e => FIT_SEASONS.includes(e.season)));
const outOfSample = evaluate(all.filter(e => TEST_SEASONS.includes(e.season)), fitModel);
const finalModel = fit(all);
const result = { generatedAt: new Date().toISOString(), seasons: [...FIT_SEASONS, ...TEST_SEASONS], window: HANDCUFF_WINDOW,
  basis: "RB1_ABSENCE_OPPORTUNITY_TRANSFER", ...finalModel, validation: { fitSeasons: FIT_SEASONS, testSeasons: TEST_SEASONS, fit: fitModel, outOfSample } };
if (!process.argv.includes("--dry-run")) await writeFile(OUT, `${JSON.stringify(result, null, 2)}\n`);
console.log(JSON.stringify({ byRole: result.byRole, leaguePpo: result.leaguePpo, outOfSample }, null, 2));
