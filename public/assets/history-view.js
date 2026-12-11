/**
 * Pure view-model builders for Lot H1 — Historique (/history/).
 *
 * No DOM, no network. Consumes verified Yahoo archive data (`yahoo-history.json`)
 * and trade ledger outputs (`buildTradeRanking`, `buildTradeRecords`) without
 * altering underlying numbers or inventing points across manager absences.
 */

export function normalizeHistoryTeam(name) {
  return String(name || "").trim().replace(/\s+/g, " ").toLowerCase();
}

/** Alphabetical list of confirmed managers (never an implicit ranking). */
export function listArchiveManagers(data) {
  return (data?.managerHistory || [])
    .map(entry => entry.manager)
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b, "fr"));
}

/** Pick saved team's canonical manager if matched; otherwise latest champion or first alphabetically. */
export function pickDefaultHistoryManager(data, savedTeam = null) {
  const history = data?.managerHistory || [];
  if (!history.length) return null;

  if (savedTeam && (savedTeam.manager || savedTeam.team)) {
    const wantedManager = normalizeHistoryTeam(savedTeam.manager);
    const wantedTeam = normalizeHistoryTeam(savedTeam.team);
    const byManager = wantedManager
      ? history.find(entry => normalizeHistoryTeam(entry.manager) === wantedManager)
      : null;
    if (byManager) return byManager.manager;

    const byTeam = wantedTeam
      ? history.find(entry => Object.values(entry.seasons || {}).some(name => normalizeHistoryTeam(name) === wantedTeam))
      : null;
    if (byTeam) return byTeam.manager;
  }

  const latestChampion = data?.seasons?.[0]?.champion?.manager;
  if (latestChampion && history.some(entry => entry.manager === latestChampion)) {
    return latestChampion;
  }
  return listArchiveManagers(data)[0] || null;
}

/** Format a list of absent years concisely in French (e.g. "2019 et 2022–2025"). */
export function formatYearRanges(years) {
  const sorted = [...new Set((years || []).map(Number).filter(Number.isFinite))].sort((a, b) => a - b);
  if (!sorted.length) return "";
  const ranges = [];
  let start = sorted[0];
  let end = sorted[0];
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i] === end + 1) {
      end = sorted[i];
    } else {
      ranges.push(start === end ? String(start) : `${start}–${end}`);
      start = sorted[i];
      end = sorted[i];
    }
  }
  ranges.push(start === end ? String(start) : `${start}–${end}`);
  if (ranges.length === 1) return ranges[0];
  return `${ranges.slice(0, -1).join(", ")} et ${ranges.at(-1)}`;
}

/**
 * Build the year-by-year final rank path for a single confirmed manager.
 *
 * Contiguous presence runs are split into separate `segments` so rendering
 * draws breaks across absences and never interpolates missing seasons.
 */
export function buildManagerAnnualPathModel(data, managerName) {
  const seasonsAsc = [...(data?.seasons || [])].sort((a, b) => a.year - b.year);
  const years = seasonsAsc.map(season => season.year);
  const maxRank = Math.max(12, ...seasonsAsc.map(season => Number(season.teamCount || season.teams?.length || 12)));
  const profile = (data?.managerHistory || []).find(entry => entry.manager === managerName) || null;

  if (!profile || !years.length) {
    return {
      manager: managerName || null,
      years,
      periodLabel: years.length ? `${years[0]}–${years.at(-1)}` : "Archive indisponible",
      maxRank,
      points: [],
      segments: [],
      absentYears: years,
      seasonsPlayed: 0,
      totalSeasons: years.length,
      titles: 0,
      podiums: 0,
      bestRank: null,
      bestYears: [],
      worstRank: null,
      worstYears: [],
      uniqueTeamNames: [],
      regularRecord: { wins: 0, losses: 0, ties: 0 },
      synthesis: "Aucun parcours archivé trouvé pour ce manager."
    };
  }

  const points = seasonsAsc.map((season, index) => {
    const teamName = profile.seasons?.[String(season.year)] || null;
    const teamCount = Number(season.teamCount || season.teams?.length || 12);
    if (!teamName) {
      return {
        index,
        year: season.year,
        present: false,
        team: null,
        rank: null,
        teamCount,
        wins: null,
        losses: null,
        ties: null,
        pf: null,
        pa: null,
        champion: false,
        podium: false
      };
    }
    const targetKey = normalizeHistoryTeam(teamName);
    const teamRow = (season.teams || []).find(item => normalizeHistoryTeam(item.team) === targetKey) || null;
    const rank = teamRow ? Number(teamRow.rank) : null;
    return {
      index,
      year: season.year,
      present: Boolean(teamRow && Number.isFinite(rank)),
      team: teamRow ? teamRow.team : teamName,
      rank,
      teamCount,
      wins: teamRow ? Number(teamRow.wins) : null,
      losses: teamRow ? Number(teamRow.losses) : null,
      ties: teamRow ? Number(teamRow.ties || 0) : null,
      pf: teamRow ? Number(teamRow.pf) : null,
      pa: teamRow ? Number(teamRow.pa) : null,
      champion: rank === 1,
      podium: rank !== null && rank <= 3
    };
  });

  // Split contiguous present seasons so gaps remain broken on the SVG curve.
  const segments = [];
  let current = [];
  for (const point of points) {
    if (point.present) {
      current.push(point);
    } else if (current.length) {
      segments.push(current);
      current = [];
    }
  }
  if (current.length) segments.push(current);

  const presentPoints = points.filter(point => point.present);
  const absentYears = points.filter(point => !point.present).map(point => point.year);
  const titles = presentPoints.filter(point => point.champion).length;
  const podiums = presentPoints.filter(point => point.podium).length;
  const bestRank = presentPoints.length ? Math.min(...presentPoints.map(point => point.rank)) : null;
  const worstRank = presentPoints.length ? Math.max(...presentPoints.map(point => point.rank)) : null;
  const bestYears = bestRank === null ? [] : presentPoints.filter(point => point.rank === bestRank).map(point => point.year);
  const worstYears = worstRank === null ? [] : presentPoints.filter(point => point.rank === worstRank).map(point => point.year);

  const uniqueTeamNames = [...new Map(presentPoints.map(point => [normalizeHistoryTeam(point.team), point.team])).values()];
  const regularRecord = presentPoints.reduce(
    (acc, point) => ({
      wins: acc.wins + (point.wins || 0),
      losses: acc.losses + (point.losses || 0),
      ties: acc.ties + (point.ties || 0)
    }),
    { wins: 0, losses: 0, ties: 0 }
  );

  const periodLabel = `${years[0]}–${years.at(-1)}`;
  const presencePart = `${profile.manager} a disputé ${presentPoints.length} saison${presentPoints.length > 1 ? "s" : ""} sur ${years.length} (${periodLabel})`;
  const absencePart = absentYears.length ? `, absent en ${formatYearRanges(absentYears)}` : "";
  const titlePart = titles > 0
    ? ` : ${titles} titre${titles > 1 ? "s" : ""} (${bestYears.join(", ")}) et ${podiums} podium${podiums > 1 ? "s" : ""}`
    : bestRank !== null
      ? ` : meilleur rang final #${bestRank} (${bestYears.join(", ")})${podiums > 0 ? `, ${podiums} podium${podiums > 1 ? "s" : ""}` : ""}`
      : "";
  const synthesis = `${presencePart}${absencePart}${titlePart}. Ouvrez une saison ci-dessous pour consulter son classement complet.`;

  return {
    manager: profile.manager,
    years,
    periodLabel,
    maxRank,
    points,
    segments,
    absentYears,
    seasonsPlayed: presentPoints.length,
    totalSeasons: years.length,
    titles,
    podiums,
    bestRank,
    bestYears,
    worstRank,
    worstYears,
    uniqueTeamNames,
    regularRecord,
    synthesis
  };
}

/**
 * Separate trade volume per season from retrospective net value per manager.
 *
 * Volume covers all available seasons (Yahoo 2019–2025 + optional live Sleeper year).
 * Retrospective net value strictly covers Yahoo 2019–2025 judged trades only, on a
 * signed axis centered at 0 (`pts au-dessus du remplaçant`).
 */
export function buildTradeChartsModel(ranking, records, { liveYear = null, extractedAt = null } = {}) {
  const years = ranking?.years || [];
  const seasonTotals = ranking?.seasonTotals || [];
  const totalTrades = Number(ranking?.totalTrades || 0);
  const maxTrades = seasonTotals.length ? Math.max(...seasonTotals.map(season => season.trades)) : 0;
  const busiestYears = maxTrades > 0
    ? seasonTotals.filter(season => season.trades === maxTrades).map(season => season.year)
    : [];

  const volumeBars = seasonTotals.map(season => ({
    year: season.year,
    trades: season.trades,
    widthPct: maxTrades > 0 ? Number(((season.trades / maxTrades) * 100).toFixed(1)) : 0,
    isLive: liveYear !== null && season.year === liveYear,
    isBusiest: maxTrades > 0 && season.trades === maxTrades
  }));

  const volumePeriod = years.length ? `${years[0]}–${years.at(-1)}` : "—";
  const volumeSynthesis = totalTrades === 0
    ? "Aucun trade recensé sur la période."
    : busiestYears.length > 1
      ? `${totalTrades} trades conclus sur ${volumePeriod} ; pic ex aequo en ${busiestYears.join(" et ")} (${maxTrades} trades).`
      : `${totalTrades} trades conclus sur ${volumePeriod} ; saison la plus active en ${busiestYears[0]} (${maxTrades} trades).`;

  // Retrospective net value strictly uses Yahoo 2019–2025 judged trades.
  const evaluated = [...(records || [])].map(record => ({
    manager: record.manager,
    won: Number(record.won || 0),
    lost: Number(record.lost || 0),
    even: Number(record.even || 0),
    judgedTrades: Number(record.won || 0) + Number(record.lost || 0) + Number(record.even || 0),
    net: Number(record.net || 0)
  }));

  // Order diverging bars by net value descending, preserving ties explicitly.
  evaluated.sort((a, b) => b.net - a.net || (b.won - b.lost) - (a.won - a.lost) || a.manager.localeCompare(b.manager, "fr"));

  const maxAbsNet = evaluated.length ? Math.max(...evaluated.map(row => Math.abs(row.net))) : 0;
  const netRows = evaluated.map((row, index) => {
    const prev = index > 0 ? evaluated[index - 1] : null;
    const isTied = Boolean(prev && Math.abs(prev.net - row.net) < 0.001);
    const sign = Math.abs(row.net) < 0.001 ? "zero" : row.net > 0 ? "positive" : "negative";
    return {
      ...row,
      rank: isTied ? null : index + 1,
      sign,
      widthPct: maxAbsNet > 0 ? Number(((Math.abs(row.net) / maxAbsNet) * 100).toFixed(1)) : 0
    };
  });
  for (let i = 1; i < netRows.length; i++) {
    if (netRows[i].rank === null) netRows[i].rank = netRows[i - 1].rank;
  }

  const judgedSet = new Set(netRows.map(row => row.manager));
  const unjudgedManagers = (ranking?.managers || [])
    .map(row => row.manager)
    .filter(manager => !judgedSet.has(manager));

  const topNet = netRows.length ? netRows[0].net : null;
  const topNetLeaders = topNet !== null
    ? netRows.filter(row => Math.abs(row.net - topNet) < 0.001).map(row => row.manager)
    : [];
  const bottomNet = netRows.length ? netRows.at(-1).net : null;
  const bottomNetManagers = bottomNet !== null && bottomNet < 0
    ? netRows.filter(row => Math.abs(row.net - bottomNet) < 0.001).map(row => row.manager)
    : [];

  let netSynthesis = "Aucun trade Yahoo 2019–2025 évalué.";
  if (netRows.length) {
    const formatSigned = value => `${value > 0 ? "+" : value < 0 ? "−" : ""}${Math.abs(value).toLocaleString("fr-FR", { maximumFractionDigits: 0 })}`;
    const leadText = topNetLeaders.length > 1
      ? `${topNetLeaders.join(" et ")} partagent la meilleure valeur nette (${formatSigned(topNet)} pts)`
      : `${topNetLeaders[0]} affiche la meilleure valeur nette (${formatSigned(topNet)} pts)`;
    const trailText = bottomNetManagers.length
      ? `, devant ${bottomNetManagers.join(" et ")} en bas d'échelle (${formatSigned(bottomNet)} pts)`
      : "";
    netSynthesis = `${leadText}${trailText} sur les trades Yahoo 2019–2025 jugés. Ouvrez le détail trade par trade ci-dessous pour chaque verdict.`;
  }

  return {
    volume: {
      period: volumePeriod,
      unit: "trades",
      totalTrades,
      maxTrades,
      busiestYears,
      liveYear,
      bars: volumeBars,
      synthesis: volumeSynthesis
    },
    netValue: {
      period: "2019–2025 (Yahoo jugés)",
      unit: "pts au-dessus du remplaçant",
      extractedAt,
      maxAbsNet,
      rows: netRows,
      unjudgedManagers,
      synthesis: netSynthesis
    }
  };
}
