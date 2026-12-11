import { getLeagueCore, sleeperGet, SLEEPER_LEAGUE_ID } from './sleeper-client.js?v=7e417ce899';
import { buildWeeklyAwards, resolveCompletedAwardsWeek, publicTeamIdentity } from './weekly-awards.js?v=fbe776fba5';
import { renderWeeklyAwards } from './weekly-awards-view.js?v=0c3dc4f1ae';
import { loadSavedTeam, saveSavedTeam, matchesSavedTeam } from './team-preference.js?v=b80fa08465';

const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[character]);

const number = (value, maxDigits = 2) => Number.isFinite(value)
  ? value.toLocaleString('fr-FR', { maximumFractionDigits: maxDigits })
  : 'n/d';

const score = value => Number.isFinite(value)
  ? value.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  : '—';

const recordText = row => `${number(row.wins, 0)}–${number(row.losses, 0)}${row.ties ? `–${number(row.ties, 0)}` : ''}`;

function teamQueryParam(row) {
  return encodeURIComponent(row.account || row.teamName || '');
}

function formatStreakBadge(streak) {
  if (!streak || typeof streak !== 'string') return '';
  const match = streak.match(/^(\d+)([WLT])$/i);
  if (!match) return '';
  const count = Number(match[1]);
  const type = match[2].toUpperCase();
  const label = type === 'W' ? `${count}V` : type === 'L' ? `${count}D` : `${count}N`;
  const tone = type === 'W' ? 'win' : type === 'L' ? 'loss' : 'tie';
  return `<span class="dash-streak dash-streak-${tone}" title="Série en cours">${escapeHtml(label)}</span>`;
}

export async function loadPublicWeek({ getCore = getLeagueCore, get = sleeperGet, leagueId = SLEEPER_LEAGUE_ID, fresh = false } = {}) {
  const { league, rosters, users, state } = await getCore({ leagueId });
  const week = resolveCompletedAwardsWeek({ league, state });
  const nextWeek = week + 1;
  const lastRegular = Number(league.settings?.playoff_week_start || 15) - 1;
  const [rows, nextRows] = await Promise.all([
    week ? get(`/league/${leagueId}/matchups/${week}`, { fresh: true }) : [],
    week && nextWeek <= lastRegular ? get(`/league/${leagueId}/matchups/${nextWeek}`, { optional: true, fresh }) : null
  ]);
  const recap = buildWeeklyAwards({
    rows, rosters, users, week, completedThroughWeek: week, expectedTeamCount: Number(league.total_rosters)
  });

  const userById = new Map((users || []).map(entry => [entry.user_id, entry]));
  const identityWithAccount = roster => {
    const base = publicTeamIdentity(roster, users);
    const user = userById.get(roster?.owner_id);
    return { ...base, account: user?.display_name ?? null };
  };

  const nextPairs = new Map();
  for (const row of nextRows || []) {
    if (row.matchup_id == null) continue;
    const roster = rosters.find(entry => Number(entry.roster_id) === Number(row.roster_id));
    if (!roster) continue;
    const pair = nextPairs.get(row.matchup_id) || [];
    pair.push({
      ...identityWithAccount(roster),
      points: Number.isFinite(row.points) ? row.points : null
    });
    nextPairs.set(row.matchup_id, pair);
  }

  const standings = rosters.map(roster => {
    const settings = roster.settings || {};
    const pf = Number.isFinite(settings.fpts) && Number.isFinite(settings.fpts_decimal)
      ? settings.fpts + settings.fpts_decimal / 100 : null;
    const pa = Number.isFinite(settings.fpts_against) && Number.isFinite(settings.fpts_against_decimal)
      ? settings.fpts_against + settings.fpts_against_decimal / 100 : null;
    return {
      ...identityWithAccount(roster),
      wins: settings.wins ?? null,
      losses: settings.losses ?? null,
      ties: settings.ties ?? null,
      pointsFor: pf,
      pointsAgainst: pa,
      streak: roster.metadata?.streak ?? null
    };
  }).sort((a, b) =>
    (b.wins ?? -1) - (a.wins ?? -1)
    || (b.pointsFor ?? -1) - (a.pointsFor ?? -1)
    || a.teamName.localeCompare(b.teamName, 'fr')
  );

  standings.forEach((row, index) => {
    const prev = standings[index - 1];
    const tied = prev && prev.wins === row.wins && prev.pointsFor === row.pointsFor;
    row.rank = tied ? prev.rank : index + 1;
  });

  return {
    recap,
    standings,
    nextWeek,
    nextMatchups: [...nextPairs.values()].filter(pair => pair.length === 2),
    league: {
      teams: league.total_rosters,
      playoffTeams: league.settings?.playoff_teams ?? null,
      ppr: league.scoring_settings?.rec === 1,
      season: league.season ?? '2026',
      status: league.status ?? null,
      playoffStartWeek: lastRegular + 1,
      currentWeek: Number.isInteger(state?.week) ? state.week : null,
      seasonType: state?.season_type ?? null
    },
    loadedAt: new Date().toISOString()
  };
}

function buildTeamLookup(standings) {
  const byName = new Map();
  for (const row of standings) byName.set(row.teamName, row);
  return byName;
}

function renderAdvisoryBadge(advisory, teamParam) {
  const href = `/trades/?team=${teamParam}#advisor`;
  if (!advisory || advisory.status === 'loading') {
    return `<span class="dash-advisory dash-advisory-loading" aria-live="polite">Vérification lineup…</span>`;
  }
  if (advisory.status === 'error') return '';
  const alerts = Array.isArray(advisory.data?.alerts) ? advisory.data.alerts : [];
  if (!alerts.length) {
    return `<a class="dash-advisory dash-advisory-ok" href="${href}">✓ Lineup prêt · aucune alerte</a>`;
  }
  const severeCount = alerts.filter(alert => alert.severity === 'ALERT').length;
  const first = alerts[0];
  const firstSummary = first.player
    ? `${first.player.name} (${first.reason})`
    : `${first.slot} vide`;
  const tone = severeCount > 0 ? 'severe' : 'watch';
  const countLabel = `${alerts.length} alerte${alerts.length > 1 ? 's' : ''} lineup`;
  return `<a class="dash-advisory dash-advisory-${tone}" href="${href}">⚠ ${escapeHtml(countLabel)} · ${escapeHtml(firstSummary)}</a>`;
}

function renderSpotlight(data, selectedTeamName, advisory = null) {
  if (!selectedTeamName) return '';
  const standing = data.standings.find(row => row.teamName === selectedTeamName);
  if (!standing) return '';
  const playoffSpots = Number(data.league.playoffTeams || 8);
  const inPlayoffs = standing.rank <= playoffSpots;
  const eighth = data.standings[playoffSpots - 1];
  const gamesBack = !inPlayoffs && eighth && Number.isFinite(eighth.wins) && Number.isFinite(standing.wins)
    ? Math.max(0, eighth.wins - standing.wins) : 0;

  const lastTeam = data.recap?.ready
    ? data.recap.teams.find(row => row.teamName === selectedTeamName)
    : null;
  const lastMatch = data.recap?.ready
    ? data.recap.matchups.find(m => m.teams.some(t => t.teamName === selectedTeamName))
    : null;
  const lastOpponent = lastMatch ? lastMatch.teams.find(t => t.teamName !== selectedTeamName) : null;
  const lastVerdict = lastTeam
    ? (lastTeam.result === 'W' ? 'Victoire' : lastTeam.result === 'L' ? 'Défaite' : 'Égalité')
    : null;

  const nextPair = data.nextMatchups.find(pair => pair.some(t => t.teamName === selectedTeamName));
  const nextOpponent = nextPair ? nextPair.find(t => t.teamName !== selectedTeamName) : null;
  const teamParam = teamQueryParam(standing);

  return `
    <section class="dash-spotlight" aria-label="Mon équipe suivie">
      <div class="dash-spotlight-main">
        <div class="dash-spotlight-id">
          <div class="dash-spotlight-badges">
            <span class="dash-badge ${inPlayoffs ? 'dash-badge-grass' : 'dash-badge-gold'}">
              ${inPlayoffs ? `Top ${playoffSpots} · Qualifié` : `En chasse · ${gamesBack === 0 ? 'à égalité PF' : `${gamesBack} V de la ${playoffSpots}e place`}`}
            </span>
            <span id="dash-advisory-slot">${renderAdvisoryBadge(advisory, teamParam)}</span>
          </div>
          <h2>#${standing.rank} ${escapeHtml(standing.teamName)}</h2>
          <p>${standing.manager ? `${escapeHtml(standing.manager)} · ` : ''}Bilan <strong>${recordText(standing)}</strong> · <strong>${number(standing.pointsFor, 1)}</strong> PF ${formatStreakBadge(standing.streak)}</p>
        </div>
        <div class="dash-spotlight-games">
          ${lastTeam && lastOpponent ? `
            <div class="dash-mini-stat">
              <span>Semaine ${data.recap.week}</span>
              <strong class="${lastTeam.result === 'W' ? 'positive' : lastTeam.result === 'L' ? 'negative' : ''}">${lastVerdict} · ${score(lastTeam.actualScore)}</strong>
              <small>vs ${escapeHtml(lastOpponent.teamName)} (${score(lastOpponent.actualScore)})</small>
            </div>` : ''}
          ${nextOpponent ? `
            <div class="dash-mini-stat">
              <span>Prochain duel · S${data.nextWeek}</span>
              <strong>vs ${escapeHtml(nextOpponent.teamName)}</strong>
              <small>${nextOpponent.manager ? escapeHtml(nextOpponent.manager) : 'Calendrier officiel Sleeper'}</small>
            </div>` : ''}
        </div>
      </div>
      <div class="dash-spotlight-actions">
        <a class="dash-pill dash-pill-primary" href="/teams/?team=${teamParam}">Mon Roster</a>
        <a class="dash-pill" href="/trades/?team=${teamParam}#advisor">Start/Sit</a>
        <a class="dash-pill" href="/trades/?team=${teamParam}#waivers">Waiver Wire</a>
        <a class="dash-pill" href="/trades/?team=${teamParam}#recommendations">Trade Finder</a>
        <a class="dash-pill" href="/matchups/">Matchups Live</a>
      </div>
    </section>`;
}

function renderKpiStrip(data, historyData, selectedTeamName) {
  const leader = data.standings[0] || null;
  const playoffSpots = Number(data.league.playoffTeams || 8);
  const eighth = data.standings[playoffSpots - 1] || null;
  const ninth = data.standings[playoffSpots] || null;
  const selected = selectedTeamName ? data.standings.find(row => row.teamName === selectedTeamName) : null;
  const highScore = data.recap?.ready
    ? data.recap.awards.find(award => award.key === 'HIGH_SCORE')
    : null;
  const highLaureate = highScore?.laureates?.[0] || null;
  const latestSeason = historyData?.seasons?.[0] || null;

  const thirdTile = selected
    ? `<a class="dash-kpi dash-kpi-accent" href="/teams/?team=${teamQueryParam(selected)}">
        <span>Mon équipe · Rang</span>
        <strong>#${selected.rank} / ${data.standings.length}</strong>
        <small>${escapeHtml(selected.teamName)} · ${recordText(selected)}</small>
      </a>`
    : `<a class="dash-kpi" href="/power-rankings/">
        <span>Ligne Playoffs · Top ${playoffSpots}</span>
        <strong>${eighth ? escapeHtml(eighth.teamName) : '—'}</strong>
        <small>${eighth ? `${recordText(eighth)}${ninth ? ` · 9e : ${recordText(ninth)}` : ''}` : 'En attente de résultats'}</small>
      </a>`;

  return `
    <div class="dash-kpi-grid" aria-label="Indicateurs clés de la ligue">
      <a class="dash-kpi" href="/standings/">
        <span>Leader ${escapeHtml(data.league.season)}</span>
        <strong>${leader ? escapeHtml(leader.teamName) : '—'}</strong>
        <small>${leader ? `${recordText(leader)} · ${number(leader.pointsFor, 1)} PF` : 'Saison à venir'}</small>
      </a>
      <a class="dash-kpi" href="/matchups/#recap">
        <span>${data.recap?.ready ? `Top Score · S${data.recap.week}` : 'Semaine en cours'}</span>
        <strong>${highLaureate ? `${score(highLaureate.actualScore)} pts` : `S${data.league.currentWeek ?? '—'}`}</strong>
        <small>${highLaureate ? escapeHtml(highLaureate.teamName) + (highScore.laureates.length > 1 ? ` (+${highScore.laureates.length - 1})` : '') : 'Récap après la semaine complète'}</small>
      </a>
      ${thirdTile}
      <a class="dash-kpi dash-kpi-gold" href="/hall-of-fame/">
        <span>Champion en titre · ${latestSeason ? latestSeason.year : '2025'}</span>
        <strong>${latestSeason ? escapeHtml(latestSeason.champion.team) : 'Flemme'}</strong>
        <small>${latestSeason ? `${escapeHtml(latestSeason.champion.manager)} · 122,72 en finale` : 'Palmarès officiel'}</small>
      </a>
    </div>`;
}

function renderNextMatchupsTab(data, selectedTeamName) {
  if (!data.nextMatchups.length) {
    return `<div class="dash-empty"><strong>Calendrier S${data.nextWeek} non publié</strong><p>Les affiches apparaîtront dès publication officielle par Sleeper.</p></div>`;
  }
  const byTeam = buildTeamLookup(data.standings);
  const hasLiveScores = data.nextMatchups.some(pair => pair.some(side => (side.points || 0) > 0));
  return `
    <div class="dash-duel-grid">
      ${data.nextMatchups.map((pair, idx) => {
        const [a, b] = pair;
        const aRec = byTeam.get(a.teamName);
        const bRec = byTeam.get(b.teamName);
        const focused = selectedTeamName && (a.teamName === selectedTeamName || b.teamName === selectedTeamName);
        const aWinning = hasLiveScores && (a.points ?? 0) > (b.points ?? 0);
        const bWinning = hasLiveScores && (b.points ?? 0) > (a.points ?? 0);
        return `
          <article class="dash-duel${focused ? ' is-focused' : ''}">
            <div class="dash-duel-head">
              <span>Match ${String(idx + 1).padStart(2, '0')} · S${data.nextWeek}</span>
              <strong>${hasLiveScores ? 'En cours' : 'À venir'}</strong>
            </div>
            <div class="dash-duel-row${aWinning ? ' is-leader' : ''}${a.teamName === selectedTeamName ? ' is-mine' : ''}">
              <div class="dash-duel-team">
                <a href="/teams/?team=${teamQueryParam(a)}">${escapeHtml(a.teamName)}</a>
                <small>${aRec ? `#${aRec.rank} · ${recordText(aRec)}` : ''}</small>
              </div>
              <b class="dash-duel-score">${hasLiveScores ? score(a.points ?? 0) : (aRec ? `${number(aRec.pointsFor, 0)} PF` : '—')}</b>
            </div>
            <div class="dash-duel-row${bWinning ? ' is-leader' : ''}${b.teamName === selectedTeamName ? ' is-mine' : ''}">
              <div class="dash-duel-team">
                <a href="/teams/?team=${teamQueryParam(b)}">${escapeHtml(b.teamName)}</a>
                <small>${bRec ? `#${bRec.rank} · ${recordText(bRec)}` : ''}</small>
              </div>
              <b class="dash-duel-score">${hasLiveScores ? score(b.points ?? 0) : (bRec ? `${number(bRec.pointsFor, 0)} PF` : '—')}</b>
            </div>
          </article>`;
      }).join('')}
    </div>
    <p class="dash-panel-note">Calendrier officiel Sleeper${hasLiveScores ? ' · scores en cours non définitifs' : ' · ouvrez Matchups pour les estimations avant-match et le suivi live'}.</p>`;
}

function renderResultsTab(data, selectedTeamName) {
  if (!data.recap?.ready) {
    return `<div class="dash-empty"><strong>Semaine pas encore terminée</strong><p>Les scores officiels sont publiés une fois la semaine complète clôturée sur Sleeper.</p></div>`;
  }
  return `
    <div class="dash-duel-grid">
      ${data.recap.matchups.map((row, idx) => {
        const [a, b] = row.teams;
        const focused = selectedTeamName && (a.teamName === selectedTeamName || b.teamName === selectedTeamName);
        return `
          <article class="dash-duel${focused ? ' is-focused' : ''}">
            <div class="dash-duel-head">
              <span>S${data.recap.week} · Match ${String(idx + 1).padStart(2, '0')}</span>
              <strong>${row.tie ? 'Égalité' : `+${number(row.margin, 2)} pts`}</strong>
            </div>
            <div class="dash-duel-row${a.result === 'W' ? ' is-leader' : ''}${a.teamName === selectedTeamName ? ' is-mine' : ''}">
              <div class="dash-duel-team">
                <strong>${escapeHtml(a.teamName)}</strong>
                ${a.manager ? `<small>${escapeHtml(a.manager)}</small>` : ''}
              </div>
              <b class="dash-duel-score">${score(a.actualScore)}</b>
            </div>
            <div class="dash-duel-row${b.result === 'W' ? ' is-leader' : ''}${b.teamName === selectedTeamName ? ' is-mine' : ''}">
              <div class="dash-duel-team">
                <strong>${escapeHtml(b.teamName)}</strong>
                ${b.manager ? `<small>${escapeHtml(b.manager)}</small>` : ''}
              </div>
              <b class="dash-duel-score">${score(b.actualScore)}</b>
            </div>
          </article>`;
      }).join('')}
    </div>
    <p class="dash-panel-note">Semaine ${data.recap.week} terminée · scores officiels Sleeper (corrections relues à chaque chargement).</p>`;
}

function renderAwardsTab(data, selectedTeamName) {
  if (!data.recap?.ready) {
    return `<div class="dash-empty"><strong>Awards en attente</strong><p>Les awards de la semaine sont calculés dès que tous les scores officiels sont clôturés.</p></div>`;
  }
  const primaryKeys = new Set(['HIGH_SCORE', 'BLOWOUT', 'NARROW_WIN', 'HIGH_LOSS', 'LUCKY_WIN', 'UNLUCKY_LOSS']);
  const primary = data.recap.awards.filter(row => primaryKeys.has(row.key));
  return `
    <div class="dash-awards-grid">
      ${primary.map(award => {
        const isMine = selectedTeamName && award.laureates.some(row =>
          (row.teamName === selectedTeamName) || (row.winner?.teamName === selectedTeamName)
        );
        return `
          <article class="dash-award${isMine ? ' is-focused' : ''}">
            <span>${escapeHtml(award.label)}</span>
            ${award.laureates.map(row => award.metric === 'matchup'
              ? `<strong>${escapeHtml(row.winner.teamName)}</strong><small>${score(row.margin)} pts · ${score(row.winner.actualScore)}–${score(row.loser.actualScore)} vs ${escapeHtml(row.loser.teamName)}</small>`
              : `<strong>${escapeHtml(row.teamName)}</strong><small>${score(row.actualScore)} pts${award.metric === 'allPlay' ? ` · ${row.wins}–${row.losses}–${row.ties} all-play` : ''}</small>`
            ).join('')}
            ${award.laureates.length > 1 ? '<em class="dash-tie-tag">Ex aequo</em>' : ''}
          </article>`;
      }).join('')}
    </div>
    <p class="dash-panel-note">Awards calculés après match uniquement (résultats officiels S${data.recap.week}).</p>`;
}

function renderStandingsPanelBody(data, mode, selectedTeamName) {
  const playoffSpots = Number(data.league.playoffTeams || 8);
  if (mode === 'allplay') {
    if (!data.recap?.ready) {
      return `<div class="dash-empty"><strong>All-Play S${data.recap?.week ?? '—'} indisponible</strong><p>Disponible dès la fin d’une semaine complète.</p></div>`;
    }
    return `
      <div class="dash-table-wrap">
        <table class="dash-table">
          <thead><tr><th>#</th><th>Équipe</th><th class="num">Pts S${data.recap.week}</th><th class="num">All-Play</th></tr></thead>
          <tbody>
            ${data.recap.allPlay.map(row => `
              <tr class="${row.teamName === selectedTeamName ? 'is-mine' : ''}">
                <td class="rank">${row.rank}</td>
                <td class="dash-team-cell"><strong>${escapeHtml(row.teamName)}</strong>${row.manager ? `<small>${escapeHtml(row.manager)}</small>` : ''}</td>
                <td class="num">${score(row.actualScore)}</td>
                <td class="num">${row.wins}–${row.losses}${row.ties ? `–${row.ties}` : ''}</td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>
      <p class="dash-panel-note">Bilan hypothétique de chaque équipe face aux ${data.recap.teams.length - 1} autres sur S${data.recap.week} uniquement.</p>`;
  }

  return `
    <div class="dash-table-wrap">
      <table class="dash-table">
        <thead><tr><th>#</th><th>Équipe</th><th class="num">V–D</th><th class="num">PF</th></tr></thead>
        <tbody>
          ${data.standings.map((row, index) => {
            const cutRow = index === playoffSpots
              ? `<tr class="dash-cutline-row"><td colspan="4"><span>Ligne Playoffs · Top ${playoffSpots} qualifiés</span></td></tr>`
              : '';
            return `${cutRow}
              <tr class="${row.teamName === selectedTeamName ? 'is-mine' : ''}${index < playoffSpots ? ' is-playoff' : ''}">
                <td class="rank">${row.rank}</td>
                <td class="dash-team-cell">
                  <a href="/teams/?team=${teamQueryParam(row)}">${escapeHtml(row.teamName)}</a>
                  <small>${row.manager ? escapeHtml(row.manager) : ''}${row.streak ? ` · ${formatStreakBadge(row.streak)}` : ''}</small>
                </td>
                <td class="num">${recordText(row)}</td>
                <td class="num">${number(row.pointsFor, 1)}</td>
              </tr>`;
          }).join('')}
        </tbody>
      </table>
    </div>
    <p class="dash-panel-note">Classement officiel Sleeper (victoires puis points marqués). Cliquez une équipe pour ouvrir son dossier complet.</p>`;
}

function isPostRegularLeague(league) {
  if (!league) return false;
  if (league.status === 'complete' || league.seasonType === 'post') return true;
  return Number.isInteger(league.currentWeek) && Number.isInteger(league.playoffStartWeek)
    && league.currentWeek >= league.playoffStartWeek;
}

function renderPlayoffDashboardBanner(data, playoffReport) {
  if (!isPostRegularLeague(data.league)) return '';
  if (playoffReport?.phase === 'COMPLETE') {
    const champ = playoffReport.champion?.teamName || playoffReport.champion?.publicTeamName || null;
    return `
      <section class="dash-playoff-banner dash-playoff-complete" aria-label="Fin de saison">
        <div>
          <span class="dash-badge dash-badge-gold">Saison ${escapeHtml(data.league.season)} terminée</span>
          <h2>${champ ? `🏆 Champion ${escapeHtml(data.league.season)} : ${escapeHtml(champ)}` : `La saison ${escapeHtml(data.league.season)} est terminée.`}</h2>
          <p>Bracket final, classement complet de la saison régulière et parcours semaine par semaine disponibles dans le Game Center.</p>
        </div>
        <a class="dash-pill dash-pill-primary" href="/matchups/">Voir le bracket final →</a>
      </section>`;
  }
  const round = playoffReport?.bracket?.winners?.find(g => g.week === playoffReport.week && !g.placement && g.label !== 'Match de classement')?.label
    || playoffReport?.bracket?.winners?.find(g => g.week === playoffReport.week)?.label
    || null;
  const weekLabel = playoffReport?.week || data.league.currentWeek;
  return `
    <section class="dash-playoff-banner" aria-label="Playoffs en cours">
      <div>
        <span class="dash-badge dash-badge-grass">Playoffs · Semaine ${escapeHtml(weekLabel ?? '—')}${round ? ` · ${escapeHtml(round)}` : ''}</span>
        <h2>Place aux playoffs ${escapeHtml(data.league.season)}.</h2>
        <p>La saison régulière est terminée. Suivez le bracket Sleeper en direct, les affiches du tour et le parcours de chaque équipe.</p>
      </div>
      <a class="dash-pill dash-pill-primary" href="/matchups/">Ouvrir le bracket live →</a>
    </section>`;
}

export async function renderDashboard(target, historyData = null) {
  if (!target) return;
  const advisoryCache = new Map();
  let advisoryRequestId = 0;
  let playoffReport = null;
  let playoffFetched = false;
  let state = {
    data: null,
    selectedTeam: '',
    weekTab: 'next',
    standingMode: 'season'
  };

  async function syncPlayoffReport(data, { force = false } = {}) {
    if (!isPostRegularLeague(data?.league)) return;
    if (!force && playoffFetched) return;
    playoffFetched = true;
    try {
      const response = await fetch('/api/live-standings', {
        cache: 'no-store',
        signal: AbortSignal.timeout(15_000)
      });
      if (!response.ok) return;
      const report = await response.json();
      if (report?.phase === 'PLAYOFFS' || report?.phase === 'COMPLETE') {
        playoffReport = report;
        paint();
      }
    } catch { /* Graceful degradation: banner stays visible with generic playoffs copy */ }
  }

  function resolveInitialTeam(standings) {
    const saved = loadSavedTeam();
    if (!saved) return '';
    return standings.find(row => matchesSavedTeam(row, saved))?.teamName || '';
  }

  async function syncLineupAdvisory(standing, { force = false } = {}) {
    if (!standing) return;
    const key = standing.account || standing.teamName;
    if (!key) return;
    if (!force && advisoryCache.has(key)) return;
    const requestId = ++advisoryRequestId;
    advisoryCache.set(key, { status: 'loading' });
    const slot = target.querySelector('#dash-advisory-slot');
    const teamParam = teamQueryParam(standing);
    if (slot) slot.innerHTML = renderAdvisoryBadge({ status: 'loading' }, teamParam);
    try {
      const response = await fetch(`/api/lineup-advisor?team=${teamParam}`, {
        cache: 'no-store',
        signal: AbortSignal.timeout(15_000)
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const diagnosis = await response.json();
      advisoryCache.set(key, { status: 'ready', data: diagnosis });
    } catch {
      advisoryCache.set(key, { status: 'error' });
    }
    if (requestId !== advisoryRequestId) return;
    const activeSlot = target.querySelector('#dash-advisory-slot');
    if (activeSlot && state.selectedTeam === standing.teamName) {
      activeSlot.innerHTML = renderAdvisoryBadge(advisoryCache.get(key), teamParam);
    }
  }

  function paint({ refreshAdvisory = false } = {}) {
    const data = state.data;
    if (!data) return;
    if (state.selectedTeam && !data.standings.some(row => row.teamName === state.selectedTeam)) {
      state.selectedTeam = '';
    }
    const selectedStanding = state.selectedTeam
      ? data.standings.find(row => row.teamName === state.selectedTeam) || null
      : null;
    const defaultWeekTab = data.nextMatchups.length ? state.weekTab : (state.weekTab === 'next' ? 'results' : state.weekTab);
    state.weekTab = defaultWeekTab;

    const postRegular = isPostRegularLeague(data.league);
    const weekBadge = playoffReport?.phase === 'COMPLETE' || data.league.status === 'complete' || data.league.seasonType === 'post'
      ? `Saison ${data.league.season} terminée`
      : postRegular
        ? `Playoffs · S${playoffReport?.week || data.league.currentWeek} en cours`
        : data.recap?.ready
          ? `S${data.recap.week} terminée${data.nextMatchups.length ? ` · S${data.nextWeek} à suivre` : ''}`
          : `Saison ${data.league.season} · S${data.league.currentWeek ?? '—'}`;
    const updatedTime = new Date(data.loadedAt).toLocaleTimeString('fr-FR', {
      hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris'
    });
    const teamQuery = selectedStanding ? `?team=${teamQueryParam(selectedStanding)}` : '';
    const advisoryKey = selectedStanding ? (selectedStanding.account || selectedStanding.teamName) : '';
    const advisory = advisoryKey ? (advisoryCache.get(advisoryKey) || { status: 'loading' }) : null;

    target.innerHTML = `
      <div class="dash-shell">
        <header class="dash-header">
          <div class="dash-title-block">
            <div class="dash-meta-row">
              <span class="eyebrow">Adineu NFL · Saison ${escapeHtml(data.league.season)}</span>
              <span class="dash-live-pill">${escapeHtml(weekBadge)}</span>
            </div>
            <h1>Tableau de <em>bord.</em></h1>
            <p class="dash-subtitle">${number(data.league.teams, 0)} équipes${data.league.ppr ? ' · PPR' : ''}${data.league.playoffTeams ? ` · ${number(data.league.playoffTeams, 0)} places en playoffs` : ''} · Mis à jour à ${escapeHtml(updatedTime)} (Paris)</p>
          </div>
          <div class="dash-controls">
            <label class="dash-team-picker" for="dash-team-select">
              <span>Mon équipe</span>
              <select id="dash-team-select">
                <option value="">Toute la ligue</option>
                ${data.standings.map(row => `<option value="${escapeHtml(row.teamName)}"${row.teamName === state.selectedTeam ? ' selected' : ''}>#${row.rank} · ${escapeHtml(row.teamName)}${row.manager ? ` (${escapeHtml(row.manager)})` : ''}</option>`).join('')}
              </select>
            </label>
            <button type="button" class="dash-refresh-btn" id="dash-refresh-btn" title="Relire les données Sleeper">↻ Actualiser</button>
          </div>
        </header>

        <nav class="dash-quick-rail" aria-label="Accès rapides">
          <a class="dash-quick-chip" href="/matchups/">Matchups Live</a>
          <a class="dash-quick-chip" href="/standings/">Classements</a>
          <a class="dash-quick-chip" href="/power-rankings/">Power & Playoffs</a>
          <a class="dash-quick-chip" href="/teams/${teamQuery}">Équipes & Rosters</a>
          <a class="dash-quick-chip" href="/trades/${teamQuery}#advisor">Start/Sit</a>
          <a class="dash-quick-chip" href="/trades/${teamQuery}#waivers">Waiver Wire</a>
          <a class="dash-quick-chip" href="/sos/">SOS Explorer</a>
          <a class="dash-quick-chip" href="/rivalry-week/">Rivalités S8</a>
        </nav>

        ${renderPlayoffDashboardBanner(data, playoffReport)}
        ${renderKpiStrip(data, historyData, state.selectedTeam)}
        ${renderSpotlight(data, state.selectedTeam, advisory)}

        <div class="dash-workspace">
          <section class="dash-panel dash-panel-week" aria-label="Matchups et semaine">
            <div class="dash-panel-head">
              <div>
                <span class="dash-panel-kicker">Terrain & Scores</span>
                <h2>La semaine Adineu</h2>
              </div>
              <div class="dash-seg" role="tablist" aria-label="Vue de la semaine">
                ${data.nextMatchups.length ? `<button type="button" role="tab" data-week-tab="next" aria-selected="${state.weekTab === 'next'}">S${data.nextWeek}</button>` : ''}
                <button type="button" role="tab" data-week-tab="results" aria-selected="${state.weekTab === 'results'}">Résultats S${data.recap?.week ?? ''}</button>
                <button type="button" role="tab" data-week-tab="awards" aria-selected="${state.weekTab === 'awards'}">Awards</button>
              </div>
            </div>
            <div class="dash-panel-body">
              ${state.weekTab === 'next'
                ? renderNextMatchupsTab(data, state.selectedTeam)
                : state.weekTab === 'results'
                  ? renderResultsTab(data, state.selectedTeam)
                  : renderAwardsTab(data, state.selectedTeam)}
            </div>
            <footer class="dash-panel-foot">
              <a class="source-link" href="/matchups/">Game Center Live & Calendrier →</a>
              <a class="source-link" href="/matchups/#recap">Récap & MVP complet →</a>
            </footer>
          </section>

          <section class="dash-panel dash-panel-standings" aria-label="Classement en direct">
            <div class="dash-panel-head">
              <div>
                <span class="dash-panel-kicker">Course aux Playoffs</span>
                <h2>Classement 2026</h2>
              </div>
              <div class="dash-seg" role="tablist" aria-label="Type de classement">
                <button type="button" role="tab" data-standing-tab="season" aria-selected="${state.standingMode === 'season'}">Saison</button>
                <button type="button" role="tab" data-standing-tab="allplay" aria-selected="${state.standingMode === 'allplay'}">All-Play</button>
              </div>
            </div>
            <div class="dash-panel-body">
              ${renderStandingsPanelBody(data, state.standingMode, state.selectedTeam)}
            </div>
            <footer class="dash-panel-foot">
              <a class="source-link" href="/standings/">Table complète, Luck & Courbe →</a>
              <a class="source-link" href="/power-rankings/">Power Rankings →</a>
            </footer>
          </section>
        </div>
      </div>`;

    target.querySelector('#dash-team-select')?.addEventListener('change', event => {
      state.selectedTeam = event.target.value;
      const chosen = data.standings.find(row => row.teamName === state.selectedTeam) || null;
      saveSavedTeam(chosen ? { teamName: chosen.teamName, account: chosen.account } : null);
      paint();
    });

    target.querySelector('#dash-refresh-btn')?.addEventListener('click', async event => {
      const btn = event.currentTarget;
      btn.disabled = true;
      btn.textContent = 'Actualisation…';
      try {
        state.data = await loadPublicWeek({ fresh: true });
        paint({ refreshAdvisory: true });
        void syncPlayoffReport(state.data, { force: true });
      } catch {
        btn.disabled = false;
        btn.textContent = '↻ Réessayer';
      }
    });

    target.querySelectorAll('[data-week-tab]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.weekTab = btn.dataset.weekTab;
        paint();
      });
    });

    target.querySelectorAll('[data-standing-tab]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.standingMode = btn.dataset.standingTab;
        paint();
      });
    });

    if (selectedStanding) {
      void syncLineupAdvisory(selectedStanding, { force: refreshAdvisory });
    }
  }

  try {
    state.data = await loadPublicWeek();
    state.selectedTeam = resolveInitialTeam(state.data.standings);
    paint();
    void syncPlayoffReport(state.data);
  } catch {
    const latestSeason = historyData?.seasons?.[0] || null;
    target.innerHTML = `
      <div class="dash-shell">
        <header class="dash-header">
          <div class="dash-title-block">
            <span class="eyebrow">Adineu NFL Fantasy League</span>
            <h1>Tableau de <em>bord.</em></h1>
            <p class="dash-subtitle">Le flux live Sleeper est momentanément indisponible. Les archives et le clubhouse restent accessibles.</p>
          </div>
          <div class="dash-controls">
            <button type="button" class="dash-refresh-btn" id="dash-retry-btn">↻ Réessayer</button>
          </div>
        </header>
        <div class="dash-kpi-grid">
          <a class="dash-kpi dash-kpi-gold" href="/hall-of-fame/">
            <span>Champion en titre · ${latestSeason ? latestSeason.year : '2025'}</span>
            <strong>${latestSeason ? escapeHtml(latestSeason.champion.team) : 'Flemme'}</strong>
            <small>${latestSeason ? escapeHtml(latestSeason.champion.manager) : 'Palmarès officiel'}</small>
          </a>
          <a class="dash-kpi" href="/standings/"><span>Classements</span><strong>Archives & 2026</strong><small>Ouvrir la table →</small></a>
          <a class="dash-kpi" href="/matchups/"><span>Game Center</span><strong>Matchups</strong><small>Live & Archives →</small></a>
          <a class="dash-kpi" href="/trades/"><span>Trade Hub</span><strong>Outils 2026</strong><small>Waivers & Start/Sit →</small></a>
        </div>
      </div>`;
    target.querySelector('#dash-retry-btn')?.addEventListener('click', () => void renderDashboard(target, historyData));
  }
}

export async function renderPublicWeek(target) {
  try {
    const data = await loadPublicWeek();
    const standings = `<details class="weekly-details"><summary>Voir le bilan de saison des ${data.standings.length} équipes</summary><p class="note">Victoires–défaites–égalités et points marqués publiés par Sleeper. Ordre : victoires, puis points marqués ; ce n’est pas l’all-play.</p><div class="weekly-table-scroll"><table class="data-table"><thead><tr><th>Équipe</th><th>V–D–N</th><th>Points marqués</th></tr></thead><tbody>${data.standings.map(row => `<tr><td>${escapeHtml(row.teamName)}</td><td>${number(row.wins)}–${number(row.losses)}–${number(row.ties)}</td><td>${number(row.pointsFor)}</td></tr>`).join('')}</tbody></table></div></details>`;
    const upcoming = data.nextMatchups.length ? `<details class="weekly-details"><summary>Affiches · S${data.nextWeek}</summary><ul>${data.nextMatchups.map(pair => `<li>${escapeHtml(pair[0].teamName)} — ${escapeHtml(pair[1].teamName)}</li>`).join('')}</ul><p class="note">Calendrier publié par Sleeper ; consultez Matchups pour les scores en cours.</p></details>` : '';
    target.innerHTML = `<p class="lede">${number(data.league.teams)} équipes entre amis${data.league.ppr ? ' · PPR : chaque réception NFL rapporte un point' : ''}${data.league.playoffTeams ? ` · ${number(data.league.playoffTeams)} places en playoffs` : ''}. Chaque manager choisit ses joueurs NFL : leurs performances composent le score de son équipe.</p>
      ${renderWeeklyAwards(data.recap, { compact: true })}${standings}${upcoming}
      <p class="note">Données relues le ${escapeHtml(new Date(data.loadedAt).toLocaleString('fr-FR', { timeZone: 'Europe/Paris' }))}.</p>
      <a class="source-link" href="/matchups/#recap">Tous les awards et les semaines précédentes →</a>`;
  } catch {
    target.innerHTML = '<p class="state">Le récap Sleeper est momentanément indisponible. Les archives restent accessibles.</p>';
  }
}
