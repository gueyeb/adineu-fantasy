/**
 * Pure view-model builders for Lot H2 — Rivalry Week (/rivalry-week/).
 *
 * No DOM, no network. Consumes outputs from `rivalry-week.js` without changing
 * any historical record, eligibility gate, or pairing rule.
 */

export function rivalryPairKey(matchup) {
  return [String(matchup?.managerA || ""), String(matchup?.managerB || "")]
    .sort((a, b) => a.localeCompare(b, "fr"))
    .join("::");
}

const RESULT_CODE = Object.freeze({ W: "V", L: "D", T: "N" });

function formatFrPoints(value) {
  return Number(value || 0).toLocaleString("fr-FR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

/**
 * Build the official Week 8 status banner model displayed ABOVE the six rivalry cards.
 *
 * Never implies that the community proposal was applied unless Sleeper actually
 * published the matchups.
 */
export function buildRivalryStatusModel({
  status = "unavailable",
  liveMatchups = [],
  proposedRivalries = [],
  week = 8,
  liveRivalryCount = 0
} = {}) {
  const proposedKeys = new Set((proposedRivalries || []).map(rivalryPairKey));
  const totalProposed = proposedRivalries.length || 6;

  const trackerNote = liveRivalryCount > 0
    ? `Bilans réguliers Yahoo 2019–2025 + ${liveRivalryCount}/${totalProposed} rivalités mises à jour avec un match Sleeper 2026 déjà joué.`
    : "Bilans réguliers Yahoo 2019–2025 (aucune rencontre 2026 déjà jouée entre ces paires).";

  if (status === "published" && liveMatchups.length === totalProposed) {
    const officialMatchups = liveMatchups.map((matchup, index) => {
      const key = rivalryPairKey(matchup);
      return {
        index: index + 1,
        key,
        managerA: matchup.managerA,
        managerB: matchup.managerB,
        pointsA: Number(matchup.pointsA || 0),
        pointsB: Number(matchup.pointsB || 0),
        hasScore: Number(matchup.pointsA || 0) > 0 || Number(matchup.pointsB || 0) > 0,
        matchesProposal: proposedKeys.has(key)
      };
    });
    const matching = officialMatchups.filter(m => m.matchesProposal).length;
    const officialMatchKeys = new Set(officialMatchups.map(m => m.key));

    let synthesis;
    if (matching === totalProposed) {
      synthesis = `Sleeper publie l'intégralité des ${totalProposed} affiches proposées pour la semaine ${week}. Consultez les matchs officiels ci-dessous ou les bilans historiques.`;
    } else if (matching === 0) {
      synthesis = `Aucune des ${totalProposed} affiches proposées ne figure dans le calendrier Sleeper de la semaine ${week} ; les affiches officielles ci-dessous font foi.`;
    } else {
      synthesis = `${matching} affiche${matching > 1 ? "s" : ""} sur ${totalProposed} correspond${matching > 1 ? "ent" : ""} à la proposition dans Sleeper ; le calendrier officiel publié reste prioritaire.`;
    }

    return {
      status: "published",
      tone: "live",
      badge: "Calendrier Sleeper publié",
      matching,
      total: totalProposed,
      matchCountLabel: `${matching} / ${totalProposed} correspondances`,
      title: `Semaine ${week} officielle : ${matching}/${totalProposed} correspondances`,
      synthesis,
      trackerNote,
      officialMatchups,
      officialMatchKeys
    };
  }

  if (status === "pre_draft") {
    return {
      status: "pre_draft",
      tone: "proposal",
      badge: "Proposition · pré-draft",
      matching: 0,
      total: totalProposed,
      matchCountLabel: `0 / ${totalProposed} · calendrier non publié`,
      title: "Proposition communautaire, pas encore de calendrier Sleeper",
      synthesis: `La ligue est en pré-draft : aucun matchup n'est publié pour la semaine ${week}. Les ${totalProposed} affiches ci-dessous restent une proposition à soumettre au groupe.`,
      trackerNote,
      officialMatchups: [],
      officialMatchKeys: new Set()
    };
  }

  if (status === "incomplete") {
    return {
      status: "incomplete",
      tone: "warning",
      badge: "Calendrier Sleeper incomplet",
      matching: 0,
      total: totalProposed,
      matchCountLabel: `${liveMatchups.length} / ${totalProposed} affiches attribuées`,
      title: `Calendrier Sleeper semaine ${week} incomplet (${liveMatchups.length}/${totalProposed})`,
      synthesis: `Toutes les affiches officielles de la semaine ${week} ne sont pas encore attribuables sur Sleeper. La proposition reste affichée à titre indicatif.`,
      trackerNote,
      officialMatchups: [],
      officialMatchKeys: new Set()
    };
  }

  return {
    status: "unavailable",
    tone: "unavailable",
    badge: "Lecture Sleeper indisponible",
    matching: null,
    total: totalProposed,
    matchCountLabel: "Vérification indisponible",
    title: "Lecture du calendrier Sleeper indisponible",
    synthesis: `Impossible d'interroger l'API publique Sleeper pour la semaine ${week}. Les bilans historiques Yahoo 2019–2025 restent consultables ci-dessous.`,
    trackerNote,
    officialMatchups: [],
    officialMatchKeys: new Set()
  };
}

/**
 * Build the simplified, accessible card model for one rivalry pair.
 *
 * Keeps regular-season and playoff records separate and exposes date + score
 * for every recent meeting directly in text (no hover-only tooltip).
 */
export function buildRivalryCardModel(rivalry, index, { officialMatchKeys = new Set() } = {}) {
  const key = rivalryPairKey(rivalry);
  const isOfficialWeek8 = officialMatchKeys.has(key);
  const has2026 = (rivalry.lastFive || []).some(game => game.year === 2026);

  const pointDiffLabel = Math.abs(Number(rivalry.pointDifference || 0)) < 0.001
    ? "Points parfaitement égaux"
    : `${rivalry.pointDifference > 0 ? rivalry.managerA : rivalry.managerB} +${formatFrPoints(Math.abs(rivalry.pointDifference))}`;

  const playoffsLabel = !rivalry.playoffs?.games
    ? "Aucun duel"
    : `${rivalry.playoffs.winsA}—${rivalry.playoffs.winsB} (${rivalry.playoffs.games} match${rivalry.playoffs.games > 1 ? "s" : ""})`;

  const streakLabel = rivalry.streak
    ? `${rivalry.streak.manager} · ${rivalry.streak.games}`
    : "—";

  const recentGames = (rivalry.lastFive || []).map(game => ({
    year: game.year,
    week: game.week,
    dateLabel: `${game.year} S${game.week}`,
    code: RESULT_CODE[game.resultA] || "N",
    cssResult: String(game.resultA || "T").toLowerCase(),
    pointsA: game.pointsA,
    pointsB: game.pointsB,
    scoreLabel: `${formatFrPoints(game.pointsA)}–${formatFrPoints(game.pointsB)}`,
    isLive2026: game.year === 2026,
    winnerLabel: game.resultA === "W" ? rivalry.managerA : game.resultA === "L" ? rivalry.managerB : "Égalité"
  }));

  let balanceSummary;
  if (rivalry.winsA === rivalry.winsB) {
    balanceSummary = `Égalité ${rivalry.winsA}–${rivalry.winsB}${rivalry.ties ? `–${rivalry.ties}` : ""} sur ${rivalry.games} matchs de saison régulière.`;
  } else {
    const leader = rivalry.winsA > rivalry.winsB ? rivalry.managerA : rivalry.managerB;
    const high = Math.max(rivalry.winsA, rivalry.winsB);
    const low = Math.min(rivalry.winsA, rivalry.winsB);
    balanceSummary = `${leader} mène ${high}–${low}${rivalry.ties ? `–${rivalry.ties}` : ""} sur ${rivalry.games} matchs de saison régulière.`;
  }

  return {
    numberLabel: String(index + 1).padStart(2, "0"),
    key,
    title: rivalry.title,
    note: rivalry.note,
    managerA: rivalry.managerA,
    managerB: rivalry.managerB,
    games: rivalry.games,
    winsA: rivalry.winsA,
    winsB: rivalry.winsB,
    ties: rivalry.ties || 0,
    isOfficialWeek8,
    has2026,
    balanceSummary,
    pointDiffLabel,
    streakLabel,
    playoffs: {
      games: rivalry.playoffs?.games || 0,
      winsA: rivalry.playoffs?.winsA || 0,
      winsB: rivalry.playoffs?.winsB || 0,
      label: playoffsLabel
    },
    recentGames
  };
}
