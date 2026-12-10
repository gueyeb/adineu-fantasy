/** Live FantasyPros ROS PPR consensus for the private Coach (ADIN-22). In-process cache, nothing stored. */
import { parseRosEcrData, matchRosRanks, ROS_POSITIONS } from "../public/assets/expert-consensus.js";
import { getPlayersIndex } from "./league-context.js";

const PATHS = { QB: "ros-qb", RB: "ros-ppr-rb", WR: "ros-ppr-wr", TE: "ros-ppr-te" };
export const EXPERT_ROS_TTL_MS = 6 * 3_600_000;
let cached = null;

export async function getExpertRos({ season, fetchImpl = fetch, now = () => Date.now(), index = null, forceRefresh = false } = {}) {
  if (!forceRefresh && cached && cached.season === season && now() - cached.at < EXPERT_ROS_TTL_MS) return cached.value;
  const players = index ?? await getPlayersIndex({ fetchImpl });
  const rows = [], sources = [];
  for (const position of ROS_POSITIONS) {
    try {
      const response = await fetchImpl(`https://www.fantasypros.com/nfl/rankings/${PATHS[position]}.php`, { headers: { "User-Agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(20000) });
      if (!response.ok) throw Error("ECR_HTTP_FAILED");
      const data = parseRosEcrData(await response.text(), { season, position });
      sources.push({ position, status: "OK", totalExperts: Number(data.total_experts) || null, lastUpdated: data.last_updated ?? null });
      rows.push(...data.players.map(row => ({ name: row.player_name, team: row.player_team_id, position: row.player_position_id, rank: row.rank_ecr })));
    } catch { sources.push({ position, status: "ABSENT", reason: "SOURCE_FAILED" }); }
  }
  const ok = sources.filter(source => source.status === "OK");
  const { ranks, unmatched } = matchRosRanks(rows, players);
  const value = !ok.length ? { ranks: [], reason: "SOURCE_FAILED", sources }
    : { ranks, unmatched, sources, fetchedAt: new Date(now()).toISOString(),
      lastUpdated: ok.map(source => source.lastUpdated).filter(Boolean).sort().at(-1) ?? null,
      totalExperts: Math.min(...ok.map(source => source.totalExperts ?? Infinity)) };
  if (Number.isFinite(value.totalExperts) === false) value.totalExperts = null;
  // A failed fetch is not cached: the next Coach call retries.
  if (ok.length) cached = { season, at: now(), value };
  return value;
}
