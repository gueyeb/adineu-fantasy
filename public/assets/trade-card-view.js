/**
 * Trade Finder, ADIN-19 lot B1: who gains how much, over which weeks, under which reserve.
 * Presentation only: every number comes from the trade score; nothing is recomputed here.
 */
const escape = value => String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
const fr = value => String(value).replace(".", ",");
const signed = value => Number.isFinite(value) ? `${value > 0 ? "+" : value < 0 ? "−" : ""}${fr(Math.abs(value))}` : "n/d";

/** Largest absolute lineup delta over the shown proposals, so every card shares one scale. */
export function tradeImpactScale(scores = []) {
  const values = scores.flatMap(score => [score?.my_lineup_delta, score?.their_lineup_delta]).filter(Number.isFinite).map(Math.abs);
  return Math.max(1, ...values);
}

/** "S12–S14" from the score's averageWindow; null when the score carries none. */
export function tradeWindowLabel(score) {
  const window = score?.averageWindow;
  if (!window || !Number.isInteger(window.from) || !Number.isInteger(window.to)) return null;
  return window.from === window.to ? `S${window.from}` : `S${window.from}–S${window.to}`;
}

/** Short reserves kept next to the gain (the full notes stay in the folded details). */
export function tradeReserves(score, { mineName = null, partnerName = null } = {}) {
  const reserves = [];
  if (!score) return reserves;
  if (score.my_lineup_delta === null || score.their_lineup_delta === null) reserves.push("Couverture incomplète : gain non déterminé");
  if (score.warnings?.length) reserves.push(`${score.warnings.length} avertissement${score.warnings.length > 1 ? "s" : ""} de données`);
  const consequences = score.rosterConsequences;
  if (consequences?.mine?.cutsNeeded) reserves.push(`${consequences.mine.cutsNeeded} coupe${consequences.mine.cutsNeeded > 1 ? "s" : ""} nécessaire${consequences.mine.cutsNeeded > 1 ? "s" : ""} ${mineName ? `chez ${mineName}` : "chez toi"}`);
  if (consequences?.theirs?.cutsNeeded) reserves.push(`${consequences.theirs.cutsNeeded} coupe${consequences.theirs.cutsNeeded > 1 ? "s" : ""} ${partnerName ? `chez ${partnerName}` : "chez le partenaire"}`);
  if (consequences && (consequences.mine?.outgoingBench?.length || consequences.theirs?.outgoingBench?.length)) reserves.push("Profondeur de banc cédée non valorisée");
  if ((score.calculationReliability || score.confidence) === "MEDIUM") reserves.push("Retour de blessé non confirmé");
  return reserves;
}

function bar(label, value, scale, mine) {
  if (!Number.isFinite(value)) {
    return `<div class="tc-bar tc-bar-unknown"><span class="tc-bar-label">${escape(label)}</span><span class="tc-track"></span><b>n/d</b></div>`;
  }
  const width = Math.min(50, (Math.abs(value) / scale) * 50).toFixed(1);
  const side = value >= 0 ? `left:50%;width:${width}%` : `left:${(50 - width).toFixed(1)}%;width:${width}%`;
  const tone = value > 0 ? "tc-pos" : value < 0 ? "tc-neg" : "tc-zero";
  return `<div class="tc-bar ${mine ? "tc-mine" : ""}"><span class="tc-bar-label">${escape(label)}</span><span class="tc-track"><i class="${tone}" style="${side}"></i></span><b class="${tone}">${signed(value)}</b></div>`;
}

/** Summary sentence + two diverging bars centred on zero (pts/sem estimés). */
export function renderTradeImpact(score, { partnerName = "Partenaire", mineName = "Toi", scale = tradeImpactScale([score]), axisNote = "échelle commune aux offres affichées" } = {}) {
  const mine = score?.my_lineup_delta ?? null;
  const theirs = score?.their_lineup_delta ?? null;
  const window = tradeWindowLabel(score);
  const period = window ? ` sur ${window}` : "";
  const sentence = mine === null || theirs === null
    ? "Gain de lineup non déterminé pour au moins une équipe (couverture incomplète)."
    : `${escape(mineName)} ${signed(mine)}, ${escape(partnerName)} ${signed(theirs)} pts/sem estimés${period}.`;
  const reserves = tradeReserves(score, mineName === "Toi" ? {} : { mineName, partnerName });
  return `<div class="tc-impact">`
    + `<p class="tc-summary">${sentence}</p>`
    + `<div class="tc-bars" role="img" aria-label="${escape(`Gain de lineup : ${mineName} ${signed(mine)}, ${partnerName} ${signed(theirs)} pts/sem estimés`)}">`
    + bar(mineName, mine, scale, true) + bar(partnerName, theirs, scale, false)
    + `<small class="tc-axis">pts/sem estimés${window ? ` · moyenne ${window}` : ""}${axisNote ? ` · ${escape(axisNote)}` : ""}</small></div>`
    + (reserves.length ? `<ul class="tc-reserves">${reserves.map(text => `<li>${escape(text)}</li>`).join("")}</ul>` : "")
    + `</div>`;
}
