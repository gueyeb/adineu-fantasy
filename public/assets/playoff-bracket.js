import { addResult, describeTeam, leagueIdentities, matchupScore, pairRows, ranked } from "./live-standings.js?v=c6958964d7";

// Pure: Sleeper brackets, final regular-season standings and each team's season path.
// Nothing is guessed: an unknown opponent stays "à déterminer", an unscored week stays without result.

const round2 = n => Number(n.toFixed(2));

/** Only one week per round (playoff_round_type 0) is supported; anything else returns null. */
export function playoffSchedule(league, winners) {
  const start = Number(league?.settings?.playoff_week_start);
  const rounds = Math.max(0, ...(Array.isArray(winners) ? winners : []).map(game => Number(game.r)).filter(Number.isInteger));
  if (!Number.isInteger(start) || start < 2 || !rounds || Number(league?.settings?.playoff_round_type ?? 0) !== 0) return null;
  return { startWeek: start, lastRegularWeek: start - 1, lastWeek: start + rounds - 1, rounds };
}

/** REGULAR / PLAYOFFS / COMPLETE / OUTSIDE, from Sleeper's league status and NFL state. */
export function seasonPhase({ league, state, week, schedule }) {
  const lastRegular = Number(league?.settings?.playoff_week_start ?? 15) - 1;
  const startWeek = Number(league?.settings?.start_week ?? 1);
  if (league?.status === "complete") return schedule ? "COMPLETE" : "OUTSIDE";
  if (String(state?.season) !== String(league?.season)) return "OUTSIDE";
  if (state?.season_type === "post") return schedule ? "COMPLETE" : "OUTSIDE";
  if (state?.season_type !== "regular" || !Number.isInteger(week) || week < startWeek || week > 18) return "OUTSIDE";
  if (week <= lastRegular) return "REGULAR";
  if (!schedule) return "OUTSIDE";
  return week <= schedule.lastWeek ? "PLAYOFFS" : "COMPLETE";
}

/** Final regular-season standings: wins, then points for (playoff_seed_type 0). */
export function buildFinalStandings({ identities, history, startWeek, lastRegularWeek, playoffTeams = 0 }) {
  const ids = new Set(identities.map(team => String(team.rosterId)));
  const tallies = new Map(identities.map(team => [String(team.rosterId), { ...team, wins: 0, losses: 0, ties: 0, pointsFor: 0, pointsAgainst: 0 }]));
  for (let week = startWeek; week <= lastRegularWeek; week++) {
    const pairs = pairRows(history.find(entry => entry.week === week)?.rows, ids);
    if (!pairs) return { ready: false, reason: "INCOMPLETE_HISTORY", missingWeek: week, rows: [] };
    for (const [a, b] of pairs) {
      const left = tallies.get(String(a.roster_id)); const right = tallies.get(String(b.roster_id));
      addResult(left, right, matchupScore(a), matchupScore(b));
      left.pointsAgainst += matchupScore(b); right.pointsAgainst += matchupScore(a);
    }
  }
  const rows = ranked([...tallies.values()]).map(row => ({ ...row, pointsAgainst: round2(row.pointsAgainst), qualified: playoffTeams > 0 && row.rank <= playoffTeams }));
  return { ready: true, reason: "READY", throughWeek: lastRegularWeek, rows };
}

function championshipPath(games) {
  // Round 1 games and every game fed only by winners of path games lead to the title.
  const byId = new Map(games.map(game => [game.m, game]));
  const path = new Set();
  for (const game of [...games].sort((a, b) => a.r - b.r)) {
    const sources = [game.t1_from, game.t2_from].filter(Boolean);
    if (game.r === 1 || (sources.length === 2 && sources.every(from => from.w !== undefined && path.has(byId.get(from.w)?.m)))) path.add(game.m);
  }
  return path;
}

function gameLabel(game, kind, path, rounds) {
  if (kind === "losers") return game.p === 1 ? "Finale de consolation" : game.p ? "Match de classement (consolation)" : "Consolation";
  if (game.p === 1) return "Finale";
  if (game.p) return `Match pour la ${game.p}e place`;
  if (path.has(game.m)) return ["Finale", "Demi-finale", "Quart de finale", "Huitième de finale"][rounds - game.r] || `Tour ${game.r}`;
  return "Match de classement";
}

/**
 * Bracket games with teams, seeds, scores and status. `rowsByWeek` maps week → Sleeper matchup rows.
 * A week before `currentWeek` (or every week once the season is complete) is final; `currentWeek` is live.
 */
export function buildBracket({ games, kind, schedule, identities, seeds, rowsByWeek, currentWeek, complete }) {
  if (!Array.isArray(games) || !games.length || !schedule) return [];
  const byId = new Map(games.map(game => [game.m, game]));
  const identity = id => identities.find(team => team.rosterId === Number(id)) || null;
  const path = kind === "winners" ? championshipPath(games) : new Set();
  const source = from => {
    if (!from) return "À déterminer";
    const origin = byId.get(from.w ?? from.l);
    const names = origin && origin.t1 && origin.t2 ? [origin.t1, origin.t2].map(id => identity(id)?.teamName || `Roster ${id}`).join(" / ") : null;
    return `${from.w !== undefined ? "Vainqueur" : "Perdant"} ${names ? `de ${names}` : "à déterminer"}`;
  };
  return games.map(game => {
    const week = schedule.startWeek + game.r - 1;
    const status = complete || week < currentWeek ? "FINAL" : week === currentWeek ? "LIVE" : "UPCOMING";
    const rows = rowsByWeek.get(week) || [];
    const team = (id, from) => {
      if (id === null || id === undefined) {
        const origin = from ? byId.get(from.w ?? from.l) : null;
        return { rosterId: null, placeholder: source(from), sourceKind: from ? (from.w !== undefined ? "W" : "L") : null,
          sourceRosterIds: origin && origin.t1 && origin.t2 ? [Number(origin.t1), Number(origin.t2)] : [] };
      }
      const row = rows.find(entry => Number(entry.roster_id) === Number(id));
      return { ...identity(id), rosterId: Number(id), seed: seeds.get(Number(id)) ?? null, points: status === "UPCOMING" || !row ? null : matchupScore(row) };
    };
    const teams = [team(game.t1, game.t1_from), team(game.t2, game.t2_from)];
    let winner = game.w !== null && game.w !== undefined ? Number(game.w) : null;
    if (winner === null && status === "FINAL" && teams.every(t => t.rosterId !== null && Number.isFinite(t.points)) && teams[0].points !== teams[1].points) {
      winner = teams[0].points > teams[1].points ? teams[0].rosterId : teams[1].rosterId;
    }
    return { id: `${kind === "winners" ? "W" : "L"}${game.m}`, kind, round: game.r, week, placement: game.p ?? null, label: gameLabel(game, kind, path, schedule.rounds),
      status: winner !== null ? "FINAL" : status, teams: teams.map(t => ({ ...t, winner: winner !== null && t.rosterId === winner })), winnerRosterId: winner };
  });
}

/** Places decided by Sleeper's winners-bracket placement games (1st, 3rd, 5th, 7th...). */
export function playoffPlacements(winnersGames) {
  const places = new Map();
  for (const game of winnersGames) {
    if (!game.placement || game.winnerRosterId === null) continue;
    const loser = game.teams.find(team => team.rosterId !== null && team.rosterId !== game.winnerRosterId);
    places.set(game.winnerRosterId, game.placement);
    if (loser) places.set(loser.rosterId, game.placement + 1);
  }
  return places;
}

/** One row per week for each team: regular season, then its bracket game (or none). */
export function buildSeasonRecap({ identities, schedule, startWeek, rowsByWeek, currentWeek, complete, bracketGames, standings, placements }) {
  const lastWeek = schedule?.lastWeek ?? Number(schedule?.lastRegularWeek);
  const rankById = new Map((standings?.rows || []).map(row => [row.rosterId, row]));
  return identities.map(team => {
    const games = [];
    const regular = { wins: 0, losses: 0, ties: 0 };
    const playoffs = { wins: 0, losses: 0 };
    for (let week = startWeek; week <= lastWeek; week++) {
      const status = complete || week < currentWeek ? "FINAL" : week === currentWeek ? "LIVE" : "UPCOMING";
      const rows = rowsByWeek.get(week) || [];
      const own = rows.find(row => Number(row.roster_id) === team.rosterId);
      let opponentId = null; let phase = "REGULAR"; let label = "Saison régulière"; let bracketWinner = null;
      if (week <= schedule.lastRegularWeek) {
        const other = own && own.matchup_id !== null && own.matchup_id !== undefined ? rows.find(row => row.matchup_id === own.matchup_id && Number(row.roster_id) !== team.rosterId) : null;
        opponentId = other ? Number(other.roster_id) : null;
      } else {
        const game = bracketGames.find(entry => entry.week === week && entry.teams.some(t => t.rosterId === team.rosterId));
        if (!game) {
          const open = status !== "FINAL" && bracketGames.some(entry => entry.week === week && entry.teams.some(t => t.rosterId === null));
          games.push({ week, phase: "NONE", label: open ? "Adversaire à déterminer" : "Pas de match", status, opponentRosterId: null, points: null, opponentPoints: null, result: null });
          continue;
        }
        phase = game.kind === "winners" ? "PLAYOFFS" : "CONSOLATION";
        label = game.label;
        opponentId = game.teams.find(t => t.rosterId !== null && t.rosterId !== team.rosterId)?.rosterId ?? null;
        bracketWinner = game.winnerRosterId;
      }
      const opponentRow = opponentId === null ? null : rows.find(row => Number(row.roster_id) === opponentId);
      const points = status === "UPCOMING" || !own ? null : matchupScore(own);
      const opponentPoints = status === "UPCOMING" || !opponentRow ? null : matchupScore(opponentRow);
      let result = null;
      if (status === "FINAL" && bracketWinner !== null) result = bracketWinner === team.rosterId ? "V" : "D";
      else if (status === "FINAL" && Number.isFinite(points) && Number.isFinite(opponentPoints)) result = points > opponentPoints ? "V" : points < opponentPoints ? "D" : "N";
      if (result && phase === "REGULAR") regular[{ V: "wins", D: "losses", N: "ties" }[result]]++;
      if (result && phase === "PLAYOFFS") playoffs[result === "V" ? "wins" : "losses"]++;
      games.push({ week, phase, label, status, opponentRosterId: opponentId, opponentName: identities.find(t => t.rosterId === opponentId)?.teamName ?? null,
        points, opponentPoints, result, recordAfter: phase === "REGULAR" && result ? `${regular.wins}–${regular.losses}${regular.ties ? `–${regular.ties}` : ""}` : null });
    }
    const standing = rankById.get(team.rosterId);
    return { ...team, games, regularRecord: regular, playoffRecord: playoffs, regularRank: standing?.rank ?? null, qualified: standing?.qualified ?? null,
      pointsFor: standing?.pointsFor ?? null, pointsAgainst: standing?.pointsAgainst ?? null, finalPlace: placements.get(team.rosterId) ?? null };
  });
}

/** Playoff / completed-season report served by /api/live-standings. */
export function buildPlayoffReport({ league, phase, week, schedule, winners, losers, rosters, users, history, currentRows = [], players = new Map(), projections = {}, nfl = { games: [], byes: [] }, asOf }) {
  const identities = leagueIdentities(rosters, users);
  const startWeek = Number(league?.settings?.start_week ?? 1);
  const complete = phase === "COMPLETE";
  const currentWeek = complete ? schedule.lastWeek + 1 : week;
  const standings = buildFinalStandings({ identities, history, startWeek, lastRegularWeek: schedule.lastRegularWeek, playoffTeams: Number(league?.settings?.playoff_teams ?? 0) });
  const seeds = new Map(standings.rows.map(row => [row.rosterId, row.rank]));
  const rowsByWeek = new Map(history.filter(entry => Array.isArray(entry.rows)).map(entry => [entry.week, entry.rows]));
  if (!complete && Array.isArray(currentRows)) rowsByWeek.set(week, currentRows);
  const common = { schedule, identities, seeds, rowsByWeek, currentWeek, complete };
  const winnersGames = buildBracket({ ...common, games: winners, kind: "winners" });
  const losersGames = buildBracket({ ...common, games: losers, kind: "losers" });
  const placements = playoffPlacements(winnersGames);
  const championId = [...placements].find(([, place]) => place === 1)?.[0] ?? null;
  const champion = championId === null ? null : identities.find(team => team.rosterId === championId) || null;
  // Live cards: this week's bracket games with both teams known, same detail as the regular season.
  const matchups = complete ? [] : [...winnersGames, ...losersGames].filter(game => game.week === week && game.teams.every(t => t.rosterId !== null)).flatMap(game => {
    const rows = game.teams.map(t => currentRows.find(row => Number(row.roster_id) === t.rosterId));
    if (rows.some(row => !row)) return [];
    return [{ matchupId: game.id, label: game.label, kind: game.kind, teams: rows.map((row, i) => ({ ...describeTeam(row, identities.find(t => t.rosterId === game.teams[i].rosterId), { players, projections, scoring: league?.scoring_settings, nfl }), seed: game.teams[i].seed })) }];
  });
  const recap = buildSeasonRecap({ identities, schedule, startWeek, rowsByWeek, currentWeek, complete, bracketGames: [...winnersGames, ...losersGames], standings, placements });
  return { ready: true, reason: "READY", phase, week, season: String(league?.season || ""), asOf, schedule, standings,
    bracket: { winners: winnersGames, losers: losersGames, available: winnersGames.length > 0 }, champion, placements: Object.fromEntries(placements),
    matchups, recap, nfl, live: [], projected: [], started: matchups.some(m => m.teams.some(t => t.started)), completed: complete || (matchups.length > 0 && matchups.every(m => m.teams.every(t => t.finished))),
    projectionNote: "Estimation Adineu : points acquis + projection avant-match × fraction du temps réglementaire restant. Rythme uniforme non calibré.",
    standingsRule: "Classement final de la saison régulière : victoires, puis points marqués ; égalités de rang conservées." };
}
