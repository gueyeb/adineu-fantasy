/**
 * Handcuff Finder (docs/prd-handcuff-finder.md): every NFL backfield, not only the followed roster.
 * Pure: no DOM, no network.
 *
 * Roles are read from opportunities (carries + targets) over the team's last HANDCUFF_WINDOW games, never
 * from Sleeper's depth chart (updated after the injury). RB1 = most opportunities, at least two games played
 * in the window. The best other RB is a COMMITTEE back when he gets at least COMMITTEE_RATIO of RB1's
 * volume, otherwise the SUCCESSOR; every other RB is RB3.
 *
 * Conditional estimate if RB1 is out = (his opportunities + the share of RB1's opportunities his role
 * absorbed in real RB1 absences 2021–2025) × his points per opportunity shrunk toward the league RB rate.
 * Calibrated by scripts/calibrate-handcuffs.js (public/data/handcuff-calibration.json). No injury
 * probability: the estimate is conditional on the absence, display only, never added to a gain, bid or cut cost.
 */
import { isAbsentStatus } from "./decision-horizons.js?v=e8a4c10341";

export const HANDCUFF_WINDOW = 3;
export const COMMITTEE_RATIO = 0.6;
export const PPO_SHRINK_OPPORTUNITIES = 20;
export const HANDCUFF_FINDER_BASIS = "RB1_ABSENCE_OPPORTUNITY_TRANSFER_CONDITIONAL_NO_INJURY_PROBABILITY";

const round = (value, digits = 1) => Math.round(value * 10 ** digits) / 10 ** digits;
const finite = value => (Number.isFinite(value) ? value : null);

/** rows: [{ id, oppsPerGame, games, pointsPerOpp }] of one team's RBs over the window. */
export function classifyBackfield(rows = []) {
  const eligible = rows.filter(row => row && finite(row.oppsPerGame) !== null).sort((a, b) => b.oppsPerGame - a.oppsPerGame);
  const [rb1, ...others] = eligible;
  if (!rb1 || rb1.games < 2 || rb1.oppsPerGame <= 0) return null;
  const backups = others.map((row, index) => ({ ...row,
    role: index > 0 ? "RB3" : row.oppsPerGame >= COMMITTEE_RATIO * rb1.oppsPerGame ? "COMMITTEE" : "SUCCESSOR" }));
  return { rb1, backups };
}

/** Weekly points if RB1 is out. model = calibration ({ byRole: { ROLE: { absorbedMedian } }, leaguePpo }). */
export function conditionalWeekly(backup, rb1, model) {
  const absorbed = Math.max(0, model?.byRole?.[backup.role]?.absorbedMedian ?? 0);
  const opps = backup.oppsPerGame + absorbed * rb1.oppsPerGame;
  const seen = backup.totalOpps ?? backup.oppsPerGame * HANDCUFF_WINDOW;
  const own = finite(backup.pointsPerOpp);
  const ppo = own === null ? model.leaguePpo : (own * seen + model.leaguePpo * PPO_SHRINK_OPPORTUNITIES) / (seen + PPO_SHRINK_OPPORTUNITIES);
  return { weekly: round(opps * ppo), opps: round(opps), pointsPerOpp: round(ppo, 2), absorbed };
}

/**
 * League-wide board. usagePlayers: getUsageReport rows (playerId, position, team, games, opportunities,
 * ppg). players: Map id -> { name, nflTeam, injuryStatus }. holders: Map id -> { type: "MINE"|"RIVAL", teamName }
 * (absent = free agent). playoffGames: Map team -> [{ week, opponent }]. Returns one row per backup, best
 * conditional estimate first.
 */
export function buildHandcuffBoard({ usagePlayers = [], players = new Map(), holders = new Map(), model, freeAgentIds = null, playoffGames = new Map() } = {}) {
  if (!model?.byRole) return { rows: [], teams: 0, status: "CALIBRATION_UNAVAILABLE" };
  const byTeam = new Map();
  for (const row of usagePlayers) {
    if (row?.position !== "RB") continue;
    const meta = players.get(String(row.playerId)) || {};
    const team = meta.nflTeam ?? row.team;
    if (!team || (meta.nflTeam && row.team && meta.nflTeam !== row.team)) continue; // moved team: old role not his new one
    const oppsPerGame = finite(row.opportunities) !== null ? row.opportunities * Math.min(row.games, HANDCUFF_WINDOW) / HANDCUFF_WINDOW : null;
    const totalOpps = finite(row.opportunities) !== null ? row.opportunities * row.games : null;
    byTeam.set(team, [...(byTeam.get(team) || []), { id: String(row.playerId), oppsPerGame, totalOpps, games: row.games,
      pointsPerOpp: row.opportunities > 0 ? row.ppg / row.opportunities : null }]);
  }
  const rows = [];
  for (const [team, group] of byTeam) {
    // A backup listed absent (Out, IR, PUP, Sus, Doubtful…) cannot inherit the role: he leaves the board and
    // the next man up is classified in his place. The RB1 stays: his absence is the scenario itself.
    const first = classifyBackfield(group);
    if (!first) continue;
    const absent = first.backups.filter(row => isAbsentStatus(players.get(row.id)?.injuryStatus));
    const backfield = absent.length ? classifyBackfield(group.filter(row => !absent.some(gone => gone.id === row.id))) : first;
    if (!backfield) continue;
    const skipped = absent.map(row => ({ sleeperId: row.id, name: players.get(row.id)?.name ?? `#${row.id}`, injuryStatus: players.get(row.id)?.injuryStatus }));
    const rb1Meta = players.get(backfield.rb1.id) || {};
    for (const backup of backfield.backups) {
      const meta = players.get(backup.id) || {};
      const holder = holders.get(backup.id) || (freeAgentIds && !freeAgentIds.has(backup.id) ? { type: "UNAVAILABLE" } : { type: "FREE_AGENT" });
      const estimate = conditionalWeekly(backup, backfield.rb1, model);
      rows.push({ nflTeam: team, role: backup.role,
        rb1: { sleeperId: backfield.rb1.id, name: rb1Meta.name ?? `#${backfield.rb1.id}`, injuryStatus: rb1Meta.injuryStatus ?? null,
          oppsPerGame: round(backfield.rb1.oppsPerGame), holder: holders.get(backfield.rb1.id) ?? { type: "FREE_AGENT" } },
        backup: { sleeperId: backup.id, name: meta.name ?? `#${backup.id}`, injuryStatus: meta.injuryStatus ?? null, oppsPerGame: round(backup.oppsPerGame) },
        holder, currentWeekly: round(backup.oppsPerGame * (backup.pointsPerOpp ?? 0)), conditionalWeekly: estimate.weekly,
        conditionalOpps: estimate.opps, unavailableAhead: skipped, playoffGames: playoffGames.get(team) || [], basis: HANDCUFF_FINDER_BASIS, calibrated: true, priced: false });
    }
  }
  rows.sort((a, b) => b.conditionalWeekly - a.conditionalWeekly);
  return { rows, teams: byTeam.size, status: "OK" };
}

const ALERT_STATUSES = new Set(["Questionable", "Doubtful", "Out", "IR", "PUP", "Sus"]);
const ONGOING_STATUSES = new Set(["Out", "IR", "PUP", "Sus"]);
const pts = value => `${value} ${Math.abs(value) < 2 ? "pt" : "pts"}/sem`;

/**
 * The board seen from one roster. available = free-agent SUCCESSOR/COMMITTEE backups, with the gain to my
 * optimal lineup if he is added and his RB1 misses a week (conditional, never priced), the likeliest cut
 * (first decision-engine drop candidate, cost unknown when not ranked) and his team's playoff games.
 * mine = backups I already hold. buildLineupTotal(pool) = projected optimal lineup total of a player list,
 * each player carrying rosPpg (injected: trade-score's buildProjectedLineup in production).
 */
export function rankHandcuffsForRoster(board, { roster = [], rosterId = null, cut = null, buildLineupTotal, limit = 8 } = {}) {
  const rows = board?.rows || [];
  // What he adds to my optimal lineup in the absence scenario (rest of my roster without him, with vs
  // without him at his conditional rate): never negative, never counts a player I hold twice.
  const withGain = row => {
    const candidate = { sleeperId: row.backup.sleeperId, name: row.backup.name, position: "RB", nflTeam: row.nflTeam, rosPpg: row.conditionalWeekly };
    const others = roster.filter(player => String(player.sleeperId) !== row.backup.sleeperId);
    const rb1Alert = ALERT_STATUSES.has(row.rb1.injuryStatus) ? row.rb1.injuryStatus : null;
    return { ...row, contingencyGain: round(buildLineupTotal([...others, candidate]) - buildLineupTotal(others)), rb1Alert,
      // RB1 already out: Sleeper's week projection already prices the absence and wins over this estimate.
      absenceOngoing: ONGOING_STATUSES.has(rb1Alert) };
  };
  const freeBackups = rows.filter(row => row.holder.type === "FREE_AGENT" && row.role !== "RB3").map(withGain);
  // No lineup gain for me but still the next man up: watch list (or a block against a rival).
  const noGain = freeBackups.filter(row => !(row.contingencyGain > 0)).slice(0, limit);
  const available = freeBackups
    .filter(row => row.contingencyGain > 0)
    .sort((a, b) => Number(Boolean(b.rb1Alert)) - Number(Boolean(a.rb1Alert)) || b.contingencyGain - a.contingencyGain).slice(0, limit);
  const mine = rows.filter(row => row.holder.type === "ROSTERED" && rosterId !== null && String(row.holder.rosterId) === String(rosterId)).map(withGain);
  return { available, noGain, mine, cut: cut ? { name: cut.name, costPerWeek: cut.ranked === false ? null : cut.totalCostPerWeek ?? null } : null,
    teamsCovered: board?.teams ?? 0, status: board?.status ?? "UNAVAILABLE" };
}

export function formatHandcuffFinder(result) {
  if (!result || result.status !== "OK") return ["Handcuff Finder indisponible (calibration ou usage manquant)."];
  const games = row => (row.playoffGames?.length ? ` · playoffs ${row.playoffGames.map(g => `S${g.week} ${g.opponent}`).join(", ")}` : "");
  const role = row => (row.role === "SUCCESSOR" ? "successeur direct" : row.role === "COMMITTEE" ? "comité" : "RB3");
  const promoted = row => (row.unavailableAhead?.length ? ` (promu : ${row.unavailableAhead.map(p => `${p.name} ${p.injuryStatus}`).join(", ")} indisponible ; rôle et estimation d'un remplaçant peu utilisé, plus incertains)` : "");
  const line = row => `${row.rb1Alert ? `⚠ ${row.rb1.name} ${row.rb1Alert} · ` : ""}${row.backup.name} (${row.nflTeam}, ${role(row)} de ${row.rb1.name})${promoted(row)} : ${pts(row.currentWeekly)} aujourd'hui, ${pts(row.conditionalWeekly)} si ${row.rb1.name} est absent ; pour toi +${pts(row.contingencyGain)} cette semaine-là${row.absenceOngoing ? " (absence en cours : la projection Sleeper de la semaine fait foi)" : ""}${games(row)}.`;
  const cut = result.cut ? `Coupe la plus probable : ${result.cut.name} (coût ${result.cut.costPerWeek === null ? "inconnu" : pts(result.cut.costPerWeek)}).` : "Coupe : aucune désignée par le moteur.";
  return [
    `${result.teamsCovered} backfields NFL lus (opportunités des 3 derniers matchs). Estimation conditionnelle Adineu calibrée sur les absences de RB1 2021–2025, sans probabilité de blessure : jamais ajoutée au gain, à l'enchère ni au coût de coupe. Disponibilité à confirmer dans Sleeper.`,
    ...(result.available.length ? result.available.map(line) : ["Aucun handcuff agent libre n'améliorerait ta lineup en cas d'absence de son RB1."]),
    ...(result.available.length ? [cut] : []),
    ...(result.noGain?.length ? [`Successeurs libres sans gain pour ta lineup (veille ou blocage d'un rival) : ${result.noGain.map(row => `${row.backup.name} (${row.nflTeam}, ${pts(row.conditionalWeekly)} si ${row.rb1.name} est absent${row.rb1Alert ? `, ${row.rb1.name} ${row.rb1Alert}` : ""}${row.unavailableAhead?.length ? `, promu après ${row.unavailableAhead.map(p => p.name).join(", ")}` : ""})`).join(" ; ")}.`] : []),
    ...result.mine.map(row => `Déjà chez toi : ${line(row)}`)
  ];
}
