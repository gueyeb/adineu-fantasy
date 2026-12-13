import { buildProjectedLineup } from "../public/assets/trade-score.js";
import { rankHandcuffsForRoster, formatHandcuffFinder } from "../public/assets/handcuff-finder.js";

/**
 * Handcuff Finder seen from the followed roster (docs/prd-handcuff-finder.md). Display only: never changes
 * the plan, its coherence or the n8n bulletin. board = getHandcuffBoard() (null when unavailable).
 */
export function buildCoachHandcuffs({ decisionContext, board }) {
  if (!board) return { status: "UNAVAILABLE", available: [], mine: [], cut: null, teamsCovered: 0 };
  const team = decisionContext?.myTeam || {};
  const roster = [...(team.starters || []).map(entry => entry.player), ...(team.bench || [])].filter(player => player && player.sleeperId != null);
  const buildLineupTotal = pool => buildProjectedLineup(pool, { estimate: player => (Number.isFinite(player.rosPpg) ? player.rosPpg : 0) }).total;
  return { ...rankHandcuffsForRoster(board, { roster, rosterId: team.rosterId ?? null, cut: decisionContext?.teamDiagnosis?.dropCandidates?.[0] ?? null, buildLineupTotal }),
    dataWeeks: board.weeks ?? [], generatedAt: board.generatedAt ?? null };
}

export function formatCoachHandcuffs(result) {
  if (!result) return "";
  return `\n\nHANDCUFF FINDER — TOUTE LA NFL (affichage seul, hors gain)\n${formatHandcuffFinder(result).join("\n")}`;
}
