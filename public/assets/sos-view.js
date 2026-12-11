/**
 * Adineu Fantasy — Lots D & D2 (Fantasy SOS Explorer) : helpers purs sans DOM ni réseau.
 *
 * Lot D : synthèse d'équipe, barres comparatives sur échelle commune (0 → max),
 *         courbe de rangs archivés avec coupures sur trous, frise chronologique des adversaires.
 * Lot D2 : comparaison prévu/observé sur échelle commune, exclusions libellées en français
 *          et distinction explicite des périmètres (KPI globaux vs lignes filtrées).
 */
import { sosDifficultyFields } from "./sos-insights.js?v=c553d8c0f3";

const fmt = (value, digits = 2) => Number.isFinite(value)
  ? Number(value).toLocaleString("fr-FR", { maximumFractionDigits: digits })
  : "—";

const DIFF_LABELS = { FAVORABLE: "Favorable", NEUTRAL: "Neutre", DIFFICULT: "Difficile" };
const REL_LABELS = { FAVORABLE: "Favorable (rangs 1–10)", NEUTRAL: "Intermédiaire (11–22)", DIFFICULT: "Difficile (rangs 23–32)" };
const COV_LABELS = { COMPLETE: "Complète", PARTIAL: "Partielle", UNAVAILABLE: "Indisponible" };

export const EVALUATION_EXCLUSION_LABELS = {
  NO_ACTUAL: "Résultat réel non disponible",
  MISSING_ACTUAL: "Résultat réel manquant",
  NO_PREDICTION: "Prévision absente",
  MISSING_PREDICTION: "Prévision manquante",
  BYE: "Semaine de repos (BYE)",
  BYE_WEEK: "Semaine de repos (BYE)",
  UNPLAYED: "Match non encore joué",
  INCOMPLETE: "Match ou semaine incomplète",
  INCOMPLETE_GAME: "Match incomplet",
  LIVE_OR_UPCOMING: "Match en cours ou à venir",
  UNCOVERED: "Défense non couverte en DvP",
  DVP_UNAVAILABLE: "Données défensives indisponibles",
  SCHEDULE_UNAVAILABLE: "Calendrier indisponible",
  OUTSIDE_WINDOW: "Hors fenêtre d’évaluation"
};

/** Synthesis card model for the selected team (or top-ranked filtered team). Never prescribes ADD/START. */
export function buildSosSummaryCardModel(response, filteredTeams, { selectedTeam = "", position = "WR" } = {}) {
  const teams = Array.isArray(response?.teams) ? response.teams : [];
  const chosen = selectedTeam
    ? teams.find(row => row.team === selectedTeam) || null
    : (Array.isArray(filteredTeams) && filteredTeams[0]) || teams[0] || null;
  if (!chosen) return null;

  const categories = sosDifficultyFields(chosen);
  const relLabel = REL_LABELS[categories.relativeDifficulty] || "Non classé";
  const absLabel = DIFF_LABELS[categories.absoluteDifficulty] || "Non classé";
  const covLabel = COV_LABELS[chosen.coverageStatus] || "Indisponible";
  const scopeLabel = selectedTeam ? "Équipe sélectionnée" : "Calendrier le plus favorable affiché";
  const unit = `${position} PPR collectifs concédés / match (ajustés)`;

  let sentence;
  if (chosen.coverageStatus === "UNAVAILABLE" || !Number.isFinite(chosen.sosScore)) {
    sentence = `${chosen.team} : couverture ${covLabel.toLowerCase()} (${chosen.coveredGames ?? 0}/${chosen.gamesInWindow ?? 0} matchs) — score indisponible sur cet horizon. Lecture descriptive uniquement.`;
  } else {
    const partialNote = chosen.coverageStatus === "PARTIAL" ? " (indicatif, couverture partielle)" : "";
    sentence = `${chosen.team} pointe au rang #${chosen.rank ?? "—"} (${relLabel.toLowerCase()}) avec ${fmt(chosen.sosScore)} ${unit}, niveau absolu ${absLabel.toLowerCase()} · couverture ${covLabel.toLowerCase()} (${chosen.coveredGames}/${chosen.gamesInWindow} matchs)${partialNote}. Indicateur de calendrier uniquement, sans recommandation d’effectif.`;
  }

  return {
    scopeLabel,
    team: chosen.team,
    rank: chosen.rank ?? null,
    rankedTeams: response?.rankedTeams ?? 0,
    sosScore: Number.isFinite(chosen.sosScore) ? chosen.sosScore : null,
    leagueAverage: Number.isFinite(response?.leagueAverage) ? response.leagueAverage : null,
    relativeDifficulty: categories.relativeDifficulty || null,
    relativeLabel: relLabel,
    absoluteDifficulty: categories.absoluteDifficulty || null,
    absoluteLabel: absLabel,
    coverageStatus: chosen.coverageStatus,
    coverageLabel: covLabel,
    coveredGames: chosen.coveredGames ?? 0,
    gamesInWindow: chosen.gamesInWindow ?? 0,
    coveragePct: Number.isFinite(chosen.coveragePct) ? chosen.coveragePct : null,
    unit,
    sentence
  };
}

/** Shared-scale horizontal bar model (0 -> scaleMax) across teams; unavailable rows get barPct: null. */
export function buildSosBarChartModel(response, filteredTeams, { selectedTeam = "" } = {}) {
  const allTeams = Array.isArray(response?.teams) ? response.teams : [];
  const list = Array.isArray(filteredTeams) ? filteredTeams : allTeams;
  const allScores = allTeams.map(t => t.sosScore).filter(Number.isFinite);
  const leagueAvg = Number.isFinite(response?.leagueAverage) ? response.leagueAverage : null;
  const maxScore = Math.max(1, ...allScores, leagueAvg ?? 0);
  const scaleMax = Math.ceil(maxScore / 5) * 5;

  const rows = list.map(team => {
    const categories = sosDifficultyFields(team);
    const hasScore = Number.isFinite(team.sosScore) && team.coverageStatus !== "UNAVAILABLE";
    return {
      team: team.team,
      rank: team.rank ?? null,
      sosScore: hasScore ? team.sosScore : null,
      barPct: hasScore ? Math.max(0, Math.min(100, (team.sosScore / scaleMax) * 100)) : null,
      relativeDifficulty: categories.relativeDifficulty || null,
      coverageStatus: team.coverageStatus,
      partial: team.coverageStatus === "PARTIAL",
      selected: Boolean(selectedTeam && team.team === selectedTeam)
    };
  });

  return {
    scaleMax,
    leagueAverage: leagueAvg,
    leagueAveragePct: leagueAvg !== null ? Math.max(0, Math.min(100, (leagueAvg / scaleMax) * 100)) : null,
    rows
  };
}

/**
 * Compatible rank history for one team, breaking polyline segments whenever a snapshot lacks a valid rank.
 * Only snapshots matching methodologyVersion, horizon and asOf <= response.asOf are kept.
 */
export function buildSosRankTrendModel(trends, response, teamCode) {
  const compatible = (Array.isArray(trends) ? trends : [])
    .filter(snapshot =>
      snapshot.methodologyVersion === response?.methodologyVersion
      && (!snapshot.horizon || !response?.window?.horizon || snapshot.horizon === response.window.horizon)
      && (!response?.asOf || !snapshot.asOf || Date.parse(snapshot.asOf) <= Date.parse(response.asOf))
    )
    .sort((a, b) => Date.parse(a.asOf || 0) - Date.parse(b.asOf || 0));

  const points = compatible.map((snapshot, index) => {
    const entry = (snapshot.teams || []).find(row => row.team === teamCode);
    const rank = Number.isInteger(entry?.rank) ? entry.rank : null;
    const score = Number.isFinite(entry?.sosScore) ? entry.sosScore : null;
    return {
      index,
      week: snapshot.week ?? null,
      asOf: snapshot.asOf ?? null,
      rank,
      score,
      coverageStatus: entry?.coverageStatus ?? "UNAVAILABLE"
    };
  });

  // Split into contiguous valid-rank segments so gaps visibly interrupt the line.
  const segments = [];
  let current = [];
  for (const pt of points) {
    if (pt.rank !== null) {
      current.push(pt);
    } else if (current.length) {
      segments.push(current);
      current = [];
    }
  }
  if (current.length) segments.push(current);

  const validCount = points.filter(pt => pt.rank !== null).length;
  return {
    team: teamCode,
    points,
    segments,
    validCount,
    hasLine: segments.some(seg => seg.length >= 2)
  };
}

/** Chronological timeline merging scheduled opponents and bye weeks with explicit status badges. */
export function buildOpponentTimelineModel(team, { position = "WR", weekFilter = null } = {}) {
  const filterWeek = weekFilter ? Number(weekFilter) : null;
  const rawField = position === "RB" ? "opponentRbPprAllowed" : "opponentWrPprAllowed";
  const gamesField = position === "RB" ? "opponentRbGames" : "opponentWrGames";

  const games = (team?.opponents || [])
    .filter(game => !filterWeek || game.week === filterWeek)
    .map(game => ({
      kind: "GAME",
      week: game.week,
      opponent: game.opponent,
      kickoff: game.kickoff ?? null,
      adjustedDifficulty: Number.isFinite(game.adjustedDifficulty) ? game.adjustedDifficulty : null,
      rawAllowed: Number.isFinite(game[rawField]) ? game[rawField] : null,
      sampleGames: Number.isFinite(game[gamesField]) ? game[gamesField] : null,
      status: game.status === "COVERED" ? "COVERED" : "MISSING",
      statusLabel: game.status === "COVERED" ? "Couvert" : "Manquant",
      predictionSnapshotId: game.predictionSnapshotId ?? null
    }));

  const byes = (team?.byeWeeks || [])
    .filter(week => !filterWeek || week === filterWeek)
    .map(week => ({
      kind: "BYE",
      week,
      opponent: "BYE",
      kickoff: null,
      adjustedDifficulty: null,
      rawAllowed: null,
      sampleGames: null,
      status: "BYE",
      statusLabel: "Bye",
      predictionSnapshotId: null
    }));

  return [...games, ...byes].sort((a, b) => a.week - b.week || (a.kind === "BYE" ? 1 : -1));
}

/**
 * Lot D2 — Pure evaluation view model:
 * - Converts raw exclusion counters/codes into French readable entries
 * - Prepares connected predicted-vs-actual points on one shared scale (0 -> scaleMax)
 * - Keeps global snapshot KPI scope explicitly separate from filtered rows
 */
export function buildSosEvaluationViewModel(evaluation, { teamFilter = "", weekFilter = null } = {}) {
  const allRows = Array.isArray(evaluation?.rows) ? evaluation.rows : [];
  const targetWeek = weekFilter ? Number(weekFilter) : null;
  const filteredRows = allRows.filter(row =>
    (!teamFilter || row.offensiveTeam === teamFilter)
    && (!targetWeek || row.targetWeek === targetWeek)
  );
  const isFiltered = Boolean(teamFilter || targetWeek);

  const rawExclusions = evaluation?.exclusions;
  const exclusions = [];
  if (rawExclusions && typeof rawExclusions === "object" && !Array.isArray(rawExclusions)) {
    for (const [code, count] of Object.entries(rawExclusions)) {
      if (Number(count) > 0) {
        exclusions.push({
          code,
          count: Number(count),
          label: EVALUATION_EXCLUSION_LABELS[code] || code.replace(/_/g, " ").toLowerCase()
        });
      }
    }
  } else if (Array.isArray(rawExclusions)) {
    for (const item of rawExclusions) {
      const code = typeof item === "string" ? item : item?.code || "AUTRE";
      exclusions.push({
        code,
        count: typeof item === "object" && Number.isFinite(item?.count) ? item.count : 1,
        label: EVALUATION_EXCLUSION_LABELS[code] || code.replace(/_/g, " ").toLowerCase()
      });
    }
  }
  const totalExcluded = exclusions.reduce((sum, entry) => sum + entry.count, 0);

  const numericValues = filteredRows.flatMap(row => [row.predictedAllowedPpr, row.actualAllowedPpr]).filter(Number.isFinite);
  const maxVal = Math.max(1, ...numericValues);
  const scaleMax = Math.ceil(maxVal / 5) * 5;

  const points = filteredRows.map(row => {
    const predicted = Number.isFinite(row.predictedAllowedPpr) ? row.predictedAllowedPpr : null;
    const actual = Number.isFinite(row.actualAllowedPpr) ? row.actualAllowedPpr : null;
    const comparable = predicted !== null && actual !== null && !row.reason;
    const signedDiff = comparable ? Number((actual - predicted).toFixed(2)) : null;
    const absError = Number.isFinite(row.absoluteError)
      ? row.absoluteError
      : (comparable ? Number(Math.abs(actual - predicted).toFixed(2)) : null);
    return {
      week: row.targetWeek,
      offensiveTeam: row.offensiveTeam,
      defense: row.defense,
      predicted,
      actual,
      predictedPct: predicted !== null ? Math.max(0, Math.min(100, (predicted / scaleMax) * 100)) : null,
      actualPct: actual !== null ? Math.max(0, Math.min(100, (actual / scaleMax) * 100)) : null,
      comparable,
      signedDiff,
      absoluteError: absError,
      reason: row.reason ?? null,
      reasonLabel: row.reason ? (EVALUATION_EXCLUSION_LABELS[row.reason] || row.reason) : null
    };
  });

  const comparableCount = points.filter(p => p.comparable).length;

  return {
    globalSample: evaluation?.sample ?? 0,
    globalTotal: evaluation?.total ?? allRows.length,
    mae: Number.isFinite(evaluation?.mae) ? evaluation.mae : null,
    spearman: Number.isFinite(evaluation?.spearman) ? evaluation.spearman : null,
    classificationAccuracyPct: Number.isFinite(evaluation?.classificationAccuracy)
      ? evaluation.classificationAccuracy * 100
      : null,
    insufficientSample: evaluation?.reliability === "INSUFFICIENT_SAMPLE",
    isFiltered,
    filteredTotal: filteredRows.length,
    filteredComparable: comparableCount,
    exclusions,
    totalExcluded,
    scaleMax,
    points
  };
}
