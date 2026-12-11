import { sosDifficultyFields } from './sos-insights.js?v=c553d8c0f3';
import { buildSosAiContext, combineSosAiContexts, SOS_HANDOFF_KEY } from './sos-ai-context.js?v=4f44f5a9de';
import { copyTextFrom, registerPageAiContext } from './ai-context-client.js?v=d42756c77d';
import { SOS_TEAM_CODES } from './wr-ros-sos.js?v=147c348b5d';
import {
  buildSosSummaryCardModel,
  buildSosBarChartModel,
  buildSosRankTrendModel,
  buildOpponentTimelineModel,
  buildSosEvaluationViewModel
} from './sos-view.js?v=d902f84b69';
const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const number = value => Number.isFinite(value) ? value.toLocaleString('fr-FR', { maximumFractionDigits: 2 }) : '—';
const date = value => value ? new Date(value).toLocaleString('fr-FR', { timeZone: 'Europe/Paris' }) : '—';
const shortDate = value => value ? new Date(value).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—';
const reasonLabels = { NO_REMAINING_GAMES: 'Aucun match restant', NO_COMPLETED_GAMES: 'Aucun match terminé', SCHEDULE_INCOMPLETE: 'Calendrier incomplet', SCHEDULE_UNAVAILABLE: 'Calendrier indisponible', DVP_PARTIAL: 'Données défensives partielles', DVP_UNAVAILABLE: 'Données défensives indisponibles', NO_PREGAME_ARCHIVE: 'Pas encore de prévision archivée', PARTIAL_PREGAME_ARCHIVE: 'Archives pré-match partielles' };
const labels = { FAVORABLE: 'Favorable', NEUTRAL: 'Neutre', DIFFICULT: 'Difficile', COMPLETE: 'Complète', PARTIAL: 'Partielle', UNAVAILABLE: 'Indisponible' };
const horizons = { FANTASY_ROS: 'Fantasy ROS · S14', NEXT_3: '3 prochains matchs', PAST: 'Passé · semaines terminées', FANTASY_PLAYOFFS: 'Playoffs · S15–17', NFL_ROS: 'NFL ROS · S18' };
export function filterSosTeams(teams, { team = '', difficulty = '', coverage = '', relativeDifficulty = '' } = {}) {
  return teams.filter(row => (!team || row.team === team) && (!difficulty || row.difficulty === difficulty) && (!relativeDifficulty || sosDifficultyFields(row).relativeDifficulty === relativeDifficulty) && (!coverage || row.coverageStatus === coverage));
}
const options = obj => Object.entries(obj).map(([value, label]) => `<option value="${escape(value)}">${escape(label)}</option>`).join('');

const perspectiveLabels = { CURRENT: 'Données actuelles', FROZEN: 'Passé figé (pré-match)', ARCHIVE: 'Snapshot historique', EVALUATION: 'Prévisions vs résultats' };

function renderSosRankTrend(trendModel) {
  if (!trendModel.points.length) {
    return '<p class="sos-rank-history">Historique du rang (même horizon et même méthode) : aucun snapshot archivé disponible.</p>';
  }
  const textList = trendModel.points.map(pt =>
    `<li><b>S${pt.week ?? '—'}</b> <span>${escape(shortDate(pt.asOf))}</span> <strong>${pt.rank !== null ? `#${pt.rank}` : 'Manquant'}</strong> <small>${pt.score !== null ? `${number(pt.score)} PPR` : 'indisponible'}</small></li>`
  ).join('');
  if (!trendModel.hasLine) {
    return `<div class="sos-trend-block">
      <p class="sos-rank-history">Historique du rang (même horizon, même méthode) : ${trendModel.validCount} capture${trendModel.validCount > 1 ? 's' : ''} disponible${trendModel.validCount > 1 ? 's' : ''} — au moins 2 points consécutifs requis pour tracer une courbe.</p>
      <ul class="sos-trend-list">${textList}</ul>
    </div>`;
  }
  const count = trendModel.points.length;
  const width = Math.max(260, count * 64);
  const height = 112;
  const x = i => 34 + (count === 1 ? (width - 54) / 2 : i * ((width - 54) / (count - 1)));
  const y = rank => 16 + ((rank - 1) / 31) * (height - 42);
  const polylines = trendModel.segments
    .filter(seg => seg.length >= 2)
    .map(seg => `<polyline points="${seg.map(pt => `${x(pt.index).toFixed(1)},${y(pt.rank).toFixed(1)}`).join(' ')}" fill="none" stroke="var(--grass)" stroke-width="2.4" stroke-linejoin="round" />`)
    .join('');
  const dots = trendModel.points.map(pt => pt.rank !== null
    ? `<g><circle cx="${x(pt.index).toFixed(1)}" cy="${y(pt.rank).toFixed(1)}" r="4" fill="var(--grass)"><title>S${pt.week ?? '—'} (${escape(shortDate(pt.asOf))}) : rang #${pt.rank} (${number(pt.score)})</title></circle><text x="${x(pt.index).toFixed(1)}" y="${(y(pt.rank) - 7).toFixed(1)}" text-anchor="middle" fill="var(--ink)" font-size="9.5">#${pt.rank}</text></g>`
    : `<g><line x1="${(x(pt.index) - 4).toFixed(1)}" y1="48" x2="${(x(pt.index) + 4).toFixed(1)}" y2="56" stroke="var(--red)" stroke-width="1.5" /><line x1="${(x(pt.index) + 4).toFixed(1)}" y1="48" x2="${(x(pt.index) - 4).toFixed(1)}" y2="56" stroke="var(--red)" stroke-width="1.5" /><title>S${pt.week ?? '—'} : donnée manquante</title></g>`
  ).join('');
  const xAxis = trendModel.points.map(pt => `<text x="${x(pt.index).toFixed(1)}" y="${height - 4}" text-anchor="middle" fill="var(--muted)" font-size="9.5">S${pt.week ?? '?'}</text>`).join('');
  const yAxis = [1, 16, 32].map(r => `<text x="26" y="${(y(r) + 3).toFixed(1)}" text-anchor="end" fill="var(--muted)" font-size="9.5">#${r}</text><line x1="30" y1="${y(r).toFixed(1)}" x2="${(width - 14).toFixed(1)}" y2="${y(r).toFixed(1)}" stroke="rgba(53,80,68,0.35)" />`).join('');
  return `<div class="sos-trend-block">
    <p class="sos-rank-history">Évolution du rang (1er en haut · captures compatibles du même horizon et de la même méthode · les trous interrompent la ligne). Les fenêtres de matchs évoluent chaque semaine : ce n’est pas une mesure isolée de progression défensive.</p>
    <div class="sos-trend-svg-wrap"><svg class="sos-trend-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="Évolution du rang archivé pour ${escape(trendModel.team)}">${yAxis}${polylines}${dots}${xAxis}</svg></div>
    <ul class="sos-trend-list">${textList}</ul>
  </div>`;
}

function renderOpponentTimeline(timeline) {
  if (!timeline.length) return '<p class="sos-note">Aucun match dans la semaine sélectionnée.</p>';
  return `<ol class="sos-timeline">${timeline.map(item => `
    <li class="sos-tl-item sos-tl-${item.status.toLowerCase()}">
      <span class="sos-tl-week">S${item.week}</span>
      <div class="sos-tl-main">
        <strong>${item.kind === 'BYE' ? 'BYE · Repos' : `vs ${escape(item.opponent)}`}</strong>
        <small>${item.kind === 'BYE' ? 'Hors dénominateur' : `${escape(date(item.kickoff))}${item.rawAllowed !== null ? ` · brut ${number(item.rawAllowed)} (${item.sampleGames ?? 0} m.)` : ''}${item.predictionSnapshotId ? ` · prév. ${escape(item.predictionSnapshotId.slice(0, 10))}` : ''}`}</small>
      </div>
      <b class="sos-tl-score">${item.adjustedDifficulty !== null ? number(item.adjustedDifficulty) : '—'}</b>
      <span class="sos-tl-badge sos-tl-badge-${item.status.toLowerCase()}">${escape(item.statusLabel)}</span>
    </li>`).join('')}</ol>`;
}

export function renderSosEvaluation(evaluation, { position = 'WR', teamFilter = '', weekFilter = null } = {}) {
  const vm = buildSosEvaluationViewModel(evaluation, { teamFilter, weekFilter });
  const scopeNote = vm.isFiltered
    ? `Sous-ensemble filtré : ${vm.filteredTotal} ligne${vm.filteredTotal > 1 ? 's' : ''} (${vm.filteredComparable} comparable${vm.filteredComparable > 1 ? 's' : ''}) — les KPI ci-dessus portent sur le snapshot entier (${vm.globalSample}/${vm.globalTotal}).`
    : `Snapshot entier : ${vm.filteredTotal} ligne${vm.filteredTotal > 1 ? 's' : ''} (${vm.filteredComparable} comparable${vm.filteredComparable > 1 ? 's' : ''}).`;

  const exclusionsHtml = vm.exclusions.length
    ? `<ul class="sos-excl-list">${vm.exclusions.map(item => `<li><span>${escape(item.label)}</span><b>${item.count}</b></li>`).join('')}</ul>`
    : '<p class="sos-note">Aucune observation exclue sur ce snapshot.</p>';

  const dumbbellRows = vm.points.map(pt => {
    if (!pt.comparable) {
      return `<li class="sos-eval-item sos-eval-excluded">
        <div class="sos-eval-label"><strong>S${pt.week} · ${escape(pt.offensiveTeam)} / ${escape(pt.defense)}</strong><small>Exclu : ${escape(pt.reasonLabel || 'données incomplètes')}</small></div>
        <div class="sos-eval-nums"><span class="sos-tl-badge sos-tl-badge-missing">Non comparable</span></div>
      </li>`;
    }
    const left = Math.min(pt.predictedPct, pt.actualPct);
    const span = Math.abs(pt.actualPct - pt.predictedPct);
    const over = pt.signedDiff > 0;
    const exact = pt.absoluteError === 0;
    const diffLabel = exact ? '0 (exact)' : `${pt.signedDiff > 0 ? '+' : '−'}${number(Math.abs(pt.signedDiff))}`;
    return `<li class="sos-eval-item">
      <div class="sos-eval-label">
        <strong>S${pt.week} · ${escape(pt.offensiveTeam)} / ${escape(pt.defense)}</strong>
        <small>Prévu ${number(pt.predicted)} → Observé ${number(pt.actual)} · écart ${escape(diffLabel)} (|err| ${number(pt.absoluteError)})</small>
      </div>
      <div class="sos-eval-track" aria-hidden="true">
        <span class="sos-eval-connector ${exact ? 'is-exact' : over ? 'is-over' : 'is-under'}" style="left:${left.toFixed(1)}%;width:${Math.max(span, 0.5).toFixed(1)}%"></span>
        <i class="sos-dot-pred" style="left:${pt.predictedPct.toFixed(1)}%" title="Prévu : ${number(pt.predicted)}"></i>
        <i class="sos-dot-act ${exact ? 'is-exact' : over ? 'is-over' : 'is-under'}" style="left:${pt.actualPct.toFixed(1)}%" title="Observé : ${number(pt.actual)}"></i>
      </div>
      <div class="sos-eval-nums"><b>|err| ${number(pt.absoluteError)}</b></div>
    </li>`;
  }).join('');

  return `
    <section class="sos-eval-global" aria-label="KPI globaux du snapshot d'évaluation">
      <div class="sos-eval-head">
        <div>
          <span class="sos-chip ${vm.insufficientSample ? 'DIFFICULT' : 'FAVORABLE'}">${vm.insufficientSample ? 'Échantillon insuffisant' : 'Mesures descriptives'}</span>
          <strong>Périmètre global · un seul snapshot (${vm.globalSample} observations / ${vm.globalTotal})</strong>
        </div>
      </div>
      <div class="sos-metrics">
        <div><b>${vm.globalSample}</b> observations / ${vm.globalTotal}</div>
        <div><b>${number(vm.mae)}</b> MAE collective ${escape(position)}</div>
        <div><b>${number(vm.spearman)}</b> corrélation de rang</div>
        <div><b>${number(vm.classificationAccuracyPct)} %</b> classes correctes</div>
      </div>
      <p class="sos-note">${vm.insufficientSample ? 'Échantillon insuffisant pour conclure sur la fiabilité.' : 'Mesures descriptives, sans garantie prédictive.'} Un snapshot à la fois ; ne pas additionner ces observations entre archives. Les erreurs de score ROS complet nécessitent tous les matchs de l’horizon.</p>
    </section>

    <section class="sos-eval-exclusions" aria-label="Exclusions du snapshot">
      <h3>Exclusions du snapshot (${vm.totalExcluded})</h3>
      ${exclusionsHtml}
    </section>

    <section class="sos-eval-compare" aria-label="Comparaison prévu et observé">
      <div class="sos-bars-head">
        <div>
          <strong>Prévu vs observé · ${escape(position)} PPR collectifs concédés / match</strong>
          <small>${escape(scopeNote)}</small>
        </div>
        <div class="sos-eval-legend" aria-label="Légende">
          <span><i class="sos-legend-pred" aria-hidden="true"></i> Prévu (○)</span>
          <span><i class="sos-legend-act" aria-hidden="true"></i> Observé (●)</span>
          <span>Échelle 0–${vm.scaleMax}</span>
        </div>
      </div>
      ${vm.points.length
        ? `<ol class="sos-eval-list">${dumbbellRows}</ol>`
        : '<p class="sos-note" style="padding:14px 16px;margin:0;">Aucune observation dans le filtre sélectionné.</p>'}
    </section>

    <details class="sos-method sos-eval-table-fold">
      <summary>Voir le tableau complet prévu / observé (${vm.filteredTotal} lignes)</summary>
      <div class="sos-table-wrap" tabindex="0" role="region" aria-label="Tableau d'évaluation SOS">
        <table>
          <caption>Prévisions archivées et points ${escape(position)} observés (${vm.isFiltered ? 'lignes filtrées' : 'snapshot entier'})</caption>
          <thead><tr><th>Semaine</th><th>Attaque / défense</th><th>Prévu</th><th>Observé</th><th>Erreur absolue / statut</th></tr></thead>
          <tbody>${vm.points.map(pt => `<tr><td>S${pt.week}</td><td>${escape(pt.offensiveTeam)} / ${escape(pt.defense)}</td><td>${number(pt.predicted)}</td><td>${number(pt.actual)}</td><td>${pt.reasonLabel ? escape(pt.reasonLabel) : number(pt.absoluteError)}</td></tr>`).join('') || '<tr><td colspan="5">Aucune ligne dans ce filtre.</td></tr>'}</tbody>
        </table>
      </div>
    </details>`;
}

export async function renderSosExplorer(app) {
  let position = new URLSearchParams(location.search).get('position') === 'RB' ? 'RB' : 'WR';
  app.innerHTML = `<header class="page-hero"><div class="shell page-hero-grid"><div><p class="eyebrow">Fantasy SOS Explorer · <span data-sos-position>${position}</span> · Full PPR</p><h1>Le calendrier <em>compte.</em></h1><p class="lede">Comparez les calendriers <span data-sos-position>${position}</span> des 32 équipes NFL, passés et à venir.</p><div class="sos-ruler" aria-hidden="true">PASSÉ <span>━━━━━━━━</span> MAINTENANT <span>━━━━━━━━</span> S14 / S17 / S18</div></div><aside class="page-stamp"><span>Position analysée</span><strong data-sos-position>${position}</strong><small>Rang 1 = calendrier le plus favorable</small></aside></div></header>
    <section class="section"><div class="shell sos-workspace">
    <div class="sos-controls">
      <label>Position<select id="sos-position"><option value="WR">WR</option><option value="RB">RB</option></select></label>
      <label>Horizon<select id="sos-horizon">${options(horizons)}</select></label>
      <label>Perspective<select id="sos-perspective"><option value="CURRENT">Données actuelles</option><option value="FROZEN">Passé figé</option><option value="ARCHIVE">Snapshot historique</option><option value="EVALUATION">Prévisions vs résultats</option></select></label>
      <label>Équipe<select id="sos-team"><option value="">Toutes les équipes (32)</option>${options(Object.fromEntries(Object.keys(SOS_TEAM_CODES).sort().map(t => [t, t])))}</select></label>
      <button type="button" id="sos-refresh">Actualiser</button>
    </div>
    <div class="sos-subbar">
      <label class="sos-snapshot-field" id="sos-snapshot-wrap">Snapshot<select id="sos-snapshot" disabled><option value="">Aucune archive disponible</option></select></label>
      <p id="sos-status" role="status" aria-live="polite">Chargement des sources…</p>
    </div>
    <details class="sos-fold-filters" id="sos-advanced-filters">
      <summary><span id="sos-filters-summary">Filtres avancés (difficulté, couverture, semaine)</span></summary>
      <div class="sos-filters">
        <label>Difficulté relative<select id="sos-relative"><option value="">Toutes</option>${options({ FAVORABLE: 'Favorable · rangs 1–10', NEUTRAL: 'Intermédiaire · 11–22', DIFFICULT: 'Difficile · 23–32' })}</select></label>
        <label>Difficulté absolue<select id="sos-difficulty"><option value="">Toutes</option>${options({ FAVORABLE: 'Favorable', NEUTRAL: 'Neutre', DIFFICULT: 'Difficile' })}</select></label>
        <label>Couverture<select id="sos-coverage"><option value="">Toutes</option>${options({ COMPLETE: 'Complète', PARTIAL: 'Partielle', UNAVAILABLE: 'Indisponible' })}</select></label>
        <label>Semaines affichées<select id="sos-weeks"><option value="">Tout l’horizon</option>${options(Object.fromEntries(Array.from({ length: 18 }, (_, i) => [i + 1, `Semaine ${i + 1}`])))}</select></label>
      </div>
      <p class="sos-note">Les filtres réduisent l’affichage, jamais le score ni le rang de l’horizon.</p>
    </details>
    <div id="sos-results" aria-busy="true"></div>
    <div class="sos-ai"><button type="button" id="sos-copy" disabled>Copier WR + RB pour l’IA</button> <button type="button" id="sos-coach" disabled>Analyser dans le Coach</button><details><summary>Options d’export IA</summary><div class="sos-filters"><label>Équipes<select id="sos-scope"><option value="ALL">32 équipes</option><option value="SELECTED">Équipe sélectionnée</option><option value="EXTREMES">Top 10 + Bottom 10</option></select></label><label>Détail<select id="sos-detail"><option value="FULL">Adversaires et méthode</option><option value="COMPACT">Résumé compact</option></select></label><label>Format<select id="sos-format"><option value="MARKDOWN">Markdown</option><option value="JSON">JSON versionné</option></select></label><label><input type="checkbox" id="sos-compare"> Comparer passé et futur</label></div></details><p id="sos-ai-status" role="status" aria-live="polite"></p></div>
    <details class="sos-method"><summary>Méthode, sources et limites</summary><div id="sos-sources"></div><p><span data-sos-position>${position}</span> PPR concédés par match, ajustés : production de tous les <span data-sos-position>${position}</span> adverses, pas une projection individuelle. Moyenne des adversaires de la fenêtre, régression vers la moyenne NFL (k = 3). Rang 1 = plus favorable. Byes hors dénominateur ; matchs commencés exclus des fenêtres futures. PAST courant utilise les données actuelles ; seul le passé figé conserve les prévisions authentiques.</p><p>La difficulté relative suit le rang (1–10 favorable, 11–22 intermédiaire, 23–32 difficile), égalités conservées. La difficulté absolue compare le score à la moyenne NFL (±12 %). Un rang extrême peut rester neutre. La couverture mesure les données disponibles, pas la précision prédictive.</p><p>Un calendrier favorable ne constitue pas une recommandation ADD ou START. Rôle, routes, targets, disponibilité et coût de coupe restent prioritaires. Aucune projection Sleeper n’est modifiée.</p></details></div></section>`;
  const el = id => app.querySelector(`#sos-${id}`);
  let capturedHorizons = null;
  let feedback = null;
  let response = null; let evaluation = null; let trends = []; let requestNumber = 0;
  const state = () => ({ team: el('team').value, difficulty: el('difficulty').disabled ? '' : el('difficulty').value, coverage: el('coverage').disabled ? '' : el('coverage').value, relativeDifficulty: el('relative').disabled ? '' : el('relative').value });
  const exportContext = (format = el('format').value) => {
    if (el('results').getAttribute('aria-busy') !== 'false') throw Error('Chargement du snapshot en cours.');
    return buildSosAiContext(response, {
    scope: el('scope').value, team: el('team').value, detail: el('detail').value, format,
    filters: { ...state(), displayedWeek: el('weeks').value || null, perspective: el('perspective').value },
    modelFeedback: evaluation ?? feedback, trends,
    comparisons: el('compare').checked ? Object.values(capturedHorizons ?? {}).filter(row => row.window.horizon !== response?.window.horizon && row.window.horizon !== 'NFL_ROS') : []
    });
  };
  // The other position for the combined export, same horizon and perspective. Archives and
  // evaluations are position-specific snapshots: those views export the displayed position only.
  const otherCache = new Map();
  const loadOtherPosition = (other, horizon, perspective) => {
    const key = `${other}:${horizon}:${perspective}`;
    if (!otherCache.has(key)) otherCache.set(key, (async () => {
      const query = new URLSearchParams({ position: other, horizon });
      if (perspective === 'FROZEN') query.set('perspective', 'FROZEN');
      const json = url => fetch(url, { signal: AbortSignal.timeout(15000) }).then(r => r.ok ? r.json() : null);
      const [loaded, trendData, snapshots] = await Promise.all([
        json(`/api/sos${perspective === 'FROZEN' ? '' : '/bundle'}?${query}`),
        perspective === 'FROZEN' ? null : json(`/api/sos/trends?position=${other}&horizon=${encodeURIComponent(horizon)}`).catch(() => null),
        perspective === 'FROZEN' ? null : json(`/api/sos/snapshots?position=${other}`).catch(() => null)
      ]);
      if (!loaded) throw Error(`Données ${other} indisponibles.`);
      const feedbackId = snapshots?.snapshots?.[0]?.snapshotId;
      const otherFeedback = feedbackId ? await json(`/api/sos/evaluation?position=${other}&snapshotId=${encodeURIComponent(feedbackId)}`).catch(() => null) : null;
      return { snapshot: loaded.horizons ? loaded.horizons[horizon] : loaded, horizons: loaded.horizons ?? null, feedback: otherFeedback,
        trends: (trendData?.snapshots ?? []).map(row => ({ ...row, methodologyVersion: trendData.methodologyVersion, horizon: trendData.horizon })) };
    })().catch(error => { otherCache.delete(key); throw error; }));
    return otherCache.get(key);
  };
  let combinedNote = '';
  const exportCombined = async () => {
    const format = el('format').value;
    const current = exportContext(format);
    const perspective = el('perspective').value;
    const other = position === 'RB' ? 'WR' : 'RB';
    if (!['CURRENT', 'FROZEN'].includes(perspective)) { combinedNote = `Vue archive : seul ${position} est exporté (snapshots propres à chaque position).`; return current; }
    try {
      const data = await loadOtherPosition(other, el('horizon').value, perspective);
      const text = buildSosAiContext(data.snapshot, {
        scope: el('scope').value, team: el('team').value, detail: el('detail').value, format,
        filters: { ...state(), displayedWeek: el('weeks').value || null, perspective }, modelFeedback: data.feedback, trends: data.trends,
        comparisons: el('compare').checked ? Object.values(data.horizons ?? {}).filter(row => row.window.horizon !== data.snapshot?.window.horizon && row.window.horizon !== 'NFL_ROS') : []
      });
      combinedNote = 'Rapport combiné WR + RB copié.';
      return combineSosAiContexts([{ position, text: current }, { position: other, text }], format);
    } catch (error) {
      combinedNote = `${error.message} Seul ${position} a été copié.`;
      return current;
    }
  };
  registerPageAiContext(() => exportCombined());
  for (const action of ['copy', 'coach']) el(action).addEventListener('click', async () => {
    try {
      if (action === 'copy') {
        el('ai-status').textContent = 'Préparation du rapport WR + RB…';
        await copyTextFrom(exportCombined());
        el('ai-status').textContent = combinedNote;
      } else { sessionStorage.setItem(SOS_HANDOFF_KEY, exportContext('JSON')); location.assign('/coach/'); }
    } catch (error) { el('ai-status').textContent = error.message; }
  });
  function syncFilterSummary() {
    const active = [
      !el('relative').disabled && el('relative').value,
      !el('difficulty').disabled && el('difficulty').value,
      !el('coverage').disabled && el('coverage').value,
      el('weeks').value
    ].filter(Boolean).length;
    el('filters-summary').textContent = active
      ? `Filtres avancés · ${active} actif${active > 1 ? 's' : ''} (difficulté, couverture, semaine)`
      : 'Filtres avancés (difficulté, couverture, semaine)';
  }
  function draw(focusTarget = null) {
    syncFilterSummary();
    if (evaluation) {
      el('results').innerHTML = renderSosEvaluation(evaluation, {
        position,
        teamFilter: el('team').value,
        weekFilter: el('weeks').value || null
      });
      return;
    }
    if (!response) return;
    const filtered = filterSosTeams(response.teams, state());
    const selectedTeam = el('team').value;
    const perspectiveLabel = perspectiveLabels[el('perspective').value] || el('perspective').value;
    const summaryModel = buildSosSummaryCardModel(response, filtered, { selectedTeam, position });
    const barModel = buildSosBarChartModel(response, filtered, { selectedTeam });

    const summaryHtml = summaryModel ? `
      <section class="sos-summary-card" aria-label="Synthèse SOS">
        <div class="sos-summary-top">
          <span class="sos-chip FAVORABLE">${escape(perspectiveLabel)}</span>
          <span class="sos-summary-scope">${escape(summaryModel.scopeLabel)} · ${escape(horizons[el('horizon').value] || '')}</span>
        </div>
        <div class="sos-summary-grid">
          <div><span>Équipe</span><strong>${escape(summaryModel.team)}</strong><small>${escape(position)} · Full PPR</small></div>
          <div><span>Rang relatif</span><strong>${summaryModel.rank !== null ? `#${summaryModel.rank}` : '—'} <small>/ ${summaryModel.rankedTeams}</small></strong><small>${escape(summaryModel.relativeLabel)}</small></div>
          <div><span>Score absolu</span><strong>${number(summaryModel.sosScore)}</strong><small>${escape(summaryModel.absoluteLabel)}${summaryModel.leagueAverage !== null ? ` · moy. NFL ${number(summaryModel.leagueAverage)}` : ''}</small></div>
          <div><span>Couverture</span><strong>${summaryModel.coveredGames}/${summaryModel.gamesInWindow} m.</strong><small>${summaryModel.coveragePct !== null ? `${number(summaryModel.coveragePct)} % · ` : ''}${escape(summaryModel.coverageLabel)}</small></div>
        </div>
        <p class="sos-summary-sentence">${escape(summaryModel.sentence)}</p>
      </section>` : '';

    const barsHtml = barModel.rows.length ? `
      <section class="sos-bars-panel" aria-label="Barres comparatives des scores SOS">
        <div class="sos-bars-head">
          <div>
            <strong>Scores comparés · ${escape(position)} PPR collectifs concédés / match</strong>
            <small>Échelle commune 0 à ${barModel.scaleMax}${barModel.leagueAverage !== null ? ` · repère pointillé = moyenne NFL (${number(barModel.leagueAverage)})` : ''} · cliquez une équipe pour la cibler</small>
          </div>
          <span>${barModel.rows.length} équipe${barModel.rows.length > 1 ? 's' : ''} affichée${barModel.rows.length > 1 ? 's' : ''}</span>
        </div>
        <ol class="sos-bars-list">${barModel.rows.map(row => `
          <li class="sos-bar-item${row.selected ? ' is-selected' : ''}">
            <button type="button" class="sos-bar-btn" data-sos-pick="${escape(row.team)}" aria-pressed="${row.selected}">
              <span class="sos-bar-rank">${row.rank !== null ? `#${row.rank}` : '—'}</span>
              <strong class="sos-bar-team">${escape(row.team)}</strong>
              <span class="sos-bar-track" aria-hidden="true">
                ${barModel.leagueAveragePct !== null ? `<i class="sos-bar-avg" style="left:${barModel.leagueAveragePct.toFixed(1)}%"></i>` : ''}
                ${row.barPct !== null ? `<em class="sos-bar-fill sos-bar-${escape(row.relativeDifficulty || 'NEUTRAL')}" style="width:${row.barPct.toFixed(1)}%"></em>` : ''}
              </span>
              <span class="sos-bar-val">${row.sosScore !== null ? number(row.sosScore) : 'Indisp.'}${row.partial ? ' <small>part.</small>' : ''}</span>
            </button>
          </li>`).join('')}
        </ol>
      </section>` : '';

    el('results').innerHTML = `${summaryHtml}${barsHtml}
      <p class="sos-scroll-hint">Ouvrez une équipe dans le tableau pour voir la courbe de rang et la frise des adversaires.</p>
      <div class="sos-table-wrap" tabindex="0" role="region" aria-label="Tableau SOS défilant"><table class="sos-table"><caption>${response.rankedTeams === 32 ? 'Classement complet — 32/32 équipes classées' : `Classement partiel — ${response.rankedTeams}/32 équipes classées`} · ${filtered.length} affichées</caption><thead><tr><th scope="col">Rang</th><th scope="col">Équipe / calendrier</th><th scope="col">${position} PPR concédés<br>par match, ajustés</th><th scope="col">Couverture</th></tr></thead><tbody>${filtered.map(team => {
      const categories = sosDifficultyFields(team);
      const trendModel = buildSosRankTrendModel(trends, response, team.team);
      const timeline = buildOpponentTimelineModel(team, { position, weekFilter: el('weeks').value || null });
      const openByDefault = selectedTeam === team.team ? ' open' : '';
      return `<tr${selectedTeam === team.team ? ' class="sos-row-selected"' : ''}><td class="sos-rank">${team.rank ?? '—'}</td><td><details${openByDefault}><summary><strong>${escape(team.team)}</strong><span class="sos-chip ${escape(categories.relativeDifficulty || '')}">${escape(categories.relativeDifficulty === 'NEUTRAL' ? 'Intermédiaire' : labels[categories.relativeDifficulty] || 'Non classé')}</span></summary><p>Difficulté absolue : ${escape(labels[categories.absoluteDifficulty] || 'Non classé')} (seuil ±12 %).</p>${renderSosRankTrend(trendModel)}${renderOpponentTimeline(timeline)}</details>${team.reason ? `<small class="sos-reason">${escape(reasonLabels[team.reason] || 'Données insuffisantes')}</small>` : ''}</td><td class="sos-score">${number(team.sosScore)}${team.coverageStatus === 'PARTIAL' ? '<small>Indicatif</small>' : ''}</td><td><b>${team.coveredGames}/${team.gamesInWindow} matchs</b><small>${number(team.coveragePct)} % · ${escape(labels[team.coverageStatus])}${!team.scheduleComplete ? ' · calendrier incomplet' : ''}</small></td></tr>`;
    }).join('') || '<tr><td colspan="4">Aucune équipe ne correspond aux filtres.</td></tr>'}</tbody></table></div>`;

    el('results').querySelectorAll('[data-sos-pick]').forEach(btn => {
      btn.addEventListener('click', () => {
        const picked = btn.dataset.sosPick;
        el('team').value = el('team').value === picked ? '' : picked;
        draw({ pick: picked });
      });
    });
    if (focusTarget?.pick) {
      el('results').querySelector(`[data-sos-pick="${CSS.escape(focusTarget.pick)}"]`)?.focus({ preventScroll: true });
    }
  }
  async function load() {
    const request = ++requestNumber;
    const perspective = el('perspective').value;
    const needsSnapshot = ['ARCHIVE', 'EVALUATION'].includes(perspective);
    el('snapshot').disabled = !needsSnapshot;
    el('snapshot-wrap').hidden = !needsSnapshot;
    el('horizon').disabled = perspective === 'FROZEN' || perspective === 'EVALUATION';
    el('relative').disabled = perspective === 'EVALUATION';
    el('difficulty').disabled = perspective === 'EVALUATION'; el('coverage').disabled = perspective === 'EVALUATION';
    if (perspective === 'FROZEN') el('horizon').value = 'PAST';
    if (perspective === 'EVALUATION') el('horizon').value = 'NFL_ROS';
    response = null; evaluation = null; feedback = null; trends = []; capturedHorizons = null;
    el('compare').checked = false; el('compare').disabled = ['FROZEN', 'EVALUATION'].includes(perspective);
    el('ai-status').textContent = '';
    for (const action of ['copy', 'coach']) el(action).disabled = true;
    el('results').innerHTML = '';
    el('results').setAttribute('aria-busy', 'true');
    el('status').textContent = 'Chargement du snapshot…';
    try {
      if (['ARCHIVE', 'EVALUATION'].includes(perspective) && !el('snapshot').value) throw Error('Aucun snapshot archivé : le suivi commence à son activation, sans prévisions inventées.');
      const query = new URLSearchParams({ position, horizon: el('horizon').value });
      if (perspective === 'FROZEN') query.set('perspective', 'FROZEN');
      if (['ARCHIVE', 'EVALUATION'].includes(perspective)) query.set('snapshotId', el('snapshot').value);
      const res = await fetch(`/api/sos${perspective === 'EVALUATION' ? '/evaluation' : perspective === 'FROZEN' ? '' : '/bundle'}?${query}`);
      if (!res.ok) throw Error('Sources indisponibles. Réessayez avec Actualiser.');
      const loaded = await res.json();
      const payload = loaded.horizons ? loaded.horizons[el('horizon').value] : loaded;
      if (request !== requestNumber) return;
      capturedHorizons = loaded.horizons ?? null;
      evaluation = perspective === 'EVALUATION' ? payload : null; response = evaluation ? payload.forecast ?? null : payload;
      el('status').textContent = `${perspective === 'EVALUATION' ? 'Évaluation au' : 'Snapshot au'} ${shortDate(payload.asOf || payload.evaluatedAt)}${payload.window ? ` · S${payload.window.startWeek}–${payload.window.endWeek}` : ''} · ${perspective === 'CURRENT' ? 'données actuelles' : perspective === 'FROZEN' ? 'prévisions pré-match figées' : 'archive immuable'}`;
      el('sources').innerHTML = response && !evaluation ? `<p class="method-provenance">Snapshot : ${escape(payload.snapshotId)}<br>Capture : ${escape(date(payload.asOf || payload.evaluatedAt))}</p><p>Méthode ${escape(response.methodologyVersion)} · k ${response.shrinkGames} · moyenne NFL ${number(response.leagueAverage)}</p>${Object.entries(response.sources).map(([key, source]) => `<p><b>${escape(key)}</b> · ${escape(source.source)}<br>Collecte ${escape(date(source.fetchedAt))} · hash ${escape(source.inputHash)}${source.completedWeeks ? `<br>Semaines DvP : ${escape(source.completedWeeks.join(', '))}` : ''}</p>`).join('')}<p>${escape(response.warnings.join(' · '))}</p>` : '<p>Prévisions strictement pré-match ; résultats confirmés et complets uniquement. Les valeurs manquantes restent exclues.</p>';
      if (!['FROZEN', 'EVALUATION'].includes(perspective)) {
        const feedbackId = perspective === 'ARCHIVE' ? response.snapshotId : el('snapshot').value;
        const [historyResult, feedbackResult] = await Promise.allSettled([
          fetch(`/api/sos/trends?position=${position}&horizon=${encodeURIComponent(el('horizon').value)}`, { signal: AbortSignal.timeout(10000) }).then(r => r.ok ? r.json() : null),
          feedbackId ? fetch(`/api/sos/evaluation?position=${position}&snapshotId=${encodeURIComponent(feedbackId)}`, { signal: AbortSignal.timeout(10000) }).then(r => r.ok ? r.json() : null) : Promise.resolve(null)
        ]);
        if (request !== requestNumber) return;
        trends = historyResult.status === 'fulfilled' ? (historyResult.value?.snapshots ?? []).map(row => ({ ...row, methodologyVersion: historyResult.value.methodologyVersion, horizon: historyResult.value.horizon })) : [];
        feedback = feedbackResult.status === 'fulfilled' ? feedbackResult.value : null;
      }
      draw();
      for (const action of ['copy', 'coach']) el(action).disabled = !response;
    } catch (error) { if (request === requestNumber) { response = null; evaluation = null; el('results').innerHTML = ''; el('sources').textContent = ''; el('status').textContent = error.message; } }
    finally { if (request === requestNumber) el('results').setAttribute('aria-busy', 'false'); }
  }
  for (const id of ['team', 'relative', 'difficulty', 'coverage', 'weeks']) el(id).addEventListener('change', draw);
  for (const id of ['horizon', 'perspective', 'snapshot']) el(id).addEventListener('change', load);
  el('refresh').addEventListener('click', load);
  async function loadSnapshots() {
    const selectedPosition = position;
    el('snapshot').innerHTML = '<option value="">Aucune archive disponible</option>';
    try {
      const res = await fetch(`/api/sos/snapshots?position=${position}`); const data = await res.json();
      if (selectedPosition !== position) return;
      if (data.snapshots?.length) el('snapshot').innerHTML = data.snapshots.map(s => `<option value="${escape(s.snapshotId)}">S${s.week} · ${escape(date(s.asOf))}</option>`).join('');
    } catch { /* Current exploration remains available without archive storage. */ }
  }
  el('position').value = position;
  el('position').addEventListener('change', async () => {
    position = el('position').value;
    const url = new URL(location.href); url.searchParams.set('position', position); history.replaceState(null, '', url);
    app.querySelectorAll('[data-sos-position]').forEach(node => { node.textContent = position; });
    ++requestNumber;
    response = null; evaluation = null;
    el('sources').textContent = '';
    el('status').textContent = 'Chargement du snapshot…';
    el('results').innerHTML = '';
    el('results').setAttribute('aria-busy', 'true');
    for (const action of ['copy', 'coach']) el(action).disabled = true;
    await loadSnapshots();
    await load();
  });
  await loadSnapshots();
  await load();
}
