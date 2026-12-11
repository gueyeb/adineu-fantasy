import { renderTradeImpact } from "./trade-card-view.js?v=2da9e69da8";

// ADIN-19 B2: the Calculator's /api/trade-offer answer in three separate blocks: weekly average
// (pts/sem), cumulative return scenarios (pts au total) and evidence. Presentation only.
const escape = value => String(value ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const fr = value => String(value).replace(".", ",");
const total = value => Number.isFinite(value) ? `${signed(value)} pts` : "n/d";
const signed = value => Number.isFinite(value) ? `${value > 0 ? "+" : value < 0 ? "−" : ""}${fr(Math.abs(value))}` : "n/d";

/** Why no lineup impact is computed for the current selection; null when it can be requested. */
export function calculatorLineupBlocker({ giveCount, receiveCount, giveRoster, receiveRoster }) {
  if (!giveCount || !receiveCount) return null;
  if (giveRoster === null || receiveRoster === null) return "Impact de lineup non calculé : chaque côté doit venir d’un seul roster de la ligue (agent libre ou joueurs de plusieurs équipes).";
  if (giveRoster === receiveRoster) return "Impact de lineup non calculé : les deux côtés viennent du même roster.";
  return null;
}

export function renderCalculatorOffer(offer, { weekFrameText = "" } = {}) {
  const weeks = offer.scenarios?.weeks ?? null;
  const period = weeks ? (weeks.from === weeks.to ? `S${weeks.from}` : `S${weeks.from}–S${weeks.to}`) : null;
  const mineName = offer.mine?.team ?? "Équipe A";
  const theirName = offer.theirs?.team ?? "Équipe B";
  const average = offer.seasonAverage ?? {};
  const score = { my_lineup_delta: average.myDeltaPerWeek ?? null, their_lineup_delta: average.theirDeltaPerWeek ?? null,
    averageWindow: weeks, calculationReliability: average.calculationReliability, confidence: average.confidence, rosterConsequences: average.rosterConsequences };
  const scale = Math.max(1, ...[score.my_lineup_delta, score.their_lineup_delta].filter(Number.isFinite).map(Math.abs));
  const ev = offer.scenarios?.evidence ?? { projectionGaps: [], emptySlotWeeks: [], notes: [] };
  const rows = weeks ? (offer.scenarios.scenarios ?? []) : [];
  const returns = (ev.returnAssumptions ?? []).map(row => `<li>${escape(row.name)} (${escape(row.status)}) : hypothèse S${row.week}, ${row.basis === "FUTURE_PROJECTION_ASSUMPTION" ? "projection future publiée" : "durée forfaitaire du modèle"} ; retour et activation non confirmés${row.traded ? "" : " (joueur conservé)"}</li>`).join("");
  const evidence = [`Preuve ${escape(ev.quality ?? "n/d")}`,
    ev.projectionGaps?.length ? `sans projection Sleeper : ${escape(ev.projectionGaps.join(", "))}` : "",
    ev.emptySlotWeeks?.length ? `slot à 0 d’un seul côté (bye) : ${escape(ev.emptySlotWeeks.map(row => `${row.team === "mine" ? mineName : theirName} S${row.week} ${row.slots.join("/")}`).join(", "))}, l’écart inclut un streamer` : "",
    ...(ev.notes ?? []).map(escape)].filter(Boolean);

  return `<section class="calc-block calc-average"><h3>1 · Moyenne par semaine${period ? ` · ${period}` : ""}</h3>
      ${weekFrameText ? `<p class="note">${escape(weekFrameText)}</p>` : ""}
      ${weeks ? renderTradeImpact(score, { mineName, partnerName: theirName, scale, axisNote: "lineup optimale, une barre par équipe" }) : '<p class="calc-empty">Aucune semaine affectable avant la fin de la saison régulière : pas de moyenne.</p>'}
    </section>
    <section class="calc-block calc-scenarios"><h3>2 · Total cumulé selon le retour des blessés${period ? ` · ${period}` : ""}</h3>
      ${rows.length ? `<div class="table-wrap"><table class="calc-scenario-table"><thead><tr><th scope="col">Scénario</th><th scope="col">${escape(mineName)}</th><th scope="col">${escape(theirName)}</th></tr></thead><tbody>
        ${rows.map(row => `<tr><td>${escape(row.label)}${Object.keys(row.returnWeeks ?? {}).length ? `<br><small>${Object.entries(row.returnWeeks).map(([name, week]) => `${escape(name)} S${week}`).join(", ")}</small>` : ""}</td><td>${total(row.myTotal)}</td><td>${total(row.theirTotal)}</td></tr>`).join("")}
        </tbody></table></div><p class="note">Points cumulés sur toute la période, pas par semaine.</p>` : '<p class="calc-empty">Aucun scénario : pas de semaine affectable.</p>'}
    </section>
    <details class="calc-block calc-evidence"><summary>Hypothèses et qualité des données</summary>
      ${returns ? `<ul>${returns}</ul>` : ""}<p class="note">${evidence.join(" · ")}</p>
    </details>`;
}
