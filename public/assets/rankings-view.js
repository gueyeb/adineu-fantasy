import { tierChip, tierSeparator } from "./tier-view.js?v=d3a45b4046";
import { BOOM_BUST_THRESHOLDS } from "./boom-bust.js?v=25ff15b13a";

// ADIN-19 G2: four columns, each player's floor–ceiling range drawn on one scale per table.
// Pure presentation of /api/rankings rows; ranks and values are never recomputed here.
const escape = value => String(value ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const pts = value => Number.isFinite(value) ? value.toFixed(1).replace(".", ",") : "—";
const pct = value => Number.isFinite(value) ? `${Math.round(value)} %` : "—";

function range(row, scale) {
  const { floor, ceiling, projection } = row;
  if (![floor, ceiling, projection].every(Number.isFinite) || ceiling < floor || scale <= 0) return `<small class="rk-range-text">Fourchette non disponible</small>`;
  const at = value => `${Math.max(0, Math.min(100, value / scale * 100)).toFixed(1)}%`;
  return `<span class="rk-range" aria-hidden="true"><span class="rk-range-band" style="left:${at(Math.max(0, floor))};width:calc(${at(ceiling)} - ${at(Math.max(0, floor))})"></span><span class="rk-range-mark" style="left:${at(Math.max(0, projection))}"></span></span>`
    + `<small class="rk-range-text">${pts(floor)} – ${pts(ceiling)} · Boom ${pct(row.boomPct)} · Bust ${pct(row.bustPct)}</small>`;
}

function matchup(row) {
  if (row.matchup?.opponent) return `${escape(row.matchup.opponent)} · ${escape(row.matchup.label)}${row.matchup.rank ? ` #${row.matchup.rank}` : ""}`;
  return row.injuryStatus === "BYE" ? "BYE" : "";
}

function boomNote(position) {
  const t = BOOM_BUST_THRESHOLDS[position];
  return t ? `Boom / Bust : probabilité d’atteindre ${t.boom} pts ou plus / ${t.bust} pts ou moins (seuils ${escape(position)}).` : "Boom / Bust : probabilité de franchir le seuil haut / bas du poste de chaque joueur.";
}

export function renderRankingsTable(rows, { position }) {
  const scale = Math.max(0, ...rows.map(row => row.ceiling).filter(Number.isFinite));
  const body = rows.map((row, index) => {
    const status = row.injuryStatus && row.injuryStatus !== "BYE" ? ` <span class="rk-status">${escape(row.injuryStatus)}</span>` : "";
    const details = [escape(row.position), escape(row.nflTeam), matchup(row)].filter(Boolean).join(" · ");
    return `${tierSeparator({ ...row, position }, index ? { ...rows[index - 1], position } : null, 4)}<tr>
      <td>${row.rank ?? "—"}</td>
      <td>${tierChip(row.tier)}<strong>${escape(row.name)}</strong>${status}<br><small>${details}</small></td>
      <td class="rk-proj"><b>${pts(row.projection)}</b>${range(row, scale)}</td>
      <td>${escape(row.holder ?? "Free agent")}</td></tr>`;
  }).join("");
  return `<div class="table-wrap" tabindex="0" role="region" aria-label="Classements ${escape(position)}"><table class="rk-table"><thead><tr><th scope="col" aria-label="Rang">#</th><th scope="col">Joueur</th><th scope="col">Projection et fourchette</th><th scope="col">Équipe fantasy</th></tr></thead><tbody>${body || '<tr><td colspan="4">Aucun joueur dans ce filtre.</td></tr>'}</tbody></table></div>
    <p class="note">Barre : fourchette plancher – plafond (20e – 80e percentile calibré), trait = projection. Même échelle pour tout le tableau. ${boomNote(position)}</p>`;
}
