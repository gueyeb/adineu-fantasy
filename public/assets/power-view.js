/**
 * Adineu Fantasy — Lot E2 (Power Rankings) : préparation pure des trois vues
 * séparées (Indice Power 0–100, Situation actuelle au seuil de la 8e place,
 * Qualification simulée 0–100 %) et de la phrase de synthèse.
 *
 * Ne modifie aucun calcul (45/35/20, seuil 2 semaines, égalités, exclusions live/playoffs).
 */
import { describeIdentity, managerLabel, teamLabel } from "./manager-identity.js?v=7f451cdf4d";
import { formatProjectedRecord } from "./playoff-probabilities.js?v=acf14f0fe2";

const fmt = (value, digits = 1) => Number.isFinite(value)
  ? Number(value).toLocaleString("fr-FR", { minimumFractionDigits: digits, maximumFractionDigits: digits })
  : "—";

const fmtSigned = (value, digits = 1) => {
  if (!Number.isFinite(value)) return "—";
  const sign = value > 0 ? "+" : value < 0 ? "−" : "";
  return `${sign}${Math.abs(value).toLocaleString("fr-FR", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
};

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export function buildPowerSectionModel(result) {
  if (!result?.ready) {
    return { ready: false, reason: result?.reason || "insufficient_weeks", rows: [] };
  }
  const rows = (result.rankings || []).map(row => {
    const identity = describeIdentity({ account: row.manager, teamName: row.team });
    const rawScore = row.powerScore;
    const score = rawScore === null || rawScore === undefined || rawScore === "" ? NaN : Number(rawScore);
    const hasScore = Number.isFinite(score);
    return {
      rank: row.rank,
      managerKey: row.manager,
      manager: managerLabel(identity),
      team: teamLabel(identity),
      powerScore: hasScore ? score : null,
      powerScoreLabel: hasScore ? fmt(score, 1) : "n/d",
      barPct: hasScore ? clamp(score, 0, 100) : null,
      record: `${row.wins}–${row.losses}${row.ties ? `–${row.ties}` : ""}`,
      ppg: Number(row.pointsPerGame),
      recentMargin: Number(row.recentMargin),
      recentMarginLabel: fmtSigned(Number(row.recentMargin), 1)
    };
  });
  return { ready: true, latestWeek: result.completedWeeks?.at(-1) ?? null, rows };
}

export function buildRaceSectionModel(playoffRace) {
  if (!playoffRace?.ready) {
    return { ready: false, playoffSpots: playoffRace?.playoffSpots ?? 8, rows: [] };
  }
  const rows = (playoffRace.standings || []).map(row => {
    const identity = describeIdentity({ account: row.manager, teamName: row.team });
    const gb = Number(row.gamesBack ?? 0);
    return {
      seed: row.seed,
      managerKey: row.manager,
      manager: managerLabel(identity),
      team: teamLabel(identity),
      record: `${row.wins}–${row.losses}${row.ties ? `–${row.ties}` : ""}`,
      pointsFor: Number(row.pointsFor),
      gamesBack: gb,
      gamesBackLabel: gb <= 0 ? "Au seuil" : `−${fmt(gb, gb % 1 === 0 ? 0 : 1)} m.`,
      inPlayoffs: Boolean(row.inPlayoffs),
      statusLabel: row.inPlayoffs ? "Dans les huit aujourd’hui" : "Hors des huit aujourd’hui"
    };
  });
  const maxGamesBack = Math.max(1, ...rows.map(r => Math.max(0, r.gamesBack)));
  return {
    ready: true,
    playoffSpots: playoffRace.playoffSpots,
    teamCount: playoffRace.teamCount,
    maxGamesBack,
    rows
  };
}

export function buildProbabilitySectionModel(playoffProbabilities, teamByManager = new Map()) {
  if (!playoffProbabilities?.ready) {
    return { ready: false, rows: [] };
  }
  const rows = (playoffProbabilities.probabilities || []).map(row => {
    const teamName = teamByManager.get(row.manager) ?? null;
    const identity = describeIdentity({ account: row.manager, teamName });
    const rawProb = row.probability;
    const probNum = rawProb === null || rawProb === undefined || rawProb === "" ? NaN : Number(rawProb);
    const hasProb = Number.isFinite(probNum);
    const pct = hasProb ? clamp(Math.round(probNum * 100), 0, 100) : null;
    return {
      managerKey: row.manager,
      manager: managerLabel(identity),
      team: teamLabel(identity),
      currentRecord: `${row.currentRecord.wins}–${row.currentRecord.losses}${row.currentRecord.ties ? `–${row.currentRecord.ties}` : ""}`,
      probabilityPct: pct,
      probabilityLabel: pct !== null ? `${pct} %` : "n/d",
      projectedLabel: formatProjectedRecord(row.projectedRecord),
      coveragePct: row.coveragePct ?? null
    };
  });
  return {
    ready: true,
    simulations: playoffProbabilities.simulations,
    seed: playoffProbabilities.seed,
    modelDate: playoffProbabilities.modelDate,
    rows
  };
}

export function buildPowerSynthesis({ powerModel, raceModel, probModel, focusManagerKey = null }) {
  if (!powerModel.ready) {
    return {
      text: "Les trois vues (indice Power, seuil de la 8e place et simulation) s’ouvrent dès que deux semaines régulières complètes sont publiées pour les 12 équipes.",
      focusManagerKey: null
    };
  }
  const powerRow = (focusManagerKey && powerModel.rows.find(r => r.managerKey === focusManagerKey)) || powerModel.rows[0];
  if (!powerRow) return { text: "", focusManagerKey: null };
  const raceRow = raceModel.ready ? raceModel.rows.find(r => r.managerKey === powerRow.managerKey) : null;
  const probRow = probModel.ready ? probModel.rows.find(r => r.managerKey === powerRow.managerKey) : null;
  const parts = [
    `${powerRow.team} (${powerRow.manager}) occupe le rang Power #${powerRow.rank} (${powerRow.powerScore !== null ? `${powerRow.powerScoreLabel}/100` : "n/d"})`
  ];
  if (raceRow) {
    const gbFormatted = fmt(raceRow.gamesBack, raceRow.gamesBack % 1 === 0 ? 0 : 1);
    parts.push(
      raceRow.inPlayoffs
        ? `est #${raceRow.seed} (${raceRow.statusLabel.toLowerCase()})`
        : `est #${raceRow.seed} (${raceRow.statusLabel.toLowerCase()}, ${gbFormatted} match${raceRow.gamesBack >= 2 ? "s" : ""} de retard sur la ${raceModel.playoffSpots}e place)`
    );
  }
  if (probRow) {
    parts.push(
      probRow.probabilityPct !== null
        ? `avec ${probRow.probabilityPct} % estimés en simulation Adineu (bilan projeté ${probRow.projectedLabel})`
        : `probabilité simulée n/d (bilan projeté ${probRow.projectedLabel})`
    );
  } else {
    parts.push("la simulation de qualification étant séparément indisponible");
  }
  return {
    text: `${parts.join(", ")}.`,
    focusManagerKey: powerRow.managerKey,
    focusTeam: powerRow.team
  };
}
