/**
 * Adineu Fantasy — Lot E1 (Classements) : préparation pure des données de table,
 * fiche d'équipe sélectionnée et encodage multi-canal de la courbe de rang.
 *
 * Aucun DOM, aucun réseau, aucun calcul métier modifié : ne fait que formater
 * les champs existants en séparant observations (Sleeper / Yahoo) et estimations (Adineu).
 */
import { describeIdentity, managerLabel, teamLabel } from "./manager-identity.js?v=7f451cdf4d";
import { formatProjectedRecord } from "./playoff-probabilities.js?v=acf14f0fe2";

export const RANK_SERIES_STYLES = [
  { color: "#b8ff3d", dash: "", marker: "circle" },
  { color: "#ffb443", dash: "7 3", marker: "square" },
  { color: "#ff6b52", dash: "2 3", marker: "diamond" },
  { color: "#5cc8ff", dash: "8 3 2 3", marker: "triangle" },
  { color: "#c792ea", dash: "", marker: "square" },
  { color: "#f78fb3", dash: "7 3", marker: "diamond" },
  { color: "#7bed9f", dash: "2 3", marker: "triangle" },
  { color: "#ffd166", dash: "8 3 2 3", marker: "circle" },
  { color: "#70a1ff", dash: "", marker: "diamond" },
  { color: "#ff9f43", dash: "7 3", marker: "triangle" },
  { color: "#1dd1a1", dash: "2 3", marker: "circle" },
  { color: "#e0e0e0", dash: "8 3 2 3", marker: "square" }
];

const fmtNumber = (value, digits = 2) => Number.isFinite(value)
  ? Number(value).toLocaleString("fr-FR", { minimumFractionDigits: digits, maximumFractionDigits: digits })
  : "—";

const fmtSigned = (value, digits = 1) => {
  if (!Number.isFinite(value)) return "—";
  const prefix = value > 0 ? "+" : value < 0 ? "−" : "";
  return `${prefix}${Math.abs(value).toLocaleString("fr-FR", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
};

export function formatRecord(wins, losses, ties = 0) {
  const w = Number.isFinite(Number(wins)) ? Number(wins) : 0;
  const l = Number.isFinite(Number(losses)) ? Number(losses) : 0;
  const t = Number.isFinite(Number(ties)) ? Number(ties) : 0;
  return t > 0 ? `${w}–${l}–${t}` : `${w}–${l}`;
}

export function standingsRowKey(row, isLive = false) {
  if (isLive && row.owner_name) return String(row.owner_name);
  return String(row.team_name ?? row.team ?? row.manager ?? "");
}

export function buildStandingsViewModel(rows, {
  isLive = false,
  seasonYear = 2026,
  extras = null,
  history = null,
  playoffSpots = 8,
  oddsStatus = "idle"
} = {}) {
  const safeRows = Array.isArray(rows) ? rows : [];
  const historyWeeks = Array.isArray(history?.weeks) ? history.weeks : [];
  const historyByManager = new Map((history?.series || []).map(entry => [entry.manager, entry.ranks]));

  const items = safeRows.map((row, index) => {
    const rank = Number(row.live_rank ?? row.rank ?? index + 1);
    const key = standingsRowKey(row, isLive);
    const identity = isLive ? describeIdentity({ account: row.owner_name, teamName: row.team_name }) : null;
    const team = isLive ? teamLabel(identity) : String(row.team_name ?? row.team ?? "—");
    const manager = isLive
      ? (row.owner_name ? managerLabel(identity) : "—")
      : String(row.manager || "À confirmer");
    const pf = Number(row.points_for ?? row.pf);
    const pa = Number(row.points_against ?? row.pa);
    const diff = Number.isFinite(pf) && Number.isFinite(pa) ? Number((pf - pa).toFixed(2)) : null;
    const luck = isLive ? extras?.luck?.get(row.owner_name) : null;
    const odds = isLive ? extras?.odds?.get(row.owner_name) : null;
    const projected = isLive ? extras?.projectedRecords?.get(row.owner_name) : null;
    const weeklyRanks = isLive && historyWeeks.length && historyByManager.has(row.owner_name)
      ? historyWeeks.map((week, i) => ({ week, rank: historyByManager.get(row.owner_name)[i] }))
      : [];

    return {
      key,
      rank,
      team,
      manager,
      account: isLive ? (row.owner_name ?? null) : null,
      wins: Number(row.wins ?? 0),
      losses: Number(row.losses ?? 0),
      ties: Number(row.ties ?? 0),
      record: formatRecord(row.wins, row.losses, row.ties),
      pf: Number.isFinite(pf) ? pf : null,
      pa: Number.isFinite(pa) ? pa : null,
      diff,
      luck: Number.isFinite(luck) ? luck : null,
      odds: Number.isFinite(odds) ? odds : null,
      projectedRecord: projected ?? null,
      projectedLabel: projected ? formatProjectedRecord(projected) : "—",
      inTopEight: isLive ? rank <= playoffSpots : null,
      isChampion: !isLive && index === 0,
      weeklyRanks
    };
  });

  const summarize = item => {
    if (!item) return "";
    const base = `#${item.rank} · ${item.team} (${item.record}, ${fmtNumber(item.pf, 2)} PF)`;
    if (!isLive) {
      const note = item.isChampion ? `champion ${seasonYear}` : `classement final ${seasonYear}`;
      const diffPart = item.diff !== null ? ` · différentiel ${fmtSigned(item.diff, 2)} pts` : "";
      return `${base} — ${note}${diffPart} (archive Yahoo).`;
    }
    const zone = item.inTopEight ? "dans les huit aujourd’hui" : "hors des huit aujourd’hui";
    const luckPart = item.luck !== null ? ` · Luck ${fmtSigned(item.luck, 1)}` : "";
    const oddsPart = item.odds !== null
      ? ` · ${Math.round(item.odds * 100)} % estimés Adineu${item.projectedLabel !== "—" ? ` (bilan projeté ${item.projectedLabel})` : ""}`
      : oddsStatus === "loading"
        ? " · estimation playoffs en cours"
        : "";
    return `${base} — ${zone}${luckPart}${oddsPart}.`;
  };

  return {
    seasonYear,
    isLive,
    playoffSpots,
    oddsStatus,
    items: items.map(item => ({ ...item, summary: summarize(item) }))
  };
}

export function buildRankChartModel(history, selectedManager = null) {
  const weeks = Array.isArray(history?.weeks) ? history.weeks : [];
  const rawSeries = Array.isArray(history?.series) ? history.series : [];
  if (weeks.length < 2 || rawSeries.length === 0) {
    return { ready: false, weeks, series: [] };
  }
  const hasSelection = Boolean(selectedManager && rawSeries.some(entry => entry.manager === selectedManager));
  const series = rawSeries.map((entry, index) => {
    const style = RANK_SERIES_STYLES[index % RANK_SERIES_STYLES.length];
    const label = managerLabel(describeIdentity({ account: entry.manager }));
    const points = entry.ranks.map((rank, i) => ({ week: weeks[i], rank }));
    const isSelected = hasSelection && entry.manager === selectedManager;
    const isDimmed = hasSelection && !isSelected;
    return {
      manager: entry.manager,
      label,
      color: style.color,
      dash: style.dash,
      marker: style.marker,
      ranks: entry.ranks,
      points,
      firstRank: entry.ranks[0],
      lastRank: entry.ranks.at(-1),
      selected: isSelected,
      dimmed: isDimmed,
      textSummary: `${label} : ${points.map(p => `S${p.week} ${p.rank}e`).join(" → ")}`
    };
  });
  return { ready: true, weeks, hasSelection, selectedManager: hasSelection ? selectedManager : null, series };
}
