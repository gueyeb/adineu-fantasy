/**
 * Start/Sit, ADIN-19 lot C: the week's lineup changes come first.
 * Presentation only: it reads `optimal` from /api/lineup-advisor (compareWithOptimalLineup,
 * movementGroups already drop pure slot swaps) and never computes a second recommendation.
 */
const escape = value => String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
const points = value => `${String(value).replace(".", ",")} ${Math.abs(value) < 2 ? "pt" : "pts"}`;
const names = players => players.map(player => escape(player?.name || "slot vide")).join(" + ");
const statusOf = player => player?.injuryStatus ?? player?.injury_status ?? null;

function changeItem(group) {
  const enteringText = group.entering.length ? names(group.entering) : "—";
  const leavingText = group.fillsEmptySlot && !group.leaving.length ? "slot vide" : group.leaving.length ? names(group.leaving) : "—";
  const scope = group.assignments.length === 1 ? group.assignments[0].slot : "rotation";
  const gain = group.gain === null ? "gain non vérifié" : `${group.gain >= 0 ? "+" : ""}${points(group.gain)}`;
  const uncertain = group.entering.filter(player => statusOf(player) === "Questionable");
  const note = uncertain.length
    ? `<small class="ss-change-note">${names(uncertain)} Questionable : confirmer au rapport des inactifs (~90 min avant le match)${group.leaving.length ? ` ; ${names(group.leaving)} en repli` : ""}.</small>`
    : "";
  return `<li class="ss-change"><span class="ss-change-slot">${escape(scope)}</span>`
    + `<span class="ss-change-in"><small>Entre</small>${enteringText}</span>`
    + `<span class="ss-change-out"><small>Sort</small>${leavingText}</span>`
    + `<strong class="ss-change-gain">${gain}</strong>${note}</li>`;
}

/** Returns the HTML of the "Changements de la semaine" card, or "" without an optimal reading. */
export function renderLineupChanges(optimal, { week = null } = {}) {
  if (!optimal) return "";
  const title = `Changements de la semaine${week ? ` · S${week}` : ""}`;
  const footer = `<small class="ss-source">Projections Sleeper de la semaine ; Out/IR comptés 0, IR exclu. Estimation Adineu, à vérifier (statuts, verrouillage) dans Sleeper avant de changer.</small>`;
  if (optimal.covered === false) {
    return `<section class="card ss-changes ss-changes-unknown"><h3>${title}</h3><p>Projections incomplètes : gain et lineup optimale non déterminés. Aucun changement n'est proposé.</p>${footer}</section>`;
  }
  const groups = optimal.movementGroups || [];
  if (!(optimal.gain > 0) || !groups.length) {
    const total = Number.isFinite(optimal.currentTotal) ? ` (${points(optimal.currentTotal)} projetés)` : "";
    return `<section class="card ss-changes ss-changes-none"><h3>${title}</h3><p>Aucun changement : ta lineup actuelle est déjà la meilleure selon les projections${total}.</p>${footer}</section>`;
  }
  const current = optimal.currentTotal;
  const best = optimal.optimalTotal;
  const bars = Number.isFinite(current) && Number.isFinite(best) && best > 0
    ? `<div class="ss-bars" role="img" aria-label="Lineup actuelle ${current} points projetés, optimale ${best}">`
      + `<div class="ss-bar"><span>Actuelle</span><i style="width:${Math.max(0, Math.min(100, (current / best) * 100)).toFixed(1)}%"></i><b>${points(current)}</b></div>`
      + `<div class="ss-bar ss-bar-best"><span>Optimale</span><i style="width:100%"></i><b>${points(best)}</b></div></div>`
    : "";
  const sentence = `${groups.length} changement${groups.length > 1 ? "s" : ""} pour +${points(optimal.gain)} projetés : ${groups.map(group => group.assignments.length === 1 ? escape(group.assignments[0].slot) : "rotation").join(", ")}.`;
  return `<section class="card ss-changes"><h3>${title}</h3><p class="ss-summary">${sentence}</p>${bars}<ol class="ss-change-list">${groups.map(changeItem).join("")}</ol>${footer}</section>`;
}
