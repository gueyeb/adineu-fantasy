import { buildProjectedLineup } from "./trade-score.js?v=7c8a9fb427";

/**
 * Handcuff contingency for the followed roster (ADIN-21). Pairs = two RBs of the same NFL team both on
 * the roster; the starter is the one with the higher rest-of-season rate. For each pair:
 * - standaloneGain: what the handcuff adds to the optimal lineup today (starter healthy);
 * - contingencyGain: what he adds if the starter is out (lineup without the starter, with vs without him).
 * Both use the handcuff's current rate, so contingencyGain is a lower bound (his role would grow) and
 * no injury probability is applied: display only, never added to a gain, a bid or a cut cost.
 * Playoff weeks have no bye, so one weekly figure covers each of them.
 */
export const HANDCUFF_BASIS = "LINEUP_DELTA_AT_CURRENT_RATE_NO_INJURY_PROBABILITY";

const rate = player => (Number.isFinite(player?.rosPpg) ? player.rosPpg : null);
const idOf = player => String(player.sleeperId);
const round = value => Math.round(value * 10) / 10;
const pts = value => `${value} ${Math.abs(value) < 2 ? "pt" : "pts"}/sem`;

export function buildHandcuffContingency(roster = [], { weeks = [] } = {}) {
  const players = roster.filter(player => player && player.sleeperId != null);
  const estimate = player => rate(player) ?? 0;
  const total = pool => buildProjectedLineup(pool, { estimate }).total;
  const without = (pool, ...ids) => pool.filter(player => !ids.includes(idOf(player)));
  const byTeam = new Map();
  for (const player of players.filter(row => row.position === "RB" && row.nflTeam)) {
    byTeam.set(player.nflTeam, [...(byTeam.get(player.nflTeam) || []), player]);
  }
  const pairs = [];
  for (const group of byTeam.values()) {
    if (group.length < 2) continue;
    const [starter, ...backups] = [...group].sort((a, b) => (rate(b) ?? -1) - (rate(a) ?? -1));
    for (const handcuff of backups) {
      const covered = rate(starter) !== null && rate(handcuff) !== null;
      const standaloneGain = covered ? round(total(players) - total(without(players, idOf(handcuff)))) : null;
      const healthyless = without(players, idOf(starter));
      const contingencyGain = covered ? round(total(healthyless) - total(without(healthyless, idOf(handcuff)))) : null;
      pairs.push({ starter: { sleeperId: idOf(starter), name: starter.name, rosPpg: rate(starter) },
        handcuff: { sleeperId: idOf(handcuff), name: handcuff.name, rosPpg: rate(handcuff) },
        nflTeam: starter.nflTeam, standaloneGain, contingencyGain,
        contingencyPremium: covered ? round(contingencyGain - standaloneGain) : null,
        weeks, basis: HANDCUFF_BASIS, lowerBound: true, calibrated: false, priced: false });
    }
  }
  return pairs;
}

export function formatHandcuffContingency(pairs = []) {
  if (!pairs.length) return ["Aucune paire handcuff (deux RB de la même équipe NFL) dans le roster."];
  const span = weeks => (weeks.length ? `S${weeks[0]}–${weeks.at(-1)}` : "playoffs");
  return pairs.map(pair => pair.contingencyGain === null
    ? `${pair.handcuff.name} (protection de ${pair.starter.name}, ${pair.nflTeam}) : valeur non chiffrée (projection manquante).`
    : `${pair.handcuff.name} (protection de ${pair.starter.name}, ${pair.nflTeam}) : apport autonome ${pts(pair.standaloneGain)} ; si ${pair.starter.name} est absent, ${pts(pair.contingencyGain)} (${span(pair.weeks)}, borne basse à son rythme actuel, sans probabilité de blessure, jamais ajoutée au gain).`);
}

/**
 * Outside handcuffs: for each RB starting in my optimal lineup, the best-rated other RB of his NFL team
 * not on my roster, who holds him (rival team or free agent) and what he would add if the starter is
 * out (lineup without the starter, with vs without him, at his current rate). Same caveats: lower bound,
 * no injury probability, never priced. A rival-held handcuff is reachable by trade only.
 */
export function locateStarterHandcuffs(roster = [], { leagueTeams = [], freeAgents = [] } = {}) {
  const players = roster.filter(player => player && player.sleeperId != null);
  const mine = new Set(players.map(idOf));
  const estimate = player => rate(player) ?? 0;
  const lineup = pool => buildProjectedLineup(pool, { estimate });
  const starters = new Set(lineup(players).slots.map(slot => slot.sleeperId).filter(Boolean).map(String));
  const outside = [
    ...leagueTeams.flatMap(team => [...(team.declaredStarters || []).map(slot => slot.player), ...(team.bench || []), ...(team.ir || [])]
      .filter(Boolean).map(player => ({ player, holder: { type: "RIVAL", teamName: team.teamName ?? null, owner: team.owner ?? null } }))),
    ...freeAgents.filter(Boolean).map(player => ({ player, holder: { type: "FREE_AGENT" } }))
  ].filter(({ player }) => player.sleeperId != null && !mine.has(idOf(player)) && player.position === "RB");
  return players.filter(player => player.position === "RB" && player.nflTeam && starters.has(idOf(player))).flatMap(starter => {
    const [best] = outside.filter(({ player }) => player.nflTeam === starter.nflTeam).sort((a, b) => (rate(b.player) ?? -1) - (rate(a.player) ?? -1));
    if (!best) return [];
    const withoutStarter = players.filter(player => idOf(player) !== idOf(starter));
    const covered = rate(starter) !== null && rate(best.player) !== null;
    return [{ starter: { sleeperId: idOf(starter), name: starter.name, rosPpg: rate(starter) },
      handcuff: { sleeperId: idOf(best.player), name: best.player.name, rosPpg: rate(best.player) }, nflTeam: starter.nflTeam, holder: best.holder,
      contingencyGain: covered ? round(lineup([...withoutStarter, best.player]).total - lineup(withoutStarter).total) : null,
      route: best.holder.type === "FREE_AGENT" ? "WAIVER_OR_FREE_ADD" : "TRADE_ONLY",
      // Rated above my starter: the lead back of a shared backfield, not his insurance.
      role: covered && rate(best.player) > rate(starter) ? "LEAD_BACK" : "BACKUP",
      basis: HANDCUFF_BASIS, lowerBound: true, calibrated: false, priced: false }];
  });
}

export function formatStarterHandcuffs(rows = []) {
  return rows.map(row => {
    if (row.role === "LEAD_BACK") return `${row.starter.name} (${row.nflTeam}) : rôle partagé avec ${row.handcuff.name}, mieux projeté (${row.handcuff.rosPpg} contre ${row.starter.rosPpg} pts/sem) ; ce n'est pas une protection, aucune valeur conditionnelle affichée.`;
    const where = row.holder.type === "FREE_AGENT" ? "agent libre" : `détenu par ${row.holder.teamName}${row.holder.owner ? ` (@${row.holder.owner})` : ""}, accessible par trade seulement`;
    const value = row.contingencyGain === null ? "valeur non chiffrée (projection manquante)" : `si ${row.starter.name} est absent, il t'apporterait ${pts(row.contingencyGain)} (borne basse, sans probabilité de blessure, hors gain)`;
    return `Protection de ${row.starter.name} (${row.nflTeam}) : ${row.handcuff.name}, ${where} ; ${value}.`;
  });
}
