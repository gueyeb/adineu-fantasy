import { describeIdentity, teamLabel } from "./manager-identity.js?v=7f451cdf4d";

// Pure presentation of the playoff / completed-season report (no DOM, no network).
const escape = value => String(value ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const points = value => Number.isFinite(value) ? value.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "—";
const teamText = row => {
  if (!row) return "À déterminer";
  if (row.account === undefined) return row.teamName ?? "À déterminer";
  return teamLabel(describeIdentity({ account: row.account, teamName: row.publicTeamName, accountIsCurrent: true }));
};
const record = r => `${r.wins}–${r.losses}${r.ties ? `–${r.ties}` : ""}`;
const place = n => n === 1 ? "1er" : `${n}e`;
const statusText = { FINAL: "Terminé", LIVE: "En cours", UPCOMING: "À venir" };

export function renderSeasonBanner(report) {
  if (report?.phase === "COMPLETE") {
    const champion = report.champion ? `<p class="season-champion">🏆 Champion ${escape(report.season)} : <strong>${escape(teamText(report.champion))}</strong></p>` : "";
    return `<div class="season-banner season-banner-complete"><p class="eyebrow">Saison ${escape(report.season)}</p><h3>La saison est terminée.</h3>${champion}<p class="note">Bracket final, classement de la saison régulière et parcours de chaque équipe ci-dessous. Source Sleeper.</p></div>`;
  }
  const round = report?.bracket?.winners?.find(game => game.week === report.week && !game.placement && game.label !== "Match de classement")?.label
    || report?.bracket?.winners?.find(game => game.week === report.week)?.label || "playoffs";
  return `<div class="season-banner"><p class="eyebrow">Playoffs · semaine ${escape(report?.week)}</p><h3>La saison régulière est terminée : place aux playoffs.</h3><p class="note">Cette semaine : ${escape(round.toLowerCase())}. Scores en direct dans le bracket et dans les affiches ci-dessous. Le classement final de la saison régulière fixe les têtes de série.</p></div>`;
}

const nameOf = (report, rosterId) => teamText((report?.recap || []).find(t => t.rosterId === rosterId)) ;
function placeholder(team, report) {
  if (!team.sourceKind) return team.placeholder;
  const names = team.sourceRosterIds?.length === 2 ? team.sourceRosterIds.map(id => nameOf(report, id)).join(" / ") : null;
  return `${team.sourceKind === "W" ? "Vainqueur" : "Perdant"} ${names ? `de ${names}` : "à déterminer"}`;
}
function bracketTeam(team, report) {
  if (team.rosterId === null) return `<li class="bracket-team bracket-team-tbd"><span>${escape(placeholder(team, report))}</span></li>`;
  return `<li class="bracket-team${team.winner ? " bracket-winner" : ""}"><span class="bracket-seed">${team.seed ? `#${team.seed}` : ""}</span><span class="bracket-name">${escape(teamText(team))}</span><b>${points(team.points)}</b>${team.winner ? '<span class="sr-only"> (vainqueur)</span>' : ""}</li>`;
}

function bracketGame(game, report) {
  return `<article class="bracket-game bracket-${game.status.toLowerCase()}${game.placement === 1 && game.kind === "winners" ? " bracket-final" : ""}"><header><span>${escape(game.label)}</span><small>${escape(statusText[game.status] || "")}</small></header><ol>${game.teams.map(team => bracketTeam(team, report)).join("")}</ol></article>`;
}

function bracketRounds(games, report) {
  const rounds = [...new Set(games.map(game => game.round))].sort((a, b) => a - b);
  return `<div class="bracket-rounds">${rounds.map(round => {
    const inRound = games.filter(game => game.round === round).sort((a, b) => (a.placement ?? 99) - (b.placement ?? 99));
    return `<section class="bracket-round"><h4>S${inRound[0].week}</h4>${inRound.map(game => bracketGame(game, report)).join("")}</section>`;
  }).join("")}</div>`;
}

export function renderPlayoffBracket(report) {
  const bracket = report?.bracket;
  if (!bracket?.available) return '<p class="state">Bracket Sleeper indisponible pour le moment.</p>';
  const consolation = bracket.losers?.length ? `<details class="bracket-consolation"><summary>Tableau de consolation (équipes non qualifiées)</summary>${bracketRounds(bracket.losers, report)}</details>` : "";
  return `<h3>Le bracket des playoffs.</h3><p class="note">#n = rang en saison régulière. Les matchs de classement décident des places 3 à 8. Vainqueur en gras.</p>${bracketRounds(bracket.winners, report)}${consolation}`;
}

export function renderFinalStandings(report) {
  const standings = report?.standings;
  if (!standings?.ready) return `<h3>Classement final de la saison régulière.</h3><p class="note">Une semaine de la saison régulière n’est pas disponible${standings?.missingWeek ? ` (S${standings.missingWeek})` : ""} : classement suspendu.</p>`;
  const places = report.placements || {};
  const showPlace = Object.keys(places).length > 0;
  return `<h3>Classement final de la saison régulière.</h3><p class="note">${escape(report.standingsRule)} Semaines 1 à ${standings.throughWeek}.${showPlace ? " Place finale : issue des matchs de classement des playoffs." : ""}</p>
    <div class="table-wrap" tabindex="0" role="region" aria-label="Classement final de la saison régulière"><table class="final-standings-table"><thead><tr><th scope="col">Rang</th><th scope="col">Équipe</th><th scope="col">V–D–N</th><th scope="col" class="num">PF</th><th scope="col" class="num">PA</th>${showPlace ? '<th scope="col">Place finale</th>' : ""}</tr></thead><tbody>${standings.rows.map(row => `<tr${row.qualified ? ' class="qualified"' : ""}><td><strong>${row.rank}</strong>${row.qualified ? "<small>Qualifié</small>" : ""}</td><td>${escape(teamText(row))}</td><td>${record(row)}</td><td class="num">${points(row.pointsFor)}</td><td class="num">${points(row.pointsAgainst)}</td>${showPlace ? `<td>${places[row.rosterId] ? place(places[row.rosterId]) : "—"}</td>` : ""}</tr>`).join("")}</tbody></table></div>`;
}

const resultText = { V: "Victoire", D: "Défaite", N: "Égalité" };

/** Season path of one team; `rosterId` selects it (defaults to the first team). */
export function renderSeasonRecap(report, rosterId = null) {
  const teams = [...(report?.recap || [])].sort((a, b) => (a.regularRank ?? 99) - (b.regularRank ?? 99));
  if (!teams.length) return "";
  const team = teams.find(t => t.rosterId === Number(rosterId)) || teams[0];
  const options = teams.map(t => `<option value="${t.rosterId}"${t.rosterId === team.rosterId ? " selected" : ""}>${escape(teamText(t))}</option>`).join("");
  const playoffGames = team.games.filter(game => game.phase === "PLAYOFFS");
  const playoffsLine = team.finalPlace ? `Place finale : ${place(team.finalPlace)}` : team.qualified ? (playoffGames.length ? `Playoffs : ${team.playoffRecord.wins}–${team.playoffRecord.losses}` : "Qualifié pour les playoffs") : team.qualified === false ? "Non qualifié · tableau de consolation" : "—";
  const row = game => {
    const status = game.result ? resultText[game.result] : game.phase === "NONE" ? game.label : game.status === "LIVE" ? "En cours" : game.status === "UPCOMING" ? "À venir" : "Non confirmé";
    const score = Number.isFinite(game.points) && Number.isFinite(game.opponentPoints) ? `${points(game.points)} — ${points(game.opponentPoints)}` : game.status === "UPCOMING" ? "" : "Score non publié";
    const tag = game.phase === "REGULAR" ? (game.recordAfter ? `Bilan ${game.recordAfter}` : "") : game.phase === "NONE" ? "" : game.label;
    return `<li class="recap-week recap-${game.phase.toLowerCase()}"><span class="team-week">S${game.week}</span><div><strong>${game.phase === "NONE" ? escape(game.label) : `vs ${escape(game.opponentRosterId !== null ? nameOf(report, game.opponentRosterId) : "Adversaire à déterminer")}`}</strong><small>${escape([score, tag].filter(Boolean).join(" · "))}</small></div><span class="team-result result-${game.result || "pending"}">${escape(status)}</span></li>`;
  };
  return `<h3>Le parcours de chaque équipe, semaine par semaine.</h3>
    <div class="schedule-toolbar"><label>Équipe <select data-recap-team>${options}</select></label></div>
    <div class="recap-grid"><div class="recap-stat"><span>Saison régulière</span><strong>${record(team.regularRecord)}</strong><small>${team.regularRank ? `Rang final : ${team.regularRank}` : "Rang non calculé"}</small></div>
      <div class="recap-stat"><span>Points marqués / encaissés</span><strong>${points(team.pointsFor)}</strong><small>Encaissés : ${points(team.pointsAgainst)} · saison régulière</small></div>
      <div class="recap-stat"><span>Playoffs</span><strong>${escape(playoffsLine)}</strong><small>${playoffGames.length ? playoffGames.map(game => `${game.label} : ${game.result ? resultText[game.result].toLowerCase() : statusText[game.status].toLowerCase()}`).join(" · ") : "Aucun match de playoffs joué"}</small></div></div>
    <ol class="team-schedule-list season-recap-list">${team.games.map(row).join("")}</ol>`;
}
