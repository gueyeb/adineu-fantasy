/**
 * Recommended moves grouped by the roster player to cut (ADIN-22): "if I drop X, who are my best
 * replacements?". Pure regrouping of each waiver row's ranked cut scenarios (`waiver.fit.dropCandidates`,
 * up to three per candidate): no new valuation. Unranked scenarios (coverage gaps) stay listed apart and
 * are never sorted as if their net gain were 0. Personal net gain (roster fit) leads; market score is shown
 * beside it, never mixed in.
 */
const finite = value => typeof value === "number" && Number.isFinite(value);
// Equal net gains (common late in the season) are ordered by the engine's action, then by market score.
const ACTION_ORDER = ["ADD_NOW", "CLAIM_IF_CHEAP", "WATCH", "UNDETERMINED"];
const actionRank = action => (ACTION_ORDER.includes(action) ? ACTION_ORDER.indexOf(action) : ACTION_ORDER.length);

export function buildMovesByCut(rows = [], { myPlayers = [], limit = 5 } = {}) {
  const roster = new Map(myPlayers.filter(player => player?.sleeperId != null).map(player => [String(player.sleeperId), player]));
  const byCut = new Map();
  for (const row of rows) {
    const scenarios = row?.waiver?.fit?.dropCandidates || row?.dropCandidates || [];
    for (const [rank, scenario] of scenarios.entries()) {
      if (scenario?.sleeperId == null) continue;
      const id = String(scenario.sleeperId);
      const ranked = finite(scenario.netGainTotal) && scenario.ranked !== false;
      const move = { sleeperId: String(row.sleeperId), name: row.name, position: row.position, nflTeam: row.nflTeam ?? null,
        netGainTotal: ranked ? scenario.netGainTotal : null, ranked, cutRank: rank + 1,
        action: row.waiver?.decision?.recommendedAction ?? row.recommendedAction ?? null,
        acquisitionMode: row.waiver?.acquisitionMode ?? row.acquisitionMode ?? null,
        marketScore: finite(row.marketScore) ? row.marketScore : null,
        playoffCutLossTotal: finite(scenario.playoffCutLossTotal) ? scenario.playoffCutLossTotal : null };
      const entry = byCut.get(id) || { cut: { sleeperId: id, name: scenario.name ?? roster.get(id)?.name ?? null, position: scenario.position ?? roster.get(id)?.position ?? null }, moves: [] };
      entry.moves.push(move);
      byCut.set(id, entry);
    }
  }
  return [...byCut.values()].map(entry => {
    // IGNORE moves are counted, not listed: the engine already found no reason to make them.
    const ignored = entry.moves.filter(move => move.ranked && move.action === "IGNORE");
    const ranked = entry.moves.filter(move => move.ranked && move.action !== "IGNORE").sort((a, b) => b.netGainTotal - a.netGainTotal
      || actionRank(a.action) - actionRank(b.action) || (b.marketScore ?? -1) - (a.marketScore ?? -1) || a.cutRank - b.cutRank || a.name.localeCompare(b.name));
    const unranked = entry.moves.filter(move => !move.ranked);
    return { cut: entry.cut, best: ranked.slice(0, limit), rankedCount: ranked.length, ignoredCount: ignored.length, unrankedCount: unranked.length,
      bestNetGain: ranked[0]?.netGainTotal ?? null };
  }).sort((a, b) => (b.bestNetGain ?? -Infinity) - (a.bestNetGain ?? -Infinity) || String(a.cut.name).localeCompare(String(b.cut.name)));
}

const signed = value => `${value > 0 ? "+" : ""}${value}`;

export function formatMovesByCut(groups = []) {
  if (!groups.length) return ["Aucune coupe comparée sur le board."];
  return groups.map(group => {
    const moves = group.best.map(move => `${move.name} ${move.position}${move.nflTeam ? ` ${move.nflTeam}` : ""} net ${signed(move.netGainTotal)} ${Math.abs(move.netGainTotal) < 2 ? "pt" : "pts"}${move.action ? ` [${move.action}]` : ""}${move.marketScore !== null ? ` · marché ${move.marketScore}` : ""}`).join(" ; ");
    const more = group.rankedCount - group.best.length;
    const rest = more > 0 ? ` (+${more} autre${more > 1 ? "s" : ""})` : "";
    const ignored = group.ignoredCount ? ` ; ${group.ignoredCount} écarté${group.ignoredCount > 1 ? "s" : ""} (IGNORE)` : "";
    const unranked = group.unrankedCount ? ` ; ${group.unrankedCount} non classé${group.unrankedCount > 1 ? "s" : ""} (couverture incomplète)` : "";
    return `Si tu coupes ${group.cut.name}${group.cut.position ? ` (${group.cut.position})` : ""} : ${moves || "aucun remplaçant retenu"}${rest}${ignored}${unranked}.`;
  });
}
