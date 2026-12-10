/**
 * Private expert ROS consensus (ADIN-22). FantasyPros rest-of-season PPR rankings are a complementary
 * signal shown next to the engine, never inside it: no projection, gain, bid or class changes. Third-party
 * rankings stay private (Coach only, never a public page or /api/context).
 */
import { normalizeName, teamCode } from "./expert-benchmark.js?v=664476f950";

export const ROS_POSITIONS = ["QB", "RB", "WR", "TE"];
/** Expert rank considered "startable" per position (12-team league, 1 QB, 2 RB, 2 WR, 1 TE, 1 FLEX). */
export const ROS_DIVERGENCE_TOP_N = { QB: 14, RB: 30, WR: 36, TE: 14 };

export function parseRosEcrData(html, { season, position }) {
  const start = String(html).match(/\bvar\s+ecrData\s*=\s*/);
  if (!start) throw Error("ECR_DATA_MISSING");
  const offset = start.index + start[0].length;
  let depth = 0, quoted = false, escaped = false, end = offset;
  for (; end < html.length; end++) {
    const char = html[end];
    if (quoted) { if (escaped) escaped = false; else if (char === "\\") escaped = true; else if (char === '"') quoted = false; }
    else if (char === '"') quoted = true;
    else if (char === "{") depth++;
    else if (char === "}" && --depth === 0) break;
  }
  const data = JSON.parse(html.slice(offset, end + 1));
  const ppr = position === "QB" || data.scoring === "PPR";
  if (data.sport !== "NFL" || String(data.ranking_type_name).toLowerCase() !== "ros" || Number(data.year) !== season || data.position_id !== position || !ppr || !Array.isArray(data.players)) {
    throw Error("ECR_ROS_CONTRACT_MISMATCH");
  }
  return data;
}

/** Name + team + position must designate exactly one Sleeper player; ambiguous or unknown rows are dropped. */
export function matchRosRanks(rows = [], index = new Map()) {
  const identities = new Map();
  const key = (name, team, position) => JSON.stringify([normalizeName(name), teamCode(team), position]);
  for (const [id, player] of index) {
    if (!ROS_POSITIONS.includes(player.position)) continue;
    const identity = key(player.name, player.nflTeam, player.position);
    identities.set(identity, [...(identities.get(identity) ?? []), String(id)]);
  }
  const ranks = [];
  let unmatched = 0;
  for (const row of rows) {
    const candidates = identities.get(key(row.name, row.team, row.position));
    if (candidates?.length !== 1 || !(Number(row.rank) > 0)) { unmatched++; continue; }
    ranks.push({ sleeperId: candidates[0], name: row.name, position: row.position, rank: Number(row.rank) });
  }
  return { ranks, unmatched };
}

/**
 * Free agents the experts rank as startable rest of season while the engine leaves them off the board,
 * classifies them IGNORE/UNDETERMINED or finds no positive net gain. `rosteredIds` = every league roster.
 */
export function buildExpertConsensus({ ros = null, boardRows = [], rosteredIds = new Set(), topN = ROS_DIVERGENCE_TOP_N } = {}) {
  if (!ros?.ranks?.length) return { status: "UNAVAILABLE", reason: ros?.reason ?? "NO_EXPERT_ROS_DATA", divergences: [] };
  const board = new Map(boardRows.filter(row => row?.sleeperId != null).map(row => [String(row.sleeperId), row]));
  const divergences = ros.ranks
    .filter(row => row.rank <= (topN[row.position] ?? 0) && !rosteredIds.has(String(row.sleeperId)))
    .map(row => {
      const engine = board.get(String(row.sleeperId));
      const action = engine?.waiver?.decision?.recommendedAction ?? engine?.recommendedAction ?? null;
      const netGain = engine?.waiver?.fit?.netGainTotal ?? engine?.netGainTotal ?? null;
      const status = !engine ? "ABSENT_FROM_BOARD" : ["IGNORE", "UNDETERMINED"].includes(action) ? `ENGINE_${action}`
        : !(Number.isFinite(netGain) && netGain > 0) ? "NO_POSITIVE_NET_GAIN" : null;
      return status ? { ...row, status, action, netGain: Number.isFinite(netGain) ? netGain : null } : null;
    })
    .filter(Boolean)
    .sort((a, b) => a.rank / (topN[a.position] ?? 1) - b.rank / (topN[b.position] ?? 1));
  return { status: "AVAILABLE", source: "fantasypros-ros-ppr", fetchedAt: ros.fetchedAt ?? null, lastUpdated: ros.lastUpdated ?? null,
    totalExperts: ros.totalExperts ?? null, unmatched: ros.unmatched ?? 0, topN, divergences, affectsDecision: false };
}

const STATUS_TEXT = { ABSENT_FROM_BOARD: "absent du board", ENGINE_IGNORE: "IGNORE pour le moteur", ENGINE_UNDETERMINED: "non déterminé par le moteur", NO_POSITIVE_NET_GAIN: "sans gain net pour Boukki" };

export function formatExpertConsensus(consensus) {
  if (!consensus) return "";
  const lines = ["", "CONSENSUS EXPERTS ROS (privé, signal complémentaire — ne change aucune décision)"];
  if (consensus.status !== "AVAILABLE") return [...lines, `Indisponible : ${consensus.reason}.`].join("\n");
  const experts = consensus.totalExperts ? `${consensus.totalExperts} experts` : "experts";
  lines.push(`Source : FantasyPros ROS PPR (${experts}, mise à jour ${consensus.lastUpdated ?? "n/d"}).`);
  if (!consensus.divergences.length) return [...lines, "Aucun agent libre classé titularisable par les experts n'est écarté par le moteur."].join("\n");
  for (const row of consensus.divergences.slice(0, 8)) {
    lines.push(`• ${row.name} ${row.position} — rang expert ${row.position}${row.rank} ; ${STATUS_TEXT[row.status]}${row.netGain !== null ? ` (net ${row.netGain} ${Math.abs(row.netGain) < 2 ? "pt" : "pts"})` : ""}. À vérifier : valeur marché ≠ utilité pour Boukki.`);
  }
  if (consensus.divergences.length > 8) lines.push(`… +${consensus.divergences.length - 8} autres.`);
  return lines.join("\n");
}
