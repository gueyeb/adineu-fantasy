import test from "node:test";
import assert from "node:assert/strict";
import { buildPlayoffReport, playoffSchedule, seasonPhase } from "../public/assets/playoff-bracket.js";
import { renderFinalStandings, renderPlayoffBracket, renderSeasonBanner, renderSeasonRecap } from "../public/assets/playoff-view.js";

// 6 teams, 2 regular weeks, 4-team winners bracket over 2 weeks (S3 semis, S4 final + 3rd place), 2-team consolation.
const ids = [1, 2, 3, 4, 5, 6];
const league = { season: "2026", status: "in_season", total_rosters: 6, scoring_settings: { rec: 1 },
  settings: { start_week: 1, playoff_week_start: 3, playoff_teams: 4, playoff_round_type: 0, playoff_seed_type: 0 } };
const rosters = ids.map(id => ({ roster_id: id, owner_id: `private${id}` }));
const users = ids.map(id => ({ user_id: `private${id}`, display_name: `Manager${id}`, metadata: { team_name: `Team ${id}` } }));
const row = (id, matchup, points) => ({ roster_id: id, matchup_id: matchup, points, custom_points: null, starters: [], players: [], players_points: {} });
// Week 1: 1>2, 3>4, 5>6. Week 2: 1>3, 2>5, 4>6. Records: 1 2-0, 2 1-1, 3 1-1, 4 1-1, 5 1-1, 6 0-2.
const history = [
  { week: 1, rows: [row(1, 1, 120), row(2, 1, 100), row(3, 2, 110), row(4, 2, 90), row(5, 3, 95), row(6, 3, 80)] },
  { week: 2, rows: [row(1, 1, 130), row(3, 1, 105), row(2, 2, 99), row(5, 2, 98), row(4, 3, 105), row(6, 3, 70)] }
];
const winners = () => [
  { m: 1, r: 1, t1: 1, t2: 4, w: null, l: null }, { m: 2, r: 1, t1: 3, t2: 2, w: null, l: null },
  { m: 3, r: 2, p: 1, t1: null, t2: null, t1_from: { w: 1 }, t2_from: { w: 2 }, w: null, l: null },
  { m: 4, r: 2, p: 3, t1: null, t2: null, t1_from: { l: 1 }, t2_from: { l: 2 }, w: null, l: null }
];
const losers = () => [{ m: 1, r: 1, p: 1, t1: 5, t2: 6, w: null, l: null }];

test("schedule and phase follow Sleeper settings, never the calendar", () => {
  const schedule = playoffSchedule(league, winners());
  assert.deepEqual(schedule, { startWeek: 3, lastRegularWeek: 2, lastWeek: 4, rounds: 2 });
  const state = week => ({ season: "2026", season_type: "regular", week });
  assert.equal(seasonPhase({ league, state: state(2), week: 2, schedule }), "REGULAR");
  assert.equal(seasonPhase({ league, state: state(3), week: 3, schedule }), "PLAYOFFS");
  assert.equal(seasonPhase({ league, state: state(5), week: 5, schedule }), "COMPLETE");
  assert.equal(seasonPhase({ league: { ...league, status: "complete" }, state: { season: "2027", season_type: "pre" }, week: 1, schedule }), "COMPLETE");
  assert.equal(seasonPhase({ league, state: state(3), week: 3, schedule: null }), "OUTSIDE", "no bracket, no playoff view");
  assert.equal(playoffSchedule({ ...league, settings: { ...league.settings, playoff_round_type: 1 } }, winners()), null, "two-week rounds unsupported");
});

test("playoff week: final standings, seeds, live bracket games and a team's season path", () => {
  const currentRows = [row(1, 1, 60), row(4, 1, 40), row(3, 2, 0), row(2, 2, 0), row(5, 3, 30), row(6, 3, 20)];
  const report = buildPlayoffReport({ league, phase: "PLAYOFFS", week: 3, schedule: playoffSchedule(league, winners()), winners: winners(), losers: losers(), rosters, users, history, currentRows, asOf: "2026-12-14T18:00:00Z" });
  assert.deepEqual(report.standings.rows.map(r => r.rosterId), [1, 3, 2, 4, 5, 6], "wins then points for");
  assert.equal(report.standings.rows[0].pointsAgainst, 205);
  assert.deepEqual(report.standings.rows.map(r => r.qualified), [true, true, true, true, false, false]);
  const semi = report.bracket.winners.find(g => g.id === "W1");
  assert.equal(semi.label, "Demi-finale"); assert.equal(semi.status, "LIVE");
  assert.deepEqual(semi.teams.map(t => [t.seed, t.points, t.winner]), [[1, 60, false], [4, 40, false]], "no winner before Sleeper decides");
  const final = report.bracket.winners.find(g => g.id === "W3");
  assert.equal(final.label, "Finale"); assert.equal(final.status, "UPCOMING");
  assert.match(final.teams[0].placeholder, /Vainqueur de Team 1 \/ Team 4/);
  assert.equal(report.bracket.winners.find(g => g.id === "W4").label, "Match pour la 3e place");
  assert.equal(report.matchups.length, 3, "two semis + consolation");
  assert.equal(report.matchups[0].label, "Demi-finale");
  assert.equal(report.champion, null);
  const one = report.recap.find(t => t.rosterId === 1);
  assert.deepEqual(one.games.map(g => [g.week, g.phase, g.result]), [[1, "REGULAR", "V"], [2, "REGULAR", "V"], [3, "PLAYOFFS", null], [4, "NONE", null]]);
  assert.equal(one.games[1].recordAfter, "2–0");
  assert.equal(one.games[3].label, "Adversaire à déterminer");
  assert.ok(!JSON.stringify(report).includes("private"), "no private owner ids");
});

test("completed season: champion and placements from Sleeper's decided games", () => {
  const w = winners();
  Object.assign(w[0], { w: 1, l: 4 }); Object.assign(w[1], { w: 3, l: 2 });
  Object.assign(w[2], { t1: 1, t2: 3, w: 3, l: 1 }); Object.assign(w[3], { t1: 4, t2: 2, w: 2, l: 4 });
  const l = losers(); Object.assign(l[0], { w: 5, l: 6 });
  const full = [...history,
    { week: 3, rows: [row(1, null, 120), row(4, null, 100), row(3, null, 111), row(2, null, 99), row(5, null, 90), row(6, null, 80)] },
    { week: 4, rows: [row(1, null, 100), row(3, null, 100.5), row(4, null, 88), row(2, null, 92), row(5, null, 0), row(6, null, 0)] }];
  const report = buildPlayoffReport({ league, phase: "COMPLETE", week: 5, schedule: playoffSchedule(league, w), winners: w, losers: l, rosters, users, history: full, asOf: "2026-12-30T10:00:00Z" });
  assert.equal(report.champion.rosterId, 3);
  assert.deepEqual(report.placements, { 1: 2, 2: 3, 3: 1, 4: 4 });
  assert.equal(report.matchups.length, 0);
  const three = report.recap.find(t => t.rosterId === 3);
  assert.deepEqual(three.games.slice(2).map(g => [g.label, g.result, g.points]), [["Demi-finale", "V", 111], ["Finale", "V", 100.5]]);
  assert.equal(three.finalPlace, 1);
  const six = report.recap.find(t => t.rosterId === 6);
  assert.deepEqual(six.games.slice(2).map(g => [g.phase, g.label]), [["CONSOLATION", "Finale de consolation"], ["NONE", "Pas de match"]]);
  const html = renderSeasonBanner(report) + renderPlayoffBracket(report) + renderFinalStandings(report) + renderSeasonRecap(report, 3);
  assert.match(html, /La saison est terminée/);
  assert.match(html, /Champion 2026 : <strong>Team 3/);
  assert.match(html, /Place finale/);
  assert.match(html, /Tableau de consolation/);
  assert.match(html, /<option value="3" selected>/);
  assert.match(html, /Place finale : 1er/);
});

test("missing regular week suspends standings without inventing a table", () => {
  const report = buildPlayoffReport({ league, phase: "PLAYOFFS", week: 3, schedule: playoffSchedule(league, winners()), winners: winners(), losers: losers(), rosters, users, history: [history[0]], currentRows: [], asOf: "x" });
  assert.equal(report.standings.ready, false); assert.equal(report.standings.missingWeek, 2);
  assert.match(renderFinalStandings(report), /classement suspendu/);
  assert.match(renderSeasonBanner(report), /place aux playoffs/);
  assert.equal(report.bracket.winners[0].teams[0].seed, null, "no seed without standings");
});

test("live service switches to the playoff report during bracket weeks", async () => {
  const { getLiveStandings } = await import("../scripts/live-standings.js");
  const seen = [];
  const fetchImpl = async url => {
    url = String(url); seen.push(url);
    let body;
    if (url.includes("espn.com")) body = { season: { year: 2026, type: 2 }, week: { number: 3 }, events: [] };
    else if (url.endsWith("/state/nfl")) body = { week: 3, season: "2026", season_type: "regular" };
    else if (url.endsWith("/winners_bracket")) body = winners();
    else if (url.endsWith("/losers_bracket")) body = losers();
    else if (url.endsWith("/rosters")) body = rosters;
    else if (url.endsWith("/users")) body = users;
    else if (/\/matchups\/[12]$/.test(url)) body = history[Number(url.at(-1)) - 1].rows;
    else if (url.endsWith("/matchups/3")) body = [row(1, null, 50), row(4, null, 40), row(3, null, 0), row(2, null, 0), row(5, null, 0), row(6, null, 0)];
    else if (url.includes("/projections/") || url.endsWith("/players/nfl")) body = {};
    else if (url.endsWith("/league/P")) body = league;
    else throw Error(`Unexpected ${url}`);
    return { ok: true, status: 200, json: async () => body };
  };
  const report = await getLiveStandings({ leagueId: "P", fetchImpl });
  assert.equal(report.phase, "PLAYOFFS"); assert.equal(report.ready, true);
  assert.equal(report.matchups.length, 3);
  assert.equal(report.standings.rows.length, 6);
  assert.equal(report.refreshSeconds, 30);
});
