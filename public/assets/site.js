import { renderSosExplorer } from "./sos-explorer.js?v=e8f2f00829";
import { renderDashboard } from "./public-week.js?v=e65d56bcf5";
import { loadSavedTeam, matchesSavedTeam } from "./team-preference.js?v=b80fa08465";
import { buildStandingsViewModel, buildRankChartModel } from "./standings-view.js?v=27af934c80";
import {
  listArchiveManagers,
  pickDefaultHistoryManager,
  buildManagerAnnualPathModel,
  buildTradeChartsModel
} from "./history-view.js?v=7905175a62";
import {
  buildPowerSectionModel,
  buildRaceSectionModel,
  buildProbabilitySectionModel,
  buildPowerSynthesis
} from "./power-view.js?v=687d9855e0";
import { buildSharedPlayoffContext } from "./playoff-context.js?v=f8c3def9a3";
import { calculatePowerRankings, MINIMUM_COMPLETED_WEEKS, POWER_WEIGHTS } from "./power-rankings.js?v=b3edd84ff5";
import {
  ACTIVE_MANAGERS_2026,
  RIVALRY_CRITERIA,
  RIVALRY_WEEK,
  buildRivalryRecords,
  buildSleeperWeek,
  buildSleeperSeasonMeetings,
  sleeperManager
} from "./rivalry-week.js?v=adb53f3728";
import { buildRivalryStatusModel, buildRivalryCardModel } from "./rivalry-view.js?v=4a872f50ef";
import { accountNote, describeIdentity, managerLabel, teamLabel } from "./manager-identity.js?v=7f451cdf4d";
import { renderTradesPage } from "./trade-ui.js?v=a47458116f";
import { renderMatchupsHub } from "./matchups-live.js?v=ce54296401";
import { calculatePlayoffRace } from "./playoff-race.js?v=4133a5df17";
import { calculateLuck, calculateRankHistory } from "./standings-luck.js?v=0664490db9";
import { resolveOperationalWeek } from "./nfl-week.js?v=8f9fa3f5b2";
import { renderTeamsHub } from "./teams.js?v=58802f445e";
import { buildYahooRecordBook } from "./record-book.js?v=0ebb2a4e56";
import { listRosterIdentities } from "./roster-view.js?v=120de9d74d";
import { GENERAL_SETTINGS_2026 } from "./league-settings.js?v=886f353394";
import { appendManagerPreferences, copyTextFrom, getPageAiContext, shareableContextFile } from "./ai-context-client.js?v=78762d124b";
import {
  simulatePlayoffProbabilities,
  formatProjectedRecord,
  NEAR_WEEKS,
  FAR_WEEK_SHRINK,
  DEFAULT_SIMULATIONS
} from "./playoff-probabilities.js?v=acf14f0fe2";

const SUPABASE_URL = "https://juosrzsffvjprqhdyado.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_7Bu9q2dKz0WEol94OGVhHw_xjSwHeHu";
const CURRENT_SEASON = 2026;
import { buildSleeperTrades, buildTradeRanking, buildTradeRecords } from "./trade-ledger.js?v=4178df92fb";
import { SLEEPER_API, SLEEPER_LEAGUE_ID, sleeperGet } from "./sleeper-client.js?v=7e417ce899";
import { renderFreshness } from "./freshness.js?v=1e03edf4b4";

const primaryRoutes = [
  ["home", "/", "Dashboard"],
  ["matchups", "/matchups/", "Matchups"],
  ["standings", "/standings/", "Classements"],
  ["teams", "/teams/", "Équipes"],
  ["power-rankings", "/power-rankings/", "Power"],
  ["rivalry-week", "/rivalry-week/", "Rivalités"]
];

const page = document.body.dataset.page || "home";
const isToolsPage = page === "trades" || page === "sos";
const isArchivesPage = page === "history" || page === "hall-of-fame" || page === "franchises";

document.getElementById("site-header").innerHTML = `
  <header class="site-header">
    <div class="nav-wrap">
      <a class="brand" href="/" aria-label="Adineu NFL — Tableau de bord">
        <span class="brand-mark" aria-hidden="true">A</span>
        <span class="brand-copy">Adineu NFL<small>Fantasy League · depuis 2019</small></span>
      </a>
      <button class="nav-toggle" type="button" aria-expanded="false" aria-controls="main-nav">Menu</button>
      <nav class="nav-links" id="main-nav" aria-label="Navigation principale">
        ${primaryRoutes.map(([key, href, label]) => `<a href="${href}"${key === page ? ' aria-current="page"' : ""}>${label}</a>`).join("")}
        <div class="nav-menu${isToolsPage ? " active" : ""}">
          <button class="nav-menu-trigger" type="button" aria-expanded="false" aria-controls="tools-menu"${isToolsPage ? ' aria-current="true"' : ""}>
            Tools <span aria-hidden="true">⌄</span>
          </button>
          <div class="nav-submenu" id="tools-menu">
            <a href="/sos/"${page === "sos" ? ' aria-current="page"' : ""}><strong>Fantasy SOS Explorer</strong><small>Calendriers WR / RB · passé, futur et suivi</small></a>
            <a href="/trades/#recommendations"${page === "trades" ? ' aria-current="page"' : ""}>
              <strong>Trade Finder</strong>
              <small>Opportunités pour chaque équipe</small>
            </a>
            <a href="/trades/#calculator">
              <strong>Trade Calculator</strong>
              <small>Comparer deux groupes de joueurs</small>
            </a>
            <a href="/trades/#waivers">
              <strong>Waiver Wire</strong>
              <small>Free agents disponibles par poste</small>
            </a>
            <a href="/trades/#advisor">
              <strong>Start/Sit Advisor</strong>
              <small>Alertes lineup, blessures et remplaçants</small>
            </a>
          </div>
        </div>
        <div class="nav-menu nav-menu-end${isArchivesPage ? " active" : ""}">
          <button class="nav-menu-trigger" type="button" aria-expanded="false" aria-controls="archives-menu"${isArchivesPage ? ' aria-current="true"' : ""}>
            Archives <span aria-hidden="true">⌄</span>
          </button>
          <div class="nav-submenu" id="archives-menu">
            <a href="/history/"${page === "history" ? ' aria-current="page"' : ""}><strong>Historique 2019–2025</strong><small>Saison par saison, podiums et bilan trades</small></a>
            <a href="/hall-of-fame/"${page === "hall-of-fame" ? ' aria-current="page"' : ""}><strong>Hall of Fame</strong><small>Sept champions et records all-time</small></a>
            <a href="/franchises/"${page === "franchises" ? ' aria-current="page"' : ""}><strong>Franchises</strong><small>Dossiers historiques des 15 managers</small></a>
          </div>
        </div>
      </nav>
    </div>
  </header>`;

const dockItems = [
  ["home", "/", "Accueil", '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>'],
  ["matchups", "/matchups/", "Matchups", '<path d="M13 2 4 14h6l-1 8 9-12h-6z"/>'],
  ["standings", "/standings/", "Tables", '<path d="M4 18h4V10H4zm6 0h4V5h-4zm6 0h4v-7h-4z"/>'],
  ["teams", "/teams/", "Équipes", '<path d="M12 12a4 4 0 1 0-4-4 4 4 0 0 0 4 4zm-7 8a7 7 0 0 1 14 0z"/>'],
  ["tools", "/trades/", "Tools", '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L4 17l3 3 5.3-5.3a4 4 0 0 0 5.4-5.4l-2.3 2.3-2.8-2.8z"/>']
];

document.getElementById("site-footer").innerHTML = `
  <footer class="site-footer">
    <div class="footer-wrap">
      <span><strong>Adineu NFL</strong> · notre ligue, nos archives.</span>
      <span>Yahoo 2019–2025 · Sleeper à partir de 2026</span>
      <a class="context-copy-btn" href="/coach/">Coach privé</a>
      <button class="context-copy-btn" type="button" id="copy-context-btn" title="Copier ton roster et les règles de ligue pour un chat IA">
        <span class="context-copy-icon" aria-hidden="true">📋</span><span class="context-copy-label">Contexte IA</span>
      </button>
    </div>
  </footer>
  <nav class="mobile-dock" aria-label="Navigation rapide mobile">
    ${dockItems.map(([key, href, label, iconPath]) => {
      const active = key === "tools" ? isToolsPage : key === page;
      return `<a href="${href}" class="mobile-dock-item${active ? " active" : ""}"${active ? ' aria-current="page"' : ""}>
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${iconPath}</svg>
        <span>${label}</span>
      </a>`;
    }).join("")}
  </nav>`;

const navToggle = document.querySelector(".nav-toggle");
const mainNav = document.getElementById("main-nav");
const navMenus = [...document.querySelectorAll(".nav-menu")];

function setMenuOpen(menu, open) {
  menu.classList.toggle("open", open);
  menu.querySelector(".nav-menu-trigger")?.setAttribute("aria-expanded", String(open));
}

function closeAllMenus(except = null) {
  for (const menu of navMenus) {
    if (menu !== except) setMenuOpen(menu, false);
  }
}

function setMobileNavOpen(open) {
  mainNav.classList.toggle("open", open);
  navToggle.setAttribute("aria-expanded", String(open));
  if (!open) closeAllMenus();
}

navToggle.addEventListener("click", () => {
  setMobileNavOpen(!mainNav.classList.contains("open"));
});

for (const menu of navMenus) {
  const trigger = menu.querySelector(".nav-menu-trigger");
  trigger?.addEventListener("click", () => {
    const next = !menu.classList.contains("open");
    closeAllMenus(menu);
    setMenuOpen(menu, next);
  });
}

document.addEventListener("click", event => {
  if (!navMenus.some(menu => menu.contains(event.target))) closeAllMenus();
  if (mainNav.classList.contains("open") && !mainNav.contains(event.target) && !navToggle.contains(event.target)) {
    setMobileNavOpen(false);
  }
});

const copyContextBtn = document.getElementById("copy-context-btn");
const copyContextIcon = copyContextBtn?.querySelector(".context-copy-icon");
const copyContextLabel = copyContextBtn?.querySelector(".context-copy-label");

async function fetchDecisionContextText() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 60000);
  try {
    const response = await fetch("/api/context?mode=decision&view=copy&length=short", { signal: controller.signal });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const context = await response.json();
    let preferences = {};
    try {
      preferences = JSON.parse(localStorage.getItem(`adineu:trade-preferences:2026:${SLEEPER_LEAGUE_ID}:${context.myTeam.rosterId}`) || "{}");
    } catch {}
    return appendManagerPreferences(context.message, context, preferences);
  } finally {
    clearTimeout(timer);
  }
}

// Phone: after the copy, a second tap shares the same text as a .txt file (an attachment, never cut in the
// chat's input box). The share needs its own tap: the first one's permission is gone after the slow fetch.
let shareFile = null;
let resetTimer = null;
copyContextBtn?.addEventListener("click", async () => {
  if (copyContextBtn.dataset.state === "loading") return;
  if (copyContextBtn.dataset.state === "share" && shareFile) {
    const file = shareFile;
    shareFile = null;
    navigator.share({ files: [file], title: "Contexte Adineu" }).catch(error => console.warn("Partage annulé", error));
    resetCopyButton(0);
    return;
  }
  try {
    const pageText = getPageAiContext();
    copyContextBtn.dataset.state = "loading";
    copyContextIcon.textContent = "⏳";
    copyContextLabel.textContent = "Préparation…";
    const textPromise = Promise.resolve(pageText !== null ? pageText : fetchDecisionContextText());
    await copyTextFrom(textPromise);
    shareFile = shareableContextFile(await textPromise);
    copyContextBtn.dataset.state = shareFile ? "share" : "done";
    copyContextIcon.textContent = shareFile ? "📎" : "✅";
    copyContextLabel.textContent = shareFile ? "Copié · Partager en fichier" : "Copié !";
    resetCopyButton(shareFile ? 15000 : 2200);
    return;
  } catch (error) {
    console.warn("Impossible de copier le contexte IA", error);
    copyContextBtn.dataset.state = "error";
    copyContextIcon.textContent = "⚠️";
    copyContextLabel.textContent = error?.name === "AbortError" ? "Délai dépassé" : String(error?.message).startsWith("HTTP") ? `Erreur serveur (${error.message})` : "Copie refusée";
  }
  resetCopyButton(2200);
});

function resetCopyButton(delay) {
  clearTimeout(resetTimer);
  resetTimer = setTimeout(() => {
    shareFile = null;
    copyContextBtn.removeAttribute("data-state");
    copyContextIcon.textContent = "📋";
    copyContextLabel.textContent = "Copier contexte IA";
  }, delay);
}

document.addEventListener("keydown", event => {
  if (event.key !== "Escape") return;
  const openMenu = navMenus.find(menu => menu.classList.contains("open"));
  if (openMenu) {
    setMenuOpen(openMenu, false);
    openMenu.querySelector(".nav-menu-trigger")?.focus();
  } else if (mainNav.classList.contains("open")) {
    setMobileNavOpen(false);
    navToggle.focus();
  }
});

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);
}

function formatPoints(value, digits = 2) {
  return Number(value).toLocaleString("fr-FR", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits
  });
}

function shortManagerName(name) {
  const parts = String(name).split(" ");
  return parts.length > 1 ? `${parts[0]} ${parts.at(-1)[0]}.` : name;
}

function yahooUrl(season) {
  return `https://football.fantasysports.yahoo.com/${season.year}/f1/${season.leagueId}`;
}

async function loadHistory() {
  const response = await fetch("/data/yahoo-history.json?v=4", { cache: "no-store" });
  if (!response.ok) throw new Error(`Archive indisponible (${response.status})`);
  const data = await response.json();
  const normalizeTeam = value => String(value).replace(/\s+/g, " ").trim().toLocaleLowerCase("fr");

  for (const profile of data.managerHistory || []) {
    for (const [year, teamName] of Object.entries(profile.seasons)) {
      const season = data.seasons.find(item => item.year === Number(year));
      const team = season?.teams.find(item => normalizeTeam(item.team) === normalizeTeam(teamName));
      if (team) team.manager = profile.manager;
    }
  }

  return data;
}

async function loadYahooMatchups() {
  const response = await fetch("/data/yahoo-matchups.json?v=2", { cache: "no-store" });
  if (!response.ok) throw new Error(`Matchups Yahoo indisponibles (${response.status})`);
  return response.json();
}

async function loadYahooPlayoffs() {
  const response = await fetch("/data/yahoo-playoffs.json?v=2", { cache: "no-store" });
  if (!response.ok) throw new Error(`Playoffs Yahoo indisponibles (${response.status})`);
  return response.json();
}

function normalizeTeamName(value) {
  return String(value).replace(/\s+/g, " ").trim().toLocaleLowerCase("fr");
}

function managerForHistoryTeam(data, year, team) {
  return data.managerHistory.find(profile =>
    normalizeTeamName(profile.seasons[String(year)] || "") === normalizeTeamName(team))?.manager || "À confirmer";
}

function allYahooPlayoffSeasons(data, playoffArchive) {
  const season2025 = data.seasons.find(season => season.year === 2025);
  return [...playoffArchive.seasons, {
    year: 2025,
    leagueId: season2025.leagueId,
    sourceUrl: `${yahooUrl(season2025)}?module=standings&lhst=playoff#lhstplayoff`,
    games: data.playoffs2025.map(match => ({
      week: match.week,
      round: ({ Quarterfinal: "quarterfinal", Semifinal: "semifinal", Final: "final", "Third place": "third_place" })[match.round],
      winner: { team: match.winner, manager: managerForHistoryTeam(data, 2025, match.winner), points: match.winnerPoints },
      loser: { team: match.loser, manager: managerForHistoryTeam(data, 2025, match.loser), points: match.loserPoints }
    }))
  }].sort((a, b) => b.year - a.year);
}

async function loadLiveStandings() {
  const response = await fetch(
    `${SUPABASE_URL}/rest/v1/v_standings?year=eq.${CURRENT_SEASON}&order=live_rank.asc`,
    {
      headers: {
        apikey: SUPABASE_PUBLISHABLE_KEY,
        Authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}`
      }
    }
  );
  if (!response.ok) throw new Error(`Supabase HTTP ${response.status}`);
  return response.json();
}

// Last Sleeper → Supabase sync of the current season (seasons.updated_at, written by every sync run).
async function loadSeasonSyncedAt() {
  try {
    const response = await fetch(`${SUPABASE_URL}/rest/v1/seasons?year=eq.${CURRENT_SEASON}&platform=eq.sleeper&select=updated_at`,
      { headers: { apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}` } });
    if (!response.ok) return null;
    return (await response.json())[0]?.updated_at ?? null;
  } catch { return null; }
}
// Weekly sync (Tuesday): more than 8 days old means a missed run.
const syncFreshness = syncedAt => renderFreshness(syncedAt, { source: "Résultats Sleeper (synchro hebdomadaire)", verb: "mis à jour", staleAfterSeconds: 8 * 86400 });

// Shared Sleeper client: one request per path per page load (league, rosters, users, state…).
function loadSleeperResource(path) {
  return sleeperGet(path);
}

async function loadSleeperMatchups() {
  const select = "week,points,opponent_points,is_playoff,team:teams!matchups_team_id_fkey(team_name,season:seasons!inner(year,platform),owner:owners(display_name))";
  const query = new URLSearchParams({
    select,
    "team.season.year": `eq.${CURRENT_SEASON}`,
    "team.season.platform": "eq.sleeper"
  });
  const response = await fetch(`${SUPABASE_URL}/rest/v1/matchups?${query}`, {
    cache: "no-store",
    headers: {
      apikey: SUPABASE_PUBLISHABLE_KEY,
      Authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}`
    }
  });
  if (!response.ok) throw new Error(`Supabase HTTP ${response.status}`);
  const rows = await response.json();
  return rows.map(row => ({
    week: row.week,
    manager: row.team?.owner?.display_name,
    team: row.team?.team_name,
    points: row.points,
    opponentPoints: row.opponent_points,
    isPlayoff: row.is_playoff
  }));
}

/** Stored 2026 identity → canonical manager (+ recorded account) and public team name, display only. */
function storedManagerCell(account, team) {
  const identity = describeIdentity({ account, teamName: team });
  const note = accountNote(identity);
  return `${escapeHtml(managerLabel(identity))}${note ? `<small class="identity-account">${escapeHtml(note)}</small>` : ""}`;
}

function storedTeamCell(account, team) {
  return escapeHtml(teamLabel(describeIdentity({ account, teamName: team })));
}

const MOBILE_TABLE_VIEW_KEY = "adineu:mobile-table-view";

function getMobileTableView() {
  try {
    const saved = localStorage.getItem(MOBILE_TABLE_VIEW_KEY);
    return saved === "table" ? "table" : "cards";
  } catch {
    return "cards";
  }
}

function setMobileTableView(mode) {
  try { localStorage.setItem(MOBILE_TABLE_VIEW_KEY, mode); } catch {}
}

/** Populates td[data-label] from thead and adds an idempotent Cartes / Tableau mobile toggle. */
function enhanceResponsiveTables(root = document) {
  const mode = getMobileTableView();
  const wraps = [...root.querySelectorAll(".table-wrap[data-card-table]")];
  for (const wrap of wraps) {
    const table = wrap.querySelector("table");
    if (!table) continue;
    const headers = [...table.querySelectorAll("thead th")].map(th => th.textContent.trim());
    for (const row of table.querySelectorAll("tbody tr")) {
      [...row.children].forEach((cell, idx) => {
        if (headers[idx]) cell.dataset.label = headers[idx];
      });
    }
    wrap.dataset.mobileView = mode;
    let toggle = wrap.previousElementSibling;
    if (!toggle?.classList.contains("mobile-table-toggle")) {
      toggle = document.createElement("div");
      toggle.className = "mobile-table-toggle";
      toggle.setAttribute("role", "group");
      toggle.setAttribute("aria-label", "Affichage mobile du tableau");
      toggle.innerHTML = `<span>Vue mobile</span><div class="dash-seg"><button type="button" data-table-mode="cards">Cartes</button><button type="button" data-table-mode="table">Tableau</button></div>`;
      wrap.before(toggle);
    }
    const syncButtons = currentMode => {
      toggle.querySelectorAll("[data-table-mode]").forEach(btn => {
        btn.setAttribute("aria-pressed", String(btn.dataset.tableMode === currentMode));
      });
    };
    syncButtons(mode);
    if (!toggle.dataset.bound) {
      toggle.dataset.bound = "1";
      toggle.addEventListener("click", event => {
        const btn = event.target.closest("[data-table-mode]");
        if (!btn) return;
        const nextMode = btn.dataset.tableMode;
        setMobileTableView(nextMode);
        document.querySelectorAll(".table-wrap[data-card-table]").forEach(el => {
          el.dataset.mobileView = nextMode;
        });
        document.querySelectorAll(".mobile-table-toggle [data-table-mode]").forEach(button => {
          button.setAttribute("aria-pressed", String(button.dataset.tableMode === nextMode));
        });
      });
    }
  }
}

function tableSkeleton(rows = 6) {
  return `<div class="sk-table" aria-busy="true" aria-label="Chargement du tableau">
    ${Array.from({ length: rows }, () => `<div class="sk-table-row"><span class="sk sk-rank"></span><span class="sk sk-team"></span><span class="sk sk-num"></span><span class="sk sk-num"></span></div>`).join("")}
  </div>`;
}

function standingsTable(rows, isLive = false, extras = null) {
  if (!rows.length) {
    return `<div class="state"><strong>Pas encore de classement</strong>Les données apparaîtront dès le début de la saison.</div>`;
  }

  const showManagers = isLive || rows.some(row => row.manager);

  return `<div class="table-wrap" data-card-table>
    <table class="standings-table">
      <thead><tr>
        <th>Rang</th><th>Équipe</th>${showManagers ? "<th>Manager</th>" : ""}
        <th class="num">V</th><th class="num">D</th><th class="num">N</th>
        <th class="num">PF</th><th class="num">PA</th>${extras ? `<th class="num" title="Victoires réelles − victoires attendues (all-play)">Luck</th><th class="num" title="Estimation Adineu (simulation)">Playoffs</th><th class="num" title="Moyenne des bilans finaux simulés jusqu’à S14, bilan actuel inclus">Bilan projeté</th>` : ""}
      </tr></thead>
      <tbody>${rows.map((row, index) => {
        const isMine = isLive && matchesSavedTeam({ teamName: row.team_name, account: row.owner_name });
        const rowClass = [index === 0 && !isLive ? "champion-row" : "", isMine ? "is-mine" : ""].filter(Boolean).join(" ");
        return `
        <tr class="${rowClass}">
          <td class="rank">${escapeHtml(row.live_rank ?? row.rank)}</td>
          <td class="team-name">${isLive ? storedTeamCell(row.owner_name, row.team_name) : escapeHtml(row.team_name ?? row.team)}</td>
          ${showManagers ? `<td>${isLive ? (row.owner_name ? storedManagerCell(row.owner_name, row.team_name) : "—") : escapeHtml(row.manager || "À confirmer")}</td>` : ""}
          <td class="num">${escapeHtml(row.wins)}</td>
          <td class="num">${escapeHtml(row.losses)}</td>
          <td class="num">${escapeHtml(row.ties)}</td>
          <td class="num">${formatPoints(row.points_for ?? row.pf)}</td>
          <td class="num">${formatPoints(row.points_against ?? row.pa)}</td>
          ${extras ? standingsExtraCells(extras, row.owner_name) : ""}
        </tr>`;
      }).join("")}</tbody>
    </table>
  </div>`;
}

function standingsExtraCells(extras, manager) {
  const luck = extras.luck?.get(manager);
  const odds = extras.odds?.get(manager);
  const luckCell = Number.isFinite(luck) ? `<td class="num ${luck >= 0 ? "positive" : "negative"}">${luck > 0 ? "+" : ""}${luck.toLocaleString("fr-FR", { maximumFractionDigits: 1 })}</td>` : `<td class="num">—</td>`;
  const oddsCell = Number.isFinite(odds) ? `<td class="num">${Math.round(odds * 100)}%</td>` : `<td class="num">—</td>`;
  const projectedCell = `<td class="num">${formatProjectedRecord(extras.projectedRecords?.get(manager))}</td>`;
  return luckCell + oddsCell + projectedCell;
}

function svgRankMarker(marker, cx, cy, color, selected) {
  const r = selected ? 5 : 3.6;
  if (marker === "square") {
    return `<rect x="${(cx - r).toFixed(1)}" y="${(cy - r).toFixed(1)}" width="${(r * 2).toFixed(1)}" height="${(r * 2).toFixed(1)}" fill="${color}" />`;
  }
  if (marker === "diamond") {
    const pts = `${cx.toFixed(1)},${(cy - r * 1.25).toFixed(1)} ${(cx + r * 1.25).toFixed(1)},${cy.toFixed(1)} ${cx.toFixed(1)},${(cy + r * 1.25).toFixed(1)} ${(cx - r * 1.25).toFixed(1)},${cy.toFixed(1)}`;
    return `<polygon points="${pts}" fill="${color}" />`;
  }
  if (marker === "triangle") {
    const pts = `${cx.toFixed(1)},${(cy - r * 1.25).toFixed(1)} ${(cx + r * 1.2).toFixed(1)},${(cy + r).toFixed(1)} ${(cx - r * 1.2).toFixed(1)},${(cy + r).toFixed(1)}`;
    return `<polygon points="${pts}" fill="${color}" />`;
  }
  return `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r.toFixed(1)}" fill="${color}" />`;
}

/** Inline SVG "rank over time": rank 1 on top, multi-channel encoding (dash + marker + color) + series picker. */
function rankHistoryChart(history, selectedManager = null) {
  const model = buildRankChartModel(history, selectedManager);
  if (!model.ready) return `<p class="note">Courbe du classement disponible après deux semaines complètes.</p>`;
  const managers = model.series.length;
  const width = Math.max(520, 76 * model.weeks.length);
  const height = 46 + managers * 26;
  const x = index => 54 + index * ((width - 140) / (model.weeks.length - 1));
  const y = rank => 22 + (rank - 1) * ((height - 46) / Math.max(1, managers - 1));
  const grid = Array.from({ length: managers }, (_, i) => {
    const yy = y(i + 1).toFixed(1);
    const isCutoff = i + 1 === GENERAL_SETTINGS_2026.playoffTeams;
    return `<line x1="48" y1="${yy}" x2="${(x(model.weeks.length - 1) + 6).toFixed(1)}" y2="${yy}" stroke="${isCutoff ? "rgba(255,180,67,0.45)" : "rgba(53,80,68,0.35)"}" stroke-dasharray="${isCutoff ? "5 4" : ""}" />`;
  }).join("");
  const lines = model.series.map(entry => {
    const points = entry.ranks.map((rank, i) => `${x(i).toFixed(1)},${y(rank).toFixed(1)}`).join(" ");
    const last = entry.lastRank;
    const cls = ["rank-line", entry.selected ? "is-selected" : "", entry.dimmed ? "dimmed" : ""].filter(Boolean).join(" ");
    return `<g class="${cls}" data-manager="${escapeHtml(entry.manager)}" role="button" tabindex="0" aria-pressed="${entry.selected}" aria-label="${escapeHtml(entry.textSummary)}">
      <polyline points="${points}" fill="none" stroke="${entry.color}" stroke-width="${entry.selected ? 3.8 : 2.2}"${entry.dash ? ` stroke-dasharray="${entry.dash}"` : ""} stroke-linejoin="round" />
      ${entry.ranks.map((rank, i) => `<g>${svgRankMarker(entry.marker, x(i), y(rank), entry.color, entry.selected)}<title>${escapeHtml(entry.label)} · S${model.weeks[i]} : ${rank}e</title></g>`).join("")}
      <text x="${(x(model.weeks.length - 1) + 10).toFixed(1)}" y="${(y(last) + 4).toFixed(1)}" fill="${entry.color}" font-size="${entry.selected ? 12 : 11}" font-weight="${entry.selected ? 800 : 600}">${escapeHtml(entry.label)} (#${last})</text>
    </g>`;
  }).join("");
  const axis = model.weeks.map((week, i) => `<text x="${x(i).toFixed(1)}" y="${height - 4}" text-anchor="middle" fill="var(--muted)" font-size="11">S${week}</text>`).join("")
    + Array.from({ length: managers }, (_, i) => `<text x="38" y="${(y(i + 1) + 4).toFixed(1)}" text-anchor="end" fill="var(--muted)" font-size="11">${i + 1}</text>`).join("");
  const firstWeek = model.weeks[0];
  const lastWeek = model.weeks.at(-1);
  const selectOptions = model.series
    .map(entry => `<option value="${escapeHtml(entry.manager)}"${entry.manager === model.selectedManager ? " selected" : ""}>${escapeHtml(entry.label)} (#${entry.lastRank})</option>`)
    .join("");
  const altRows = model.series.map(entry => `<tr><th scope="row">${escapeHtml(entry.label)}</th>${entry.ranks.map(rank => `<td class="num">${rank}</td>`).join("")}</tr>`).join("");
  return `<div class="e1-chart-block">
    <div class="e1-chart-head">
      <div>
        <h3 class="e1-chart-title">Évolution du classement · S${firstWeek} à S${lastWeek}</h3>
        <p class="e1-chart-meta">Saison ${CURRENT_SEASON} · unité : rang (1er en haut, ligne pointillée = seuil Top 8) · source : Sleeper</p>
      </div>
      <label class="e1-chart-picker" for="standings-chart-select">
        <span>Série mise en avant</span>
        <select id="standings-chart-select">
          <option value="">Toutes les équipes (${managers})</option>
          ${selectOptions}
        </select>
      </label>
    </div>
    <div class="rank-chart-wrap" tabindex="0" role="region" aria-label="Graphique d'évolution du classement S${firstWeek} à S${lastWeek}">
      <svg class="rank-chart" viewBox="0 0 ${width + 78} ${height + 10}" width="${width + 78}" height="${height + 10}" role="img" aria-label="Évolution du classement semaine par semaine de S${firstWeek} à S${lastWeek}">
        <desc>Rang de chaque équipe par semaine complète (1er en haut). Chaque série associe couleur, style de trait et forme de marqueur.</desc>
        ${grid}${axis}${lines}
      </svg>
    </div>
    <details class="method-note e1-chart-alt">
      <summary>Lire tous les rangs semaine par semaine (tableau accessible)</summary>
      <div class="table-wrap"><table><thead><tr><th>Manager</th>${model.weeks.map(w => `<th class="num">S${w}</th>`).join("")}</tr></thead><tbody>${altRows}</tbody></table></div>
    </details>
  </div>`;
}

function pageHero(eyebrow, title, lede, stamp) {
  return `<section class="page-hero"><div class="shell page-hero-grid">
    <div>
      <p class="eyebrow">${eyebrow}</p>
      <h1>${title}</h1>
      <p class="lede">${lede}</p>
    </div>
    <aside class="page-stamp" aria-label="Repère de page">
      <span>${stamp.label}</span>
      <strong>${stamp.value}</strong>
      <small>${stamp.note}</small>
    </aside>
  </div></section>`;
}

async function renderHome(data) {
  const seasons = data.seasons;
  const latest = seasons[0];
  const teamSeasons = seasons.reduce((total, season) => total + season.teamCount, 0);
  const high = data.weeklyHighs2025.reduce((best, item) => item.points > best.points ? item : best);
  const pointsRecord = seasons.flatMap(season => season.teams.map(team => ({ ...team, year: season.year })))
    .reduce((best, item) => item.pf > best.pf ? item : best);

  document.getElementById("app").innerHTML = `
    <section class="dash-section" aria-label="Tableau de bord Adineu">
      <div class="shell" id="dashboard-root" aria-live="polite">
        <div class="dash-shell dash-skeleton">
          <header class="dash-header">
            <div class="dash-title-block">
              <div class="dash-meta-row">
                <span class="eyebrow">Adineu NFL · Saison 2026</span>
                <span class="dash-live-pill">Synchronisation Sleeper…</span>
              </div>
              <h1>Tableau de <em>bord.</em></h1>
              <p class="dash-subtitle">12 équipes · PPR · 8 places en playoffs · Champion en titre : ${escapeHtml(latest.champion.team)} (${escapeHtml(latest.champion.manager)})</p>
            </div>
          </header>
          <div class="dash-kpi-grid" aria-busy="true" aria-label="Chargement du tableau de bord">
            <div class="sk-card"><span class="sk sk-kicker"></span><span class="sk sk-title"></span><span class="sk sk-line short"></span></div>
            <div class="sk-card"><span class="sk sk-kicker"></span><span class="sk sk-title"></span><span class="sk sk-line short"></span></div>
            <div class="sk-card"><span class="sk sk-kicker"></span><span class="sk sk-title"></span><span class="sk sk-line short"></span></div>
            <div class="sk-card"><span class="sk sk-kicker"></span><span class="sk sk-title"></span><span class="sk sk-line short"></span></div>
          </div>
          <div class="dash-workspace" aria-hidden="true">
            <div class="sk-card"><span class="sk sk-kicker"></span><span class="sk sk-title"></span><span class="sk sk-line"></span><span class="sk sk-line"></span><span class="sk sk-line short"></span></div>
            <div class="sk-card"><span class="sk sk-kicker"></span><span class="sk sk-title"></span><span class="sk sk-line"></span><span class="sk sk-line"></span><span class="sk sk-line short"></span></div>
          </div>
        </div>
      </div>
    </section>

    <section class="section dash-hub-section"><div class="shell">
      <div class="section-head"><div><p class="eyebrow">Le clubhouse</p><h2>Tout le terrain.</h2></div><p>Outils d'analyse 2026, rivalités et archives vérifiées depuis 2019.</p></div>
      <div class="dash-hub-grid">
        <a class="dash-hub-card dash-hub-rivalry" href="/rivalry-week/"><span class="feature-kicker">Semaine 8 · 2026</span><h3>Rivalry Week</h3><p>Six rivalités historiques, bilans Yahoo et suivi officiel Sleeper.</p></a>
        <a class="dash-hub-card" href="/power-rankings/"><span class="feature-kicker">Saison 2026</span><h3>Power Rankings</h3><p>Indice de force, course arithmétique aux playoffs et probabilités.</p></a>
        <a class="dash-hub-card" href="/trades/"><span class="feature-kicker">Marché & Lineup</span><h3>Trade Hub & Waivers</h3><p>Trade Finder, calculateur, Start/Sit Advisor et Waiver Wire.</p></a>
        <a class="dash-hub-card" href="/sos/"><span class="feature-kicker">Calendriers NFL</span><h3>Fantasy SOS Explorer</h3><p>Force de calendrier WR / RB sur le passé, le ROS et les playoffs.</p></a>
        <a class="dash-hub-card" href="/hall-of-fame/"><span class="feature-kicker">Palmarès officiel</span><h3>Hall of Fame</h3><p>Sept champions, règnes multiples et livre des records all-time.</p></a>
        <a class="dash-hub-card" href="/franchises/"><span class="feature-kicker">15 managers</span><h3>Franchises & Archives</h3><p>Dossiers complets 2019–2025, confrontations H2H et saison par saison.</p></a>
      </div>
    </div></section>

    <section class="section dash-memory-section"><div class="shell">
      <div class="section-head"><div><p class="eyebrow">La mémoire · 2019–2025</p><h2>Sept saisons archivées.</h2></div><a class="source-link" href="/history/">Explorer l'historique complet →</a></div>
      <div class="stat-grid">
        <div class="stat"><strong>${seasons.length}</strong><span>Saisons archivées</span></div>
        <div class="stat"><strong>${teamSeasons}</strong><span>Participations d'équipe</span></div>
        <div class="stat"><strong>${formatPoints(pointsRecord.pf, 0)}</strong><span>Record PF · ${escapeHtml(pointsRecord.team)}</span></div>
        <div class="stat"><strong>${formatPoints(high.points)}</strong><span>Top score hebdo 2025</span></div>
      </div>
    </div></section>`;
  void renderDashboard(document.getElementById("dashboard-root"), data);
}

function renderStandingsFocusCard(vm, selectedKey) {
  const item = vm.items.find(entry => entry.key === selectedKey) || vm.items[0];
  if (!item) return "";
  const formatSigned = (value, digits = 1) => {
    if (value === null || value === undefined) return "—";
    const sign = value > 0 ? "+" : value < 0 ? "−" : "";
    return `${sign}${Math.abs(value).toLocaleString("fr-FR", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
  };
  const teamLink = vm.isLive && item.account
    ? `<a class="dash-pill dash-pill-primary" href="/teams/?team=${encodeURIComponent(item.account)}">Dossier & calendrier →</a>`
    : `<a class="dash-pill" href="/franchises/?manager=${encodeURIComponent(item.manager)}">Dossier franchise →</a>`;
  const zoneBadge = vm.isLive
    ? `<span class="dash-badge ${item.inTopEight ? "dash-badge-grass" : "dash-badge-gold"}">${item.inTopEight ? "Dans les huit aujourd’hui" : "Hors des huit aujourd’hui"}</span>`
    : item.isChampion
      ? `<span class="dash-badge dash-badge-gold">Champion ${vm.seasonYear}</span>`
      : `<span class="dash-badge">Archive ${vm.seasonYear}</span>`;
  const weeklyHtml = item.weeklyRanks.length
    ? `<div class="e1-weekly-strip" aria-label="Rangs semaine par semaine de ${escapeHtml(item.team)}">
        <span>Rangs par semaine</span>
        <ol>${item.weeklyRanks.map(step => `<li><small>S${step.week}</small><strong>#${step.rank}</strong></li>`).join("")}</ol>
      </div>`
    : "";
  const extraMetrics = vm.isLive
    ? `<div><span>Luck (all-play)</span><strong class="${item.luck > 0 ? "positive" : item.luck < 0 ? "negative" : ""}">${item.luck !== null ? formatSigned(item.luck, 1) : "—"}</strong><small>Victoires réelles − attendues</small></div>
       <div><span>Playoffs · Adineu</span><strong>${item.odds !== null ? `${Math.round(item.odds * 100)} %` : vm.oddsStatus === "loading" ? "Calcul…" : "—"}</strong><small>Estimation simulée (pas Sleeper)</small></div>
       <div><span>Bilan projeté · S14</span><strong>${escapeHtml(item.projectedLabel)}</strong><small>Moyenne simulée Adineu</small></div>`
    : "";
  return `<section class="e1-focus-card" aria-label="Détail de l'équipe sélectionnée">
    <div class="e1-focus-top">
      <div>
        <div class="dash-spotlight-badges">${zoneBadge}<span class="e1-focus-source">Source : ${vm.isLive ? "Sleeper (résultats) + Adineu (estimations)" : "Archive Yahoo"}</span></div>
        <h3 class="e1-focus-title">#${item.rank} · ${escapeHtml(item.team)}</h3>
        <p class="e1-focus-summary">${escapeHtml(item.summary)}</p>
      </div>
      <label class="e1-focus-picker" for="standings-focus-team">
        <span>Équipe inspectée</span>
        <select id="standings-focus-team">${vm.items.map(entry => `<option value="${escapeHtml(entry.key)}"${entry.key === item.key ? " selected" : ""}>#${entry.rank} · ${escapeHtml(entry.team)} (${escapeHtml(entry.record)})</option>`).join("")}</select>
      </label>
    </div>
    <div class="e1-focus-metrics">
      <div><span>Bilan · ${vm.isLive ? "Sleeper" : "Yahoo"}</span><strong>${escapeHtml(item.record)}</strong><small>${escapeHtml(item.manager)}</small></div>
      <div><span>Points marqués (PF)</span><strong>${item.pf !== null ? formatPoints(item.pf, 2) : "—"}</strong><small>PA : ${item.pa !== null ? formatPoints(item.pa, 2) : "—"}</small></div>
      <div><span>Différentiel PF−PA</span><strong class="${item.diff > 0 ? "positive" : item.diff < 0 ? "negative" : ""}">${item.diff !== null ? formatSigned(item.diff, 2) : "—"}</strong><small>Écart cumulé en points</small></div>
      ${extraMetrics}
    </div>
    ${weeklyHtml}
    <div class="e1-focus-actions">
      ${teamLink}
      ${vm.isLive ? `<a class="dash-pill" href="/power-rankings/">Power & Course aux playoffs →</a>` : `<a class="dash-pill" href="/history/">Chronologie des saisons →</a>`}
    </div>
  </section>`;
}

function renderStandingsPrimaryTable(vm, selectedKey) {
  if (!vm.items.length) {
    return `<div class="state"><strong>Pas encore de classement</strong>Les données apparaîtront dès le début de la saison.</div>`;
  }
  return `<div class="table-wrap e1-primary-wrap">
    <table class="e1-primary-table">
      <thead><tr><th>Rang</th><th>Équipe</th><th class="num">Bilan</th><th class="num">PF</th></tr></thead>
      <tbody>${vm.items.map((item, index) => {
        const cutRow = vm.isLive && index === vm.playoffSpots
          ? `<tr class="dash-cutline-row"><td colspan="4"><span>Seuil Top ${vm.playoffSpots} · dans les huit aujourd’hui</span></td></tr>`
          : "";
        const selected = item.key === selectedKey;
        const rowClass = [item.isChampion ? "champion-row" : "", selected ? "is-selected is-mine" : ""].filter(Boolean).join(" ");
        return `${cutRow}<tr class="${rowClass}" data-standings-key="${escapeHtml(item.key)}">
          <td class="rank">#${item.rank}</td>
          <td class="e1-team-cell">
            <button type="button" class="e1-row-btn" data-select-team="${escapeHtml(item.key)}" aria-pressed="${selected}">
              <strong>${escapeHtml(item.team)}</strong>
              <small>${escapeHtml(item.manager)}</small>
            </button>
          </td>
          <td class="num">${escapeHtml(item.record)}</td>
          <td class="num">${item.pf !== null ? formatPoints(item.pf, 2) : "—"}</td>
        </tr>`;
      }).join("")}</tbody>
    </table>
  </div>`;
}

async function renderStandings(data) {
  const options = [CURRENT_SEASON, ...data.seasons.map(season => season.year)];
  document.getElementById("app").innerHTML = `${pageHero("Classements", "La table ne <em>ment pas.</em>", "Résultats officiels au premier niveau ; sélectionnez une équipe pour ouvrir ses compléments (PA, Luck, estimations) et sa trajectoire.", { label: "Saison active", value: "2026", note: "Source · Sleeper" })}
    <section class="section"><div class="shell">
      <div class="toolbar">
        <label for="season-select">Saison <select id="season-select">${options.map(year => `<option value="${year}">${year}</option>`).join("")}</select></label>
        <a class="source-link" id="source-link" href="https://sleeper.com/" target="_blank" rel="noreferrer">Source : Sleeper ↗</a>
      </div>
      <div id="standings-content">${tableSkeleton(8)}</div>
    </div></section>`;

  const select = document.getElementById("season-select");
  const content = document.getElementById("standings-content");
  const source = document.getElementById("source-link");
  let seasonRequestId = 0;

  async function showSeason(year) {
    const requestId = ++seasonRequestId;
    content.innerHTML = tableSkeleton(8);
    if (year === CURRENT_SEASON) {
      source.href = "https://sleeper.com/";
      source.textContent = "Source : Sleeper ↗";
      try {
        const [rows, league, nflState, matchupRows, syncedAt] = await Promise.all([
          loadLiveStandings(),
          loadSleeperResource(`/league/${SLEEPER_LEAGUE_ID}`),
          loadSleeperResource("/state/nfl"),
          loadSleeperMatchups(),
          loadSeasonSyncedAt()
        ]);
        if (requestId !== seasonRequestId) return;
        const expectedManagers = [...new Set(rows.map(row => row.owner_name).filter(Boolean))];
        const currentWeek = league.status === "in_season" && nflState.season_type === "regular" ? Number(nflState.week) : null;
        const luck = calculateLuck(matchupRows, { currentWeek, expectedManagers });
        const history = calculateRankHistory(matchupRows, { currentWeek, expectedManagers });
        const power = calculatePowerRankings(matchupRows, { currentWeek, expectedManagers });
        const extras = { luck: new Map(luck.records.map(record => [record.manager, record.luck])), odds: new Map(), projectedRecords: new Map() };
        const savedTeam = loadSavedTeam();
        const savedMatch = rows.find(row => matchesSavedTeam({ teamName: row.team_name, account: row.owner_name }, savedTeam));
        let selectedKey = savedMatch?.owner_name || rows[0]?.owner_name || "";
        let chartSelectedManager = savedMatch?.owner_name || null;
        let oddsStatus = power.ready ? "loading" : "unavailable";

        const captureStandingsFocus = () => {
          const active = document.activeElement;
          if (!active || !content.contains(active)) return null;
          if (active.id === "standings-focus-team" || active.id === "standings-chart-select") return { kind: "select", id: active.id };
          if (active.dataset?.selectTeam) return { kind: "row", key: active.dataset.selectTeam };
          if (active.classList?.contains("rank-line") && active.dataset?.manager) return { kind: "line", manager: active.dataset.manager };
          if (active.matches(".e1-full-details > summary")) return { kind: "selector", selector: ".e1-full-details > summary" };
          if (active.matches(".e1-chart-alt > summary")) return { kind: "selector", selector: ".e1-chart-alt > summary" };
          return null;
        };

        const restoreStandingsFocus = target => {
          if (!target) return;
          let node = null;
          if (target.kind === "select") node = content.querySelector(`#${CSS.escape(target.id)}`);
          else if (target.kind === "row") node = content.querySelector(`[data-select-team="${CSS.escape(target.key)}"]`);
          else if (target.kind === "line") node = content.querySelector(`.rank-line[data-manager="${CSS.escape(target.manager)}"]`);
          else if (target.kind === "selector") node = content.querySelector(target.selector);
          node?.focus({ preventScroll: true });
        };

        const paintLive = (focusTarget = null) => {
          if (requestId !== seasonRequestId) return;
          const nextFocus = focusTarget ?? captureStandingsFocus();
          const fullOpen = content.querySelector(".e1-full-details")?.open ?? false;
          const altOpen = content.querySelector(".e1-chart-alt")?.open ?? false;
          const vm = buildStandingsViewModel(rows, { isLive: true, seasonYear: CURRENT_SEASON, extras, history, oddsStatus });
          content.innerHTML = `${syncFreshness(syncedAt)}
            <div class="e1-layout">
              <div class="e1-primary-col">
                ${renderStandingsPrimaryTable(vm, selectedKey)}
              </div>
              <div class="e1-detail-col">
                ${renderStandingsFocusCard(vm, selectedKey)}
              </div>
            </div>
            <details class="method-note e1-full-details"${fullOpen ? " open" : ""}>
              <summary>Voir le tableau complet (PA, Luck, Playoffs estimés, Bilan projeté)</summary>
              <div class="e1-full-inner">
                ${standingsTable(rows, true, extras)}
                <p class="note"><strong>Luck</strong> = victoires réelles − victoires attendues (all-play). ${luck.ready ? "" : "Disponible après deux semaines complètes pour les 12 équipes."} <strong>Playoffs</strong> et <strong>Bilan projeté</strong> = estimations simulées Adineu (S14), distinctes des données officielles Sleeper.</p>
              </div>
            </details>
            ${rankHistoryChart(history, chartSelectedManager)}`;
          if (altOpen) content.querySelector(".e1-chart-alt")?.setAttribute("open", "");
          enhanceResponsiveTables(content);

          const syncSelection = (nextKey, { updateChart = true, targetFocus = null } = {}) => {
            selectedKey = nextKey;
            if (updateChart) chartSelectedManager = nextKey || null;
            paintLive(targetFocus);
          };
          content.querySelectorAll("[data-select-team]").forEach(btn => {
            btn.addEventListener("click", () => syncSelection(btn.dataset.selectTeam, {
              targetFocus: { kind: "row", key: btn.dataset.selectTeam }
            }));
          });
          content.querySelector("#standings-focus-team")?.addEventListener("change", event => {
            syncSelection(event.target.value, {
              targetFocus: { kind: "select", id: "standings-focus-team" }
            });
          });
          content.querySelector("#standings-chart-select")?.addEventListener("change", event => {
            chartSelectedManager = event.target.value || null;
            if (chartSelectedManager) selectedKey = chartSelectedManager;
            paintLive({ kind: "select", id: "standings-chart-select" });
          });
          bindRankChart(content, {
            pinnedManager: chartSelectedManager,
            onSelect: manager => {
              chartSelectedManager = chartSelectedManager === manager ? null : manager;
              if (chartSelectedManager) selectedKey = chartSelectedManager;
              paintLive({ kind: "line", manager });
            }
          });
          restoreStandingsFocus(nextFocus);
        };

        paintLive();
        // Playoff odds are the slow part (future projections + simulations): filled in afterwards.
        const { playoffProbabilities } = await computeLivePlayoffOdds(matchupRows, { ready: power.ready, currentWeek, expectedManagers });
        if (requestId !== seasonRequestId) return;
        if (playoffProbabilities) {
          for (const row of playoffProbabilities.probabilities) {
            extras.odds.set(row.manager, row.probability);
            extras.projectedRecords.set(row.manager, row.projectedRecord);
          }
          oddsStatus = "ready";
        } else {
          oddsStatus = "unavailable";
        }
        paintLive();
      } catch (error) {
        if (requestId !== seasonRequestId) return;
        content.innerHTML = `<div class="state"><strong>Connexion live indisponible</strong>${escapeHtml(error.message)}</div>`;
      }
      return;
    }
    const season = data.seasons.find(item => item.year === year);
    source.href = yahooUrl(season);
    source.textContent = "Archive Yahoo ↗";
    let selectedKey = season.teams[0]?.team || "";
    const paintArchive = (focusTarget = null) => {
      if (requestId !== seasonRequestId) return;
      const fullOpen = content.querySelector(".e1-full-details")?.open ?? false;
      const vm = buildStandingsViewModel(season.teams, { isLive: false, seasonYear: year });
      content.innerHTML = `<div class="e1-layout">
          <div class="e1-primary-col">${renderStandingsPrimaryTable(vm, selectedKey)}</div>
          <div class="e1-detail-col">${renderStandingsFocusCard(vm, selectedKey)}</div>
        </div>
        <details class="method-note e1-full-details"${fullOpen ? " open" : ""}>
          <summary>Voir le tableau complet de la saison ${year} (V, D, N, PF, PA)</summary>
          <div class="e1-full-inner">${standingsTable(season.teams)}</div>
        </details>`;
      enhanceResponsiveTables(content);
      content.querySelectorAll("[data-select-team]").forEach(btn => {
        btn.addEventListener("click", () => {
          selectedKey = btn.dataset.selectTeam;
          paintArchive({ kind: "row", key: btn.dataset.selectTeam });
        });
      });
      content.querySelector("#standings-focus-team")?.addEventListener("change", event => {
        selectedKey = event.target.value;
        paintArchive({ kind: "select", id: "standings-focus-team" });
      });
      if (focusTarget?.kind === "select") {
        content.querySelector(`#${CSS.escape(focusTarget.id)}`)?.focus({ preventScroll: true });
      } else if (focusTarget?.kind === "row") {
        content.querySelector(`[data-select-team="${CSS.escape(focusTarget.key)}"]`)?.focus({ preventScroll: true });
      }
    };
    paintArchive();
  }

  select.addEventListener("change", () => showSeason(Number(select.value)));
  await showSeason(CURRENT_SEASON);
}

function bindRankChart(root, { pinnedManager = null, onSelect = null } = {}) {
  const chart = root.querySelector(".rank-chart");
  if (!chart) return;
  const lines = [...chart.querySelectorAll(".rank-line")];
  const applyHighlight = manager => {
    const active = manager ?? pinnedManager;
    lines.forEach(line => {
      const isMatch = Boolean(active) && line.dataset.manager === active;
      line.classList.toggle("dimmed", Boolean(active) && !isMatch);
      line.classList.toggle("is-selected", isMatch);
    });
  };
  for (const line of lines) {
    line.addEventListener("mouseenter", () => applyHighlight(line.dataset.manager));
    line.addEventListener("focus", () => applyHighlight(line.dataset.manager));
    line.addEventListener("mouseleave", () => applyHighlight(null));
    line.addEventListener("blur", () => applyHighlight(null));
    line.addEventListener("click", () => onSelect?.(line.dataset.manager));
    line.addEventListener("keydown", event => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        onSelect?.(line.dataset.manager);
      }
    });
  }
}

/** Trades de la saison Sleeper en cours, attribués aux managers canoniques. Null si Sleeper ne répond pas. */
async function loadLiveTrades() {
  try {
    const [league, rosters, users, state] = await Promise.all([
      sleeperGet(`/league/${SLEEPER_LEAGUE_ID}`),
      sleeperGet(`/league/${SLEEPER_LEAGUE_ID}/rosters`),
      sleeperGet(`/league/${SLEEPER_LEAGUE_ID}/users`),
      sleeperGet("/state/nfl")
    ]);
    const userById = new Map(users.map(user => [user.user_id, user]));
    const managerByRosterId = new Map(rosters.map(roster => [Number(roster.roster_id), sleeperManager(userById.get(roster.owner_id))]));
    const lastLeg = Math.min(18, Math.max(1, resolveOperationalWeek(state)));
    const legs = await Promise.all(Array.from({ length: lastLeg }, (_, index) => sleeperGet(`/league/${SLEEPER_LEAGUE_ID}/transactions/${index + 1}`, { optional: true })));
    if (legs.some(leg => leg === null)) return null;
    return { year: Number(league.season), ...buildSleeperTrades(legs.flat(), managerByRosterId) };
  } catch {
    return null;
  }
}

async function renderTradeRanking(data) {
  const target = document.getElementById("trade-ranking");
  try {
    const response = await fetch("/data/yahoo-trades.json?v=2", { cache: "no-store" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const archive = await response.json();
    const live = await loadLiveTrades();
    const seasons = live ? [...archive.seasons, live] : archive.seasons;
    const seasonsPlayed = new Map(data.managerHistory.map(entry => [entry.manager, Object.keys(entry.seasons).length + (live && ACTIVE_MANAGERS_2026.includes(entry.manager) ? 1 : 0)]));
    const ranking = buildTradeRanking(seasons, { seasonsPlayed });
    const records = buildTradeRecords(archive.seasons);
    const recordOf = new Map(records.map(record => [record.manager, record]));
    const charts = buildTradeChartsModel(ranking, records, {
      liveYear: live ? live.year : null,
      extractedAt: archive.extractedAt
    });
    const signedValue = value => `${value > 0 ? "+" : value < 0 ? "−" : ""}${Math.abs(value).toLocaleString("fr-FR", { maximumFractionDigits: 0 })}`;
    const sideHtml = (side, winner) => `<div class="trade-side${winner === side.manager ? " trade-winner" : ""}">
        <strong>${escapeHtml(side.manager)}</strong> <small>reçoit</small>
        <ul>${side.received.map(player => `<li>${escapeHtml(player.name)} <small>${escapeHtml(player.position || "")} · ${player.value === null ? "n/d" : `${player.value.toLocaleString("fr-FR")} val. · ${player.points.toLocaleString("fr-FR")} pts · ${player.games} m.`}</small></li>`).join("")}</ul>
        <span>${side.value === null ? "—" : `${side.value.toLocaleString("fr-FR")} de valeur`}</span>
      </div>`;
    const verdictHtml = outcome => outcome.verdict === "WON" ? `Avantage ${escapeHtml(outcome.winner)} <small>+${outcome.margin.toLocaleString("fr-FR")}</small>`
      : outcome.verdict === "EVEN" ? "Équilibré" : outcome.verdict === "NO_GAMES" ? "Trop tard pour compter" : "Incomplet";
    const ledgerHtml = [...archive.seasons].reverse().map((season, index) => `<details class="season"${index === 0 ? " open" : ""}>
      <summary><span class="season-year">${season.year}</span><span class="season-title"><strong>${season.tradeCount} trade${season.tradeCount > 1 ? "s" : ""}</strong><span>${season.trades.filter(trade => trade.outcome?.verdict === "WON").length} avec un gagnant net</span></span><span class="season-toggle" aria-hidden="true"></span></summary>
      <div class="season-body">
        <div class="toolbar"><span class="source-link">Du plus récent au plus ancien</span><a class="source-link" href="${escapeHtml(season.sourceUrl)}" target="_blank" rel="noreferrer">Ouvrir les transactions Yahoo ↗</a></div>
        ${[...season.trades].reverse().map(trade => `<article class="trade-row">
          <header><span>${escapeHtml(trade.date.split("-").reverse().join("/"))}${trade.outcome ? ` · compté dès S${trade.outcome.fromWeek}` : ""}</span><b class="trade-verdict trade-${(trade.outcome?.verdict || "incomplete").toLowerCase()}">${trade.outcome ? verdictHtml(trade.outcome) : "—"}</b></header>
          <div class="trade-sides">${trade.sides.map(side => sideHtml(side, trade.outcome?.winner)).join("")}</div>
        </article>`).join("")}
      </div>
    </details>`).join("");
    const leader = ranking.managers[0];
    const pair = ranking.pairs[0];
    const rows = ranking.managers.map(row => `<tr>
      <td>${row.rank}</td>
      <td><strong>${escapeHtml(row.manager)}</strong></td>
      <td class="num"><strong>${row.trades}</strong></td>
      <td class="num">${row.perSeason === null ? "—" : row.perSeason.toLocaleString("fr-FR")}</td>
      ${ranking.years.map(year => `<td class="num">${row.bySeason[year] || "·"}</td>`).join("")}
      <td>${row.topPartner ? `${escapeHtml(row.topPartner.manager)} <small>× ${row.topPartner.trades}</small>` : "—"}</td>
      <td class="num">${recordOf.has(row.manager) ? `${recordOf.get(row.manager).won}-${recordOf.get(row.manager).lost}-${recordOf.get(row.manager).even}` : "—"}</td>
      <td class="num${recordOf.get(row.manager)?.net > 0 ? " positive" : recordOf.get(row.manager)?.net < 0 ? " negative" : ""}">${recordOf.has(row.manager) ? signedValue(recordOf.get(row.manager).net) : "—"}</td>
    </tr>`).join("");
    const liveNote = live
      ? `${live.year} : ${live.trades.length} trade${live.trades.length > 1 ? "s" : ""} Sleeper à ce jour${live.unmapped ? `, ${live.unmapped} non attribué${live.unmapped > 1 ? "s" : ""} et exclu${live.unmapped > 1 ? "s" : ""}` : ""}.`
      : "Saison Sleeper en cours indisponible : classement arrêté à 2025.";
    const extractedLabel = archive.extractedAt.split("-").reverse().join("/");

    const volumeRowsHtml = charts.volume.bars.map(bar => `<li class="h1-vol-row${bar.isBusiest ? " is-peak" : ""}${bar.isLive ? " is-live" : ""}">
      <span class="h1-vol-year">${bar.year}${bar.isLive ? " <small>Sleeper</small>" : ""}</span>
      <span class="h1-vol-track" aria-hidden="true"><span class="h1-vol-fill" style="width:${bar.widthPct}%"></span></span>
      <strong class="h1-vol-val">${bar.trades} <small>trade${bar.trades > 1 ? "s" : ""}</small></strong>
    </li>`).join("");

    const netRowsHtml = charts.netValue.rows.map(row => {
      const leftWidth = row.sign === "negative" ? row.widthPct : 0;
      const rightWidth = row.sign === "positive" ? row.widthPct : 0;
      return `<li class="h1-net-row">
        <div class="h1-net-meta">
          <span class="h1-net-name"><strong>${escapeHtml(row.manager)}</strong><small>${row.won}V-${row.lost}D-${row.even}E · ${row.judgedTrades} jugé${row.judgedTrades > 1 ? "s" : ""}</small></span>
          <strong class="h1-net-val ${row.sign}">${signedValue(row.net)} <small>pts</small></strong>
        </div>
        <div class="h1-diverge" aria-hidden="true">
          <span class="h1-diverge-neg"><span class="h1-diverge-fill negative" style="width:${leftWidth}%"></span></span>
          <span class="h1-diverge-zero"></span>
          <span class="h1-diverge-pos"><span class="h1-diverge-fill positive" style="width:${rightWidth}%"></span></span>
        </div>
      </li>`;
    }).join("");

    const unjudgedNote = charts.netValue.unjudgedManagers.length
      ? `<p class="h1-chart-foot">Sans trade Yahoo 2019–2025 évalué : ${escapeHtml(charts.netValue.unjudgedManagers.join(", "))}.</p>`
      : "";

    target.innerHTML = `<div class="h1-status-bar">
        <span class="h1-status-pill">${escapeHtml(charts.volume.period)} · ${ranking.totalTrades} trades</span>
        <span class="h1-status-text">${escapeHtml(liveNote)} Relevé Yahoo du ${escapeHtml(extractedLabel)}.</span>
      </div>
      <div class="movement-grid">
        <article class="movement"><span>Total ${ranking.years[0]}—${ranking.years.at(-1)}</span><strong>${ranking.totalTrades}</strong><p>Trades conclus dans la ligue. Saison la plus active : ${ranking.busiestSeason.year} (${ranking.busiestSeason.trades}).</p></article>
        <article class="movement"><span>Plus gros trader</span><strong>${escapeHtml(leader.manager)}</strong><p>${leader.trades} trades${leader.perSeason ? `, soit ${leader.perSeason.toLocaleString("fr-FR")} par saison` : ""}.</p></article>
        <article class="movement"><span>Duo le plus actif</span><strong>${pair.trades} trades</strong><p>${escapeHtml(pair.managers.join(" et "))}.</p></article>
      </div>
      <div class="h1-trade-charts">
        <article class="h1-chart-card" aria-labelledby="h1-vol-heading">
          <div class="h1-chart-head">
            <div>
              <p class="eyebrow">Volume par saison · ${escapeHtml(charts.volume.period)}</p>
              <h3 id="h1-vol-heading">Activité annuelle (${escapeHtml(charts.volume.unit)})</h3>
            </div>
            <span class="h1-unit-tag">Échelle 0 → ${charts.volume.maxTrades} trades</span>
          </div>
          <p class="h1-chart-synth">${escapeHtml(charts.volume.synthesis)}</p>
          <ol class="h1-vol-list" aria-label="Volume annuel des trades">${volumeRowsHtml}</ol>
          <p class="h1-chart-foot">Un trade compte une fois par échange dans le volume saisonnier (Yahoo 2019–2025${live ? ` + Sleeper ${live.year}` : ""}).</p>
        </article>
        <article class="h1-chart-card" aria-labelledby="h1-net-heading">
          <div class="h1-chart-head">
            <div>
              <p class="eyebrow">Résultat rétrospectif · ${escapeHtml(charts.netValue.period)}</p>
              <h3 id="h1-net-heading">Valeur nette par manager</h3>
            </div>
            <span class="h1-unit-tag">Unité : ${escapeHtml(charts.netValue.unit)}</span>
          </div>
          <p class="h1-chart-synth">${escapeHtml(charts.netValue.synthesis)}</p>
          <div class="h1-diverge-axis" aria-hidden="true">
            <span>−${Math.round(charts.netValue.maxAbsNet).toLocaleString("fr-FR")}</span>
            <strong>0</strong>
            <span>+${Math.round(charts.netValue.maxAbsNet).toLocaleString("fr-FR")}</span>
          </div>
          <ol class="h1-net-list" aria-label="Valeur nette rétrospective par manager (Yahoo 2019–2025)">${netRowsHtml}</ol>
          ${unjudgedNote}
          <p class="h1-chart-foot">Mesure séparée du volume : points PPR au-dessus du remplaçant produits par les joueurs reçus moins ceux cédés (Yahoo 2019–2025 uniquement, hors saison en cours).</p>
        </article>
      </div>
      <details class="method-note h1-table-fold">
        <summary>Voir le tableau complet par manager et par saison (${ranking.managers.length} managers)</summary>
        <div class="table-wrap trade-ranking" tabindex="0" aria-label="Tableau complet des trades par manager et par saison"><table>
          <thead><tr><th>#</th><th>Manager</th><th class="num">Trades</th><th class="num" title="Trades par saison jouée, saison en cours comprise">/ saison</th>${ranking.years.map(year => `<th class="num">${String(year).slice(2)}</th>`).join("")}<th>Partenaire favori</th><th class="num" title="Gagnés - perdus - équilibrés, trades Yahoo 2019–2025">Bilan</th><th class="num" title="Somme, sur ses trades 2019–2025 jugés, des points au-dessus du remplaçant produits par les joueurs reçus moins ceux des joueurs cédés">Valeur nette</th></tr></thead>
          <tbody>${rows}</tbody>
        </table></div>
      </details>
      <p class="note"><strong>Lecture :</strong> un trade compte une fois pour chacun des deux managers dans le tableau. <strong>Valeur nette</strong> : somme, sur les trades Yahoo 2019–2025 jugés, des points PPR au-dessus du remplaçant produits par les joueurs reçus moins ceux cédés (semaine suivant le trade → fin des playoffs) ; positif = gain de production en tradant. 2019–2025 : pages Transactions de Yahoo, relevées le ${escapeHtml(extractedLabel)}. ${escapeHtml(liveNote)}</p>
      <div class="section-head trade-ledger-head"><div><p class="eyebrow">Trade par trade</p><h2>Qui a gagné l’échange.</h2></div><p>Ce que les joueurs reçus ont produit ensuite. Une lecture Adineu, pas un jugement sur la décision du moment.</p></div>
      <div class="timeline">${ledgerHtml}</div>
      <p class="note"><strong>Méthode des verdicts :</strong> la valeur d’un joueur est ce qu’il a marqué (PPR) au-dessus du dernier titulaire de son poste cette semaine-là, de la première semaine suivant le trade à la fin des playoffs de la ligue. Un avantage n’est déclaré qu’au-delà de 15 points de valeur et de 15 % d’écart. Chaque trade est jugé seul : un joueur revendu ensuite compte quand même. Les blessures survenues après l’échange pèsent dans le résultat. Le bilan rétrospectif ne couvre pas la saison Sleeper en cours.</p>`;
  } catch (error) {
    target.innerHTML = `<p class="note">Classement des trades indisponible (${escapeHtml(error.message)}).</p>`;
  }
}

function renderManagerAnnualSvg(model) {
  const width = 640;
  const height = 250;
  const pad = { top: 28, right: 34, bottom: 40, left: 48 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;
  const count = Math.max(1, model.points.length);
  const xAt = index => (count === 1 ? pad.left + plotW / 2 : pad.left + (index / (count - 1)) * plotW);
  const yAt = rank => pad.top + ((rank - 1) / Math.max(1, model.maxRank - 1)) * plotH;

  const gridRanks = [1, 4, 8, 12, model.maxRank].filter((v, i, arr) => v <= model.maxRank && arr.indexOf(v) === i);
  const gridHtml = gridRanks.map(rank => {
    const y = yAt(rank).toFixed(1);
    return `<line x1="${pad.left}" y1="${y}" x2="${width - pad.right}" y2="${y}" stroke="rgba(165,190,178,0.22)" stroke-dasharray="${rank === 1 ? "none" : "4 4"}"/>
      <text x="${pad.left - 10}" y="${(yAt(rank) + 4).toFixed(1)}" text-anchor="end" fill="#a8bdb2" font-size="11" font-family="var(--mono)">#${rank}</text>`;
  }).join("");

  const podiumBottom = yAt(3).toFixed(1);
  const podiumBand = `<rect x="${pad.left}" y="${pad.top}" width="${plotW}" height="${Math.max(0, Number(podiumBottom) - pad.top).toFixed(1)}" fill="rgba(184,255,61,0.06)"/>`;

  const xLabelsHtml = model.points.map(point => {
    const x = xAt(point.index).toFixed(1);
    const absentLine = point.present
      ? ""
      : `<line x1="${x}" y1="${pad.top}" x2="${x}" y2="${height - pad.bottom}" stroke="rgba(165,190,178,0.18)" stroke-dasharray="3 4"/>
         <text x="${x}" y="${(height - pad.bottom - 8).toFixed(1)}" text-anchor="middle" fill="#8fa89b" font-size="10" font-family="var(--mono)">abs.</text>`;
    return `${absentLine}<text x="${x}" y="${height - 14}" text-anchor="middle" fill="${point.present ? "#e6f2ec" : "#7e968a"}" font-size="11.5" font-weight="${point.present ? "700" : "400"}" font-family="var(--mono)">${point.year}</text>`;
  }).join("");

  const segmentsHtml = model.segments.map(segment => {
    if (segment.length < 2) return "";
    const coords = segment.map(point => `${xAt(point.index).toFixed(1)},${yAt(point.rank).toFixed(1)}`).join(" ");
    return `<polyline fill="none" stroke="#b8ff3d" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round" points="${coords}"/>`;
  }).join("");

  const dotsHtml = model.points.filter(point => point.present).map(point => {
    const x = xAt(point.index).toFixed(1);
    const y = yAt(point.rank);
    const fill = point.champion ? "#ffb443" : point.podium ? "#b8ff3d" : "#eef6f1";
    const radius = point.champion ? 6.5 : 5;
    const labelY = point.rank <= 2 ? (y + 18).toFixed(1) : (y - 10).toFixed(1);
    return `<g>
      <circle cx="${x}" cy="${y.toFixed(1)}" r="${radius}" fill="${fill}" stroke="#0d1612" stroke-width="2"/>
      <text x="${x}" y="${labelY}" text-anchor="middle" fill="${fill}" font-size="11" font-weight="700" font-family="var(--mono)">#${point.rank}</text>
    </g>`;
  }).join("");

  const titleId = `h1-path-title-${escapeHtml(model.manager || "manager").replace(/[^a-z0-9]/gi, "-").toLowerCase()}`;
  const descId = `${titleId}-desc`;
  const descPoints = model.points.map(point => (
    point.present ? `${point.year} : #${point.rank}/${point.teamCount} (${point.team})` : `${point.year} : absent`
  )).join(" ; ");

  return `<svg class="h1-path-svg" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="${titleId} ${descId}">
    <title id="${titleId}">Parcours annuel de ${escapeHtml(model.manager)} (${escapeHtml(model.periodLabel)}, rang final, #1 en haut)</title>
    <desc id="${descId}">${escapeHtml(descPoints)}</desc>
    ${podiumBand}
    ${gridHtml}
    ${xLabelsHtml}
    ${segmentsHtml}
    ${dotsHtml}
  </svg>`;
}

function renderHistory(data) {
  const coverage = data.identityCoverage || { confirmedParticipations: 0, totalParticipations: 88 };
  const managers = listArchiveManagers(data);
  const initialManager = pickDefaultHistoryManager(data, loadSavedTeam());

  const seasonsHtml = data.seasons.map((season, index) => {
    const teamNames = season.teams.map(team => team.team).join(" · ");
    return `<details class="season" data-season-year="${season.year}"${index === 0 ? " open" : ""}>
      <summary>
        <span class="season-year">${season.year}</span>
        <span class="season-title"><strong>${escapeHtml(season.champion.team)} champion</strong><span>${season.teamCount} équipes · ${escapeHtml(season.runnerUp)} finaliste</span></span>
        <span class="season-toggle" aria-hidden="true"></span>
      </summary>
      <div class="season-body">
        <div class="toolbar"><span class="source-link">Participants : ${season.teamCount}</span><a class="source-link" href="${yahooUrl(season)}" target="_blank" rel="noreferrer">Ouvrir l'archive Yahoo ↗</a></div>
        ${standingsTable(season.teams)}
        <p class="note"><strong>Équipes de la saison :</strong> ${escapeHtml(teamNames)}.</p>
      </div>
    </details>`;
  }).join("");

  document.getElementById("app").innerHTML = `${pageHero("Archives Yahoo", "Sept saisons. <em>Aucun oubli.</em>", "Période 2019–2025 · 88 participations attribuées à leur manager confirmé. Suivez un parcours annuel, ouvrez une saison ou comparez le marché des trades.", { label: "Archive vérifiée", value: "19—25", note: `${coverage.confirmedParticipations}/${coverage.totalParticipations} identités` })}
    <section class="section h1-path-section"><div class="shell">
      <div class="section-head">
        <div><p class="eyebrow">Parcours annuel · 2019–2025</p><h2>Trajectoire d'un manager.</h2></div>
        <p>Rang final saison par saison (playoffs inclus, #1 en haut). Les années d'absence coupent la ligne sans inventer de point.</p>
      </div>
      <div class="h1-path-card">
        <div class="h1-path-top">
          <label class="e1-focus-picker" for="history-manager-select">
            <span>Manager confirmé</span>
            <select id="history-manager-select">${managers.map(name => `<option value="${escapeHtml(name)}"${name === initialManager ? " selected" : ""}>${escapeHtml(name)}</option>`).join("")}</select>
          </label>
          <div class="h1-path-meta">
            <span class="h1-unit-tag">Unité : rang final (#1 en haut)</span>
            <span class="h1-unit-tag">Source : archives Yahoo 2019–2025</span>
          </div>
        </div>
        <div id="history-manager-panel" aria-live="polite"></div>
      </div>
    </div></section>
    <section class="section" id="chronologie"><div class="shell">
      <div class="section-head"><div><p class="eyebrow">2019 — 2025</p><h2>La chronologie</h2></div><p>Ouvrez une saison pour consulter son classement final et sa composition réelle.</p></div>
      <div class="movement-grid h1-core-grid">
        <article class="movement"><span>2022—2025</span><strong>12 / 12</strong><p>Le même noyau de managers revient pendant quatre saisons consécutives.</p></article>
        <article class="movement"><span>Après 2021</span><strong>2 sorties</strong><p>Erwan et Mountaga ne figurent plus dans la ligue à partir de 2022.</p></article>
        <article class="movement"><span>Identités vérifiées</span><strong>${coverage.confirmedParticipations} / ${coverage.totalParticipations}</strong><p>Toutes les participations 2019–2025 sont attribuées à leur manager confirmé.</p></article>
      </div>
      <div class="timeline">${seasonsHtml}</div>
      <p class="note"><strong>Règle d'identité :</strong> une participation est attachée à une saison. Un nom d'équipe similaire n'est jamais utilisé seul pour fusionner deux managers.</p>
    </div></section>
    <section class="section" id="trades"><div class="shell">
      <div class="section-head"><div><p class="eyebrow">Marché des transferts</p><h2>Volume et résultat des trades.</h2></div><p>L'activité par saison (Yahoo + Sleeper) est lue séparément de la valeur nette rétrospective (Yahoo 2019–2025 jugés).</p></div>
      <div id="trade-ranking"><div class="state">Chargement des trades…</div></div>
    </div></section>`;

  const managerSelect = document.getElementById("history-manager-select");
  const managerPanel = document.getElementById("history-manager-panel");

  function openSeasonInTimeline(year) {
    const details = document.querySelector(`details.season[data-season-year="${year}"]`);
    if (!details) return;
    details.open = true;
    details.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function showManagerPath(managerName) {
    const model = buildManagerAnnualPathModel(data, managerName);
    const rec = model.regularRecord;
    const regularText = `${rec.wins}-${rec.losses}${rec.ties ? `-${rec.ties}` : ""}`;
    const listHtml = model.points.map(point => {
      if (!point.present) {
        return `<li class="h1-path-item is-absent">
          <span class="h1-path-year">${point.year}</span>
          <span class="h1-path-detail"><strong>Absent</strong><small>Non inscrit en ${point.year}</small></span>
          <span class="h1-path-rank muted">—</span>
        </li>`;
      }
      const badge = point.champion ? `<span class="h1-badge champion">Champion</span>`
        : point.podium ? `<span class="h1-badge podium">Podium</span>` : "";
      const recordStr = `${point.wins}-${point.losses}${point.ties ? `-${point.ties}` : ""}`;
      return `<li class="h1-path-item">
        <span class="h1-path-year">${point.year}</span>
        <span class="h1-path-detail">
          <strong>${escapeHtml(point.team)} ${badge}</strong>
          <small>Saison régulière ${recordStr} · ${formatPoints(point.pf)} pts</small>
        </span>
        <span class="h1-path-actions">
          <strong class="h1-path-rank">#${point.rank}<small>/${point.teamCount}</small></strong>
          <button class="h1-open-season" type="button" data-open-year="${point.year}">Voir ${point.year}</button>
        </span>
      </li>`;
    }).join("");

    managerPanel.innerHTML = `<p class="h1-path-synth">${escapeHtml(model.synthesis)}</p>
      <div class="h1-path-kpis">
        <div><span>Saisons</span><strong>${model.seasonsPlayed} / ${model.totalSeasons}</strong><small>${model.absentYears.length ? `${model.absentYears.length} absence${model.absentYears.length > 1 ? "s" : ""}` : "Présence continue"}</small></div>
        <div><span>Titres / Podiums</span><strong>${model.titles} / ${model.podiums}</strong><small>${model.bestRank !== null ? `Meilleur rang #${model.bestRank}` : "—"}</small></div>
        <div><span>Saison régulière</span><strong>${regularText}</strong><small>Cumul sur ${model.seasonsPlayed} saison${model.seasonsPlayed > 1 ? "s" : ""}</small></div>
      </div>
      <div class="h1-path-grid">
        <div class="h1-path-chart-wrap">
          ${renderManagerAnnualSvg(model)}
          <div class="h1-path-legend" aria-hidden="true">
            <span><i class="dot champion"></i>#1 Champion</span>
            <span><i class="dot podium"></i>Top 3 Podium</span>
            <span><i class="dot regular"></i>Rang #4+</span>
            <span><i class="dash"></i>Rupture = absence</span>
          </div>
        </div>
        <div class="h1-path-list-wrap">
          <span class="h1-list-label">Détail par année et noms d'équipe</span>
          <ol class="h1-path-list">${listHtml}</ol>
        </div>
      </div>`;

    managerPanel.querySelectorAll("[data-open-year]").forEach(btn => {
      btn.addEventListener("click", () => openSeasonInTimeline(Number(btn.dataset.openYear)));
    });
  }

  managerSelect.addEventListener("change", () => showManagerPath(managerSelect.value));
  showManagerPath(managerSelect.value);
  renderTradeRanking(data);
}

async function renderHallOfFame(data) {
  const [matchupArchive, playoffArchive] = await Promise.all([
    loadYahooMatchups(),
    loadYahooPlayoffs()
  ]);
  const recordBook = buildYahooRecordBook(matchupArchive, allYahooPlayoffSeasons(data, playoffArchive));
  const titles = Object.values(data.seasons.reduce((result, season) => {
    const manager = season.champion.manager;
    result[manager] ||= { manager, count: 0, years: [] };
    result[manager].count += 1;
    result[manager].years.push(season.year);
    return result;
  }, {})).sort((a, b) => b.count - a.count || b.years[0] - a.years[0]);

  const allTeams = data.seasons.flatMap(season => season.teams.map(team => ({ ...team, year: season.year })));
  const pointsRecord = allTeams.reduce((best, item) => item.pf > best.pf ? item : best);
  const bestWinRate = Math.max(...allTeams.map(item => item.wins / (item.wins + item.losses)));
  const winRecords = allTeams.filter(item => item.wins / (item.wins + item.losses) === bestWinRate);
  const differentialRecord = allTeams.reduce((best, item) => item.pf - item.pa > best.pf - best.pa ? item : best);
  const maxTitles = Math.max(...titles.map(item => item.count));

  document.getElementById("app").innerHTML = `${pageHero("Hall of Fame", "Ceux qui ont <em>fini le travail.</em>", "Les titres sont attribués aux managers confirmés par les pages de champion Yahoo. Les noms d'équipe restent ceux de leur époque.", { label: "Palmarès officiel", value: "07", note: "4 managers titrés" })}
    <section class="section"><div class="shell">
      <div class="section-head"><div><p class="eyebrow">Palmarès</p><h2>Les champions</h2></div><p>De Fun Guy Team en 2019 à Flemme en 2025.</p></div>
      <div class="trophy-grid">${data.seasons.map(season => `<article class="trophy"><span class="trophy-year">${season.year}</span><strong class="trophy-team">${escapeHtml(season.champion.team)}</strong><span class="trophy-manager">Manager · ${escapeHtml(season.champion.manager)}</span></article>`).join("")}</div>
    </div></section>

    <section class="section"><div class="shell">
      <div class="section-head"><div><p class="eyebrow">Dynasties</p><h2>La course aux bagues</h2></div><p>Comptage par identifiant manager Yahoo confirmé.</p></div>
      <div class="bars">${titles.map(item => `<div class="bar-row"><span class="bar-label">${escapeHtml(item.manager)}</span><span class="bar-track"><span class="bar-fill" style="width:${(item.count / maxTitles) * 100}%"></span></span><span class="bar-value">${item.count} titre${item.count > 1 ? "s" : ""}</span></div>`).join("")}</div>
    </div></section>

    <section class="section"><div class="shell">
      <div class="section-head"><div><p class="eyebrow">Records de saison</p><h2>Dominer sur la durée.</h2></div><p>Records calculés sur les classements finaux des sept saisons Yahoo.</p></div>
      <div class="record-grid">
        <article class="record"><span class="record-label">Points sur une saison</span><strong>${escapeHtml(pointsRecord.team)}</strong><span>${formatPoints(pointsRecord.pf)} PF · ${pointsRecord.year}</span></article>
        <article class="record"><span class="record-label">Meilleur bilan</span><strong>${winRecords.map(item => escapeHtml(item.team)).join(" · ")}</strong><span>${winRecords[0].wins}–${winRecords[0].losses} · ${winRecords.map(item => item.year).join(" / ")}</span></article>
        <article class="record"><span class="record-label">Meilleur différentiel</span><strong>${escapeHtml(differentialRecord.team)}</strong><span>+${formatPoints(differentialRecord.pf - differentialRecord.pa)} · ${differentialRecord.year}</span></article>
      </div>
    </div></section>

    <section class="section record-book-section"><div class="shell">
      <div class="section-head"><div><p class="eyebrow">Un dimanche</p><h2>Les matchs qui cassent l'échelle.</h2></div><p>Records sur les 609 confrontations de saison régulière, avec l'adversaire et la semaine conservés pour chaque performance.</p></div>
      <div class="record-book-grid">
        <article class="record-book-card record-book-major"><span>Score ultime</span><em>${formatPoints(recordBook.highScore.points)}</em><strong>${escapeHtml(recordBook.highScore.manager)}</strong><small>${escapeHtml(recordBook.highScore.team)} · ${recordBook.highScore.year} S${recordBook.highScore.week}</small></article>
        <article class="record-book-card"><span>Série record</span><em>${recordBook.topStreaks[0].wins}</em><strong>${escapeHtml(recordBook.topStreaks[0].manager)}</strong><small>${recordBook.topStreaks[0].year} · S${recordBook.topStreaks[0].startWeek}—S${recordBook.topStreaks[0].endWeek}</small></article>
        <article class="record-book-card"><span>Plus gros écart</span><em>+${formatPoints(recordBook.biggestWin.points - recordBook.biggestWin.opponent.points)}</em><strong>${escapeHtml(recordBook.biggestWin.manager)}</strong><small>contre ${escapeHtml(recordBook.biggestWin.opponent.manager)} · ${recordBook.biggestWin.year} S${recordBook.biggestWin.week}</small></article>
        <article class="record-book-card"><span>Victoire la plus serrée</span><em>${formatPoints(recordBook.closestWin.points - recordBook.closestWin.opponent.points)}</em><strong>${escapeHtml(recordBook.closestWin.manager)}</strong><small>${formatPoints(recordBook.closestWin.points)}—${formatPoints(recordBook.closestWin.opponent.points)} · ${recordBook.closestWin.year} S${recordBook.closestWin.week}</small></article>
        <article class="record-book-card"><span>Défaite la plus cruelle</span><em>${formatPoints(recordBook.highestLoss.points)}</em><strong>${escapeHtml(recordBook.highestLoss.manager)}</strong><small>contre ${escapeHtml(recordBook.highestLoss.opponent.manager)} · ${recordBook.highestLoss.year} S${recordBook.highestLoss.week}</small></article>
        <article class="record-book-card"><span>Match le plus offensif</span><em>${formatPoints(recordBook.highestCombined.team1.points + recordBook.highestCombined.team2.points)}</em><strong>${escapeHtml(recordBook.highestCombined.team1.manager)} × ${escapeHtml(recordBook.highestCombined.team2.manager)}</strong><small>${formatPoints(recordBook.highestCombined.team1.points)}—${formatPoints(recordBook.highestCombined.team2.points)} · ${recordBook.highestCombined.year} S${recordBook.highestCombined.week}</small></article>
      </div>
      <div class="section-head streak-head"><div><p class="eyebrow">7 victoires minimum</p><h2>Les séries de 7+.</h2></div><p>Toutes les séries d'au moins sept victoires au sein d'une même saison régulière ; playoffs et intersaisons ne les prolongent pas.</p></div>
      <div class="table-wrap"><table><thead><tr><th>Manager</th><th>Équipe</th><th class="num">Saison</th><th class="num">Semaines</th><th class="num">Victoires</th></tr></thead><tbody>${recordBook.topStreaks.map(streak => `<tr><td class="team-name">${escapeHtml(streak.manager)}</td><td>${escapeHtml(streak.team)}</td><td class="num">${streak.year}</td><td class="num">S${streak.startWeek}—S${streak.endWeek}</td><td class="num franchise-title-count">${streak.wins}</td></tr>`).join("")}</tbody></table></div>
    </div></section>

    <section class="section"><div class="shell">
      <div class="section-head"><div><p class="eyebrow">Postseason</p><h2>Quand chaque point pèse.</h2></div><p>Records séparés sur les 52 matchs du tableau principal Yahoo 2019–2025.</p></div>
      <div class="record-grid">
        <article class="record"><span class="record-label">Record playoffs</span><strong>${escapeHtml(recordBook.playoffHigh.manager)}</strong><span>${formatPoints(recordBook.playoffHigh.points)} · ${recordBook.playoffHigh.year} ${recordBook.playoffHigh.round === "final" ? "finale" : `S${recordBook.playoffHigh.week}`}</span></article>
        <article class="record"><span class="record-label">Plus gros écart</span><strong>${escapeHtml(recordBook.playoffBiggestWin.manager)}</strong><span>+${formatPoints(recordBook.playoffBiggestWin.points - recordBook.playoffBiggestWin.opponent.points)} · ${recordBook.playoffBiggestWin.year}</span></article>
        <article class="record"><span class="record-label">Plus petit écart</span><strong>${escapeHtml(recordBook.playoffClosestWin.manager)}</strong><span>${formatPoints(recordBook.playoffClosestWin.points - recordBook.playoffClosestWin.opponent.points)} · ${recordBook.playoffClosestWin.year}</span></article>
      </div>
    </div></section>

    <section class="section"><div class="shell">
      <div class="section-head"><div><p class="eyebrow">Final rosters 2025</p><h2>Top 10 joueurs</h2></div><p>Classement Yahoo des joueurs présents sur les effectifs finaux.</p></div>
      <div class="table-wrap"><table><thead><tr><th>Rang</th><th>Joueur</th><th>Équipe fantasy</th></tr></thead><tbody>${data.topPlayers2025.map(player => `<tr><td class="rank">${player.rank}</td><td class="team-name">${escapeHtml(player.player)}</td><td>${escapeHtml(player.team)}</td></tr>`).join("")}</tbody></table></div>
    </div></section>`;
}

function aggregateHeadToHead(matchupArchive) {
  const managers = new Map();
  const pairs = new Map();

  function managerRecord(name) {
    if (!managers.has(name)) {
      managers.set(name, { manager: name, games: 0, wins: 0, losses: 0, ties: 0, pointsFor: 0, pointsAgainst: 0 });
    }
    return managers.get(name);
  }

  for (const season of matchupArchive.seasons) {
    for (const week of season.weeks) {
      for (const matchup of week.matchups) {
        const sides = [
          { manager: matchup.team1Manager, score: matchup.team1Score, opponentScore: matchup.team2Score },
          { manager: matchup.team2Manager, score: matchup.team2Score, opponentScore: matchup.team1Score }
        ];

        for (const side of sides) {
          const record = managerRecord(side.manager);
          record.games += 1;
          record.pointsFor += side.score;
          record.pointsAgainst += side.opponentScore;
          if (side.score > side.opponentScore) record.wins += 1;
          else if (side.score < side.opponentScore) record.losses += 1;
          else record.ties += 1;
        }

        const names = sides.map(side => side.manager).sort((a, b) => a.localeCompare(b, "fr"));
        const key = names.join("::");
        if (!pairs.has(key)) {
          pairs.set(key, {
            managerA: names[0], managerB: names[1], games: 0,
            winsA: 0, winsB: 0, ties: 0, pointsA: 0, pointsB: 0
          });
        }
        const pair = pairs.get(key);
        const scoreA = sides.find(side => side.manager === pair.managerA).score;
        const scoreB = sides.find(side => side.manager === pair.managerB).score;
        pair.games += 1;
        pair.pointsA += scoreA;
        pair.pointsB += scoreB;
        if (scoreA > scoreB) pair.winsA += 1;
        else if (scoreB > scoreA) pair.winsB += 1;
        else pair.ties += 1;
      }
    }
  }

  const leaderboard = [...managers.values()].map(record => ({
    ...record,
    winRate: record.games ? (record.wins + record.ties / 2) / record.games : 0
  })).sort((a, b) => b.wins - a.wins || b.winRate - a.winRate || b.pointsFor - a.pointsFor);

  return { leaderboard, pairs: [...pairs.values()] };
}

function matchupsAgainst(pairs, manager) {
  return pairs.filter(pair => pair.managerA === manager || pair.managerB === manager).map(pair => {
    const isA = pair.managerA === manager;
    return {
      opponent: isA ? pair.managerB : pair.managerA,
      games: pair.games,
      wins: isA ? pair.winsA : pair.winsB,
      losses: isA ? pair.winsB : pair.winsA,
      ties: pair.ties,
      pointsFor: isA ? pair.pointsA : pair.pointsB,
      pointsAgainst: isA ? pair.pointsB : pair.pointsA
    };
  }).sort((a, b) => b.games - a.games || b.wins - a.wins || a.opponent.localeCompare(b.opponent, "fr"));
}

async function renderMatchupArchives(data, container) {
  const [matchupArchive, playoffArchive] = await Promise.all([
    loadYahooMatchups(),
    loadYahooPlayoffs()
  ]);
  const headToHead = aggregateHeadToHead(matchupArchive);
  const winsLeader = headToHead.leaderboard[0];
  const pointsLeader = [...headToHead.leaderboard].sort((a, b) => b.pointsFor - a.pointsFor)[0];
  const rateLeader = [...headToHead.leaderboard].filter(item => item.games >= 20)
    .sort((a, b) => b.winRate - a.winRate || b.games - a.games)[0];
  const longestRivalry = [...headToHead.pairs].sort((a, b) => b.games - a.games || a.managerA.localeCompare(b.managerA, "fr"))[0];
  const playoffSeasons = allYahooPlayoffSeasons(data, playoffArchive);
  const playoffGames = playoffSeasons.flatMap(season => season.games.map(game => ({ ...game, year: season.year })));
  const postseasonRecords = new Map();
  for (const game of playoffGames) {
    for (const [side, won] of [[game.winner, true], [game.loser, false]]) {
      const record = postseasonRecords.get(side.manager) || { manager: side.manager, wins: 0, losses: 0, finals: 0, titles: 0 };
      if (won) record.wins += 1;
      else record.losses += 1;
      if (game.round === "final") {
        record.finals += 1;
        if (won) record.titles += 1;
      }
      postseasonRecords.set(side.manager, record);
    }
  }
  const postseasonLeaders = [...postseasonRecords.values()];
  const playoffWinsLeader = [...postseasonLeaders].sort((a, b) => b.wins - a.wins || a.losses - b.losses)[0];
  const playoffRateLeader = postseasonLeaders.filter(item => item.wins + item.losses >= 4)
    .sort((a, b) => (b.wins / (b.wins + b.losses)) - (a.wins / (a.wins + a.losses)) || b.wins - a.wins)[0];
  const maxFinals = Math.max(...postseasonLeaders.map(item => item.finals));
  const maxTitles = Math.max(...postseasonLeaders.map(item => item.titles));
  const finalsLeaders = postseasonLeaders.filter(item => item.finals === maxFinals);
  const titlesLeaders = postseasonLeaders.filter(item => item.titles === maxTitles);
  const high = Math.max(...data.weeklyHighs2025.map(item => item.points));
  const activeManagers = [...ACTIVE_MANAGERS_2026].sort((a, b) => a.localeCompare(b, "fr"));
  const activePairs = headToHead.pairs.filter(pair =>
    activeManagers.includes(pair.managerA) && activeManagers.includes(pair.managerB));
  const pairByManagers = new Map(activePairs.map(pair => [[pair.managerA, pair.managerB]
    .sort((a, b) => a.localeCompare(b, "fr")).join("::"), pair]));
  const frequentPairs = [...activePairs].sort((a, b) => b.games - a.games
    || Math.abs(a.winsA - a.winsB) - Math.abs(b.winsA - b.winsB)
    || a.managerA.localeCompare(b.managerA, "fr")).slice(0, 12);

  function matrixCell(rowManager, columnManager) {
    if (rowManager === columnManager) return `<td class="matrix-self" aria-label="Même manager">—</td>`;
    const key = [rowManager, columnManager].sort((a, b) => a.localeCompare(b, "fr")).join("::");
    const pair = pairByManagers.get(key);
    if (!pair) return `<td class="matrix-empty">—</td>`;
    const rowIsA = pair.managerA === rowManager;
    const wins = rowIsA ? pair.winsA : pair.winsB;
    const losses = rowIsA ? pair.winsB : pair.winsA;
    const close = Math.abs(wins - losses) <= 1;
    return `<td class="matrix-cell${close ? " matrix-close" : ""}" title="${escapeHtml(rowManager)} contre ${escapeHtml(columnManager)} · ${pair.games} matchs"><strong>${wins}–${losses}</strong><small>${pair.games}</small></td>`;
  }

  container.innerHTML = `<section class="section h2h-section"><div class="shell">
      <div class="section-head"><div><p class="eyebrow">Face-à-face all-time</p><h2>Choisis ton rival.</h2></div><p>Résultats de saison régulière uniquement. Les playoffs ont leur propre bilan ci-dessous pour préserver le contexte.</p></div>
      <div class="record-grid h2h-records">
        <article class="record"><span class="record-label">Plus de victoires</span><strong>${escapeHtml(winsLeader.manager)}</strong><span>${winsLeader.wins} victoires · ${winsLeader.games} matchs</span></article>
        <article class="record"><span class="record-label">Meilleur taux</span><strong>${escapeHtml(rateLeader.manager)}</strong><span>${formatPoints(rateLeader.winRate * 100, 1)} % · min. 20 matchs</span></article>
        <article class="record"><span class="record-label">Roi des points</span><strong>${escapeHtml(pointsLeader.manager)}</strong><span>${formatPoints(pointsLeader.pointsFor)} PF cumulés</span></article>
        <article class="record"><span class="record-label">Rivalité la plus jouée</span><strong>${escapeHtml(longestRivalry.managerA)} × ${escapeHtml(longestRivalry.managerB)}</strong><span>${longestRivalry.games} confrontations</span></article>
      </div>

      <div class="section-head matrix-head"><div><p class="eyebrow">Les 12 managers 2026</p><h2>La matrice des rivalités.</h2></div><p>Chaque cellule se lit du point de vue de la ligne : bilan victoires–défaites, puis nombre total de confrontations.</p></div>
      <div class="table-wrap matrix-wrap"><table class="matchup-matrix">
        <thead><tr><th>Manager</th>${activeManagers.map(manager => `<th><span title="${escapeHtml(manager)}">${escapeHtml(shortManagerName(manager))}</span></th>`).join("")}</tr></thead>
        <tbody>${activeManagers.map(rowManager => `<tr><th>${escapeHtml(rowManager)}</th>${activeManagers.map(columnManager => matrixCell(rowManager, columnManager)).join("")}</tr>`).join("")}</tbody>
      </table></div>

      <div class="section-head frequent-head"><div><p class="eyebrow">Volume historique</p><h2>Les affiches les plus jouées.</h2></div><p>En cas d'égalité sur le nombre de matchs, le bilan le plus serré apparaît en premier.</p></div>
      <div class="table-wrap"><table class="frequent-table"><thead><tr><th>Affiche</th><th class="num">Matchs</th><th>Bilan</th><th class="num">Diff. points</th></tr></thead><tbody>${frequentPairs.map(pair => `<tr>
        <td class="team-name">${escapeHtml(pair.managerA)} × ${escapeHtml(pair.managerB)}</td><td class="num">${pair.games}</td>
        <td>${escapeHtml(pair.managerA)} ${pair.winsA}–${pair.winsB} ${escapeHtml(pair.managerB)}</td>
        <td class="num ${pair.pointsA >= pair.pointsB ? "positive" : "negative"}">${pair.pointsA >= pair.pointsB ? "+" : ""}${formatPoints(pair.pointsA - pair.pointsB)}</td>
      </tr>`).join("")}</tbody></table></div>

      <div class="duel-board">
        <div class="duel-control">
          <p class="eyebrow">Dossier manager</p>
          <label for="h2h-manager">Manager
            <select id="h2h-manager">${headToHead.leaderboard.map(item => `<option value="${escapeHtml(item.manager)}">${escapeHtml(item.manager)}</option>`).join("")}</select>
          </label>
          <p>Les bilans s'affichent du point de vue du manager sélectionné.</p>
        </div>
        <div id="h2h-manager-summary" class="duel-summary" aria-live="polite"></div>
      </div>
      <div id="h2h-table"></div>
      <p class="note"><strong>Source :</strong> 609 matchups Yahoo authentifiés, reliés à 15 managers et réconciliés avec les bilans et points finaux de chaque saison.</p>
    </div></section>
    <section class="section"><div class="shell">
      <div class="section-head"><div><p class="eyebrow">Playoffs 2019—2025</p><h2>La route du titre.</h2></div><p>Chaque tableau de championnat Yahoo, séparé des matchs de consolation.</p></div>
      <div class="record-grid h2h-records playoff-records">
        <article class="record"><span class="record-label">Plus de victoires</span><strong>${escapeHtml(playoffWinsLeader.manager)}</strong><span>${playoffWinsLeader.wins} victoires en playoffs</span></article>
        <article class="record"><span class="record-label">Meilleur taux</span><strong>${escapeHtml(playoffRateLeader.manager)}</strong><span>${formatPoints(playoffRateLeader.wins / (playoffRateLeader.wins + playoffRateLeader.losses) * 100, 1)} % · min. 4 matchs</span></article>
        <article class="record"><span class="record-label">Plus de finales</span><strong>${finalsLeaders.length} managers</strong><span>${finalsLeaders.map(item => escapeHtml(item.manager)).join(" · ")} · ${maxFinals} chacun</span></article>
        <article class="record"><span class="record-label">Plus de titres</span><strong>${titlesLeaders.map(item => escapeHtml(item.manager)).join(" · ")}</strong><span>${maxTitles} titres chacun</span></article>
      </div>
      <div class="toolbar playoff-toolbar">
        <label for="playoff-season-select">Saison <select id="playoff-season-select">${playoffSeasons.map(season => `<option value="${season.year}">${season.year}</option>`).join("")}</select></label>
        <a class="source-link" id="playoff-source-link" href="${playoffSeasons[0].sourceUrl}" target="_blank" rel="noreferrer">Tableau Yahoo ↗</a>
      </div>
      <div class="match-grid" id="playoff-grid" aria-live="polite"></div>
      <p class="note"><strong>Périmètre :</strong> ${playoffGames.length} matchs du tableau principal, avec quarts de finale lorsqu'ils existent, demi-finales, finale et match pour la 3e place.</p>
    </div></section>
    <section class="section"><div class="shell">
      <div class="section-head"><div><p class="eyebrow">Saison régulière 2025</p><h2>Le leader chaque semaine</h2></div><p>Le meilleur score de chacune des 14 semaines régulières.</p></div>
      <div class="bars">${data.weeklyHighs2025.map(item => `<div class="bar-row"><span class="bar-label">S${item.week} · ${escapeHtml(item.team)}</span><span class="bar-track"><span class="bar-fill" style="width:${(item.points / high) * 100}%"></span></span><span class="bar-value">${formatPoints(item.points)}</span></div>`).join("")}</div>
    </div></section>`;

  const managerSelect = document.getElementById("h2h-manager");
  const summary = document.getElementById("h2h-manager-summary");
  const table = document.getElementById("h2h-table");
  const playoffSeasonSelect = document.getElementById("playoff-season-select");
  const playoffGrid = document.getElementById("playoff-grid");
  const playoffSourceLink = document.getElementById("playoff-source-link");

  function showPlayoffSeason(year) {
    const season = playoffSeasons.find(item => item.year === year);
    const roundLabels = {
      quarterfinal: "Quart de finale",
      semifinal: "Demi-finale",
      final: "Finale",
      third_place: "3e place"
    };
    playoffSourceLink.href = season.sourceUrl;
    playoffGrid.innerHTML = season.games.map(game => `<article class="match">
      <div class="match-meta"><span>Semaine ${game.week}</span><span>${roundLabels[game.round] || escapeHtml(game.round)}</span></div>
      <div class="match-line winner"><div><strong>${escapeHtml(game.winner.team)}</strong><small>${escapeHtml(game.winner.manager)}</small></div><span>${formatPoints(game.winner.points)}</span></div>
      <div class="match-line"><div><strong>${escapeHtml(game.loser.team)}</strong><small>${escapeHtml(game.loser.manager)}</small></div><span>${formatPoints(game.loser.points)}</span></div>
    </article>`).join("");
  }

  function showManager(manager) {
    const record = headToHead.leaderboard.find(item => item.manager === manager);
    const opponents = matchupsAgainst(headToHead.pairs, manager);
    const favorite = [...opponents].sort((a, b) => (b.wins - b.losses) - (a.wins - a.losses) || b.games - a.games)[0];
    const nemesis = [...opponents].sort((a, b) => (a.wins - a.losses) - (b.wins - b.losses) || b.games - a.games)[0];

    summary.innerHTML = `<div><span>Bilan global</span><strong>${record.wins}—${record.losses}${record.ties ? `—${record.ties}` : ""}</strong><small>${formatPoints(record.winRate * 100, 1)} % de réussite</small></div>
      <div><span>Meilleur matchup</span><strong>${escapeHtml(favorite.opponent)}</strong><small>${favorite.wins}–${favorite.losses}${favorite.ties ? `–${favorite.ties}` : ""}</small></div>
      <div><span>Bête noire</span><strong>${escapeHtml(nemesis.opponent)}</strong><small>${nemesis.wins}–${nemesis.losses}${nemesis.ties ? `–${nemesis.ties}` : ""}</small></div>`;

    table.innerHTML = `<div class="table-wrap h2h-table"><table>
      <thead><tr><th>Adversaire</th><th class="num">Matchs</th><th class="num">V</th><th class="num">D</th><th class="num">N</th><th class="num">PF</th><th class="num">PA</th><th class="num">Diff.</th></tr></thead>
      <tbody>${opponents.map(opponent => `<tr>
        <td class="team-name">${escapeHtml(opponent.opponent)}</td>
        <td class="num">${opponent.games}</td><td class="num h2h-win">${opponent.wins}</td><td class="num">${opponent.losses}</td><td class="num">${opponent.ties}</td>
        <td class="num">${formatPoints(opponent.pointsFor)}</td><td class="num">${formatPoints(opponent.pointsAgainst)}</td>
        <td class="num ${opponent.pointsFor >= opponent.pointsAgainst ? "positive" : "negative"}">${opponent.pointsFor >= opponent.pointsAgainst ? "+" : ""}${formatPoints(opponent.pointsFor - opponent.pointsAgainst)}</td>
      </tr>`).join("")}</tbody>
    </table></div>`;
  }

  managerSelect.addEventListener("change", () => showManager(managerSelect.value));
  playoffSeasonSelect.addEventListener("change", () => showPlayoffSeason(Number(playoffSeasonSelect.value)));
  showManager(managerSelect.value);
  showPlayoffSeason(Number(playoffSeasonSelect.value));
}

async function renderRivalryWeek(data) {
  const [matchupArchive, playoffArchive] = await Promise.all([
    loadYahooMatchups(),
    loadYahooPlayoffs()
  ]);
  const playoffGames = allYahooPlayoffSeasons(data, playoffArchive).flatMap(season =>
    season.games.map(game => ({ ...game, year: season.year })));

  // Rivalry Tracker 2026 & contrôle officiel S8 :
  // - Une rencontre 2026 ne rejoint le bilan all-time qu'une fois publiée avec un score non nul.
  // - Le calendrier S8 Sleeper est lu avant rendu pour placer le statut officiel avant les cartes.
  let liveMeetings = [];
  let week8Status = "unavailable";
  let week8LiveMatchups = [];
  try {
    const league = await loadSleeperResource(`/league/${SLEEPER_LEAGUE_ID}`);
    if (league.status === "pre_draft") {
      week8Status = "pre_draft";
    } else {
      const [nflState, rosters, users, week8Rows] = await Promise.all([
        loadSleeperResource("/state/nfl"),
        loadSleeperResource(`/league/${SLEEPER_LEAGUE_ID}/rosters`),
        loadSleeperResource(`/league/${SLEEPER_LEAGUE_ID}/users`),
        loadSleeperResource(`/league/${SLEEPER_LEAGUE_ID}/matchups/${RIVALRY_WEEK}`).catch(() => null)
      ]);
      const currentWeek = resolveOperationalWeek(nflState);
      const completedWeeks = Array.from({ length: Math.max(0, currentWeek - 1) }, (_, index) => index + 1);
      const weeksOfRows = await Promise.all(completedWeeks.map(async week => ({
        week,
        rows: await loadSleeperResource(`/league/${SLEEPER_LEAGUE_ID}/matchups/${week}`)
      })));
      liveMeetings = buildSleeperSeasonMeetings(weeksOfRows, rosters, users);

      if (Array.isArray(week8Rows)) {
        week8LiveMatchups = buildSleeperWeek(week8Rows, rosters, users);
        week8Status = week8LiveMatchups.length === 6 ? "published" : "incomplete";
      } else {
        week8Status = "unavailable";
      }
    }
  } catch {
    week8Status = "unavailable";
  }

  const rivalries = buildRivalryRecords(matchupArchive, playoffGames, liveMeetings);
  const totalMeetings = rivalries.reduce((total, rivalry) => total + rivalry.games, 0);
  const liveRivalryCount = rivalries.filter(rivalry => rivalry.lastFive.some(game => game.year === 2026)).length;

  const statusModel = buildRivalryStatusModel({
    status: week8Status,
    liveMatchups: week8LiveMatchups,
    proposedRivalries: rivalries,
    week: RIVALRY_WEEK,
    liveRivalryCount
  });
  const cardModels = rivalries.map((rivalry, index) => buildRivalryCardModel(rivalry, index, {
    officialMatchKeys: statusModel.officialMatchKeys
  }));

  const officialGridHtml = statusModel.officialMatchups.length
    ? `<div class="schedule-grid h2-official-grid">${statusModel.officialMatchups.map(matchup => `<article class="schedule-match${matchup.matchesProposal ? " h2-match-hit" : ""}">
        <header class="h2-match-head">
          <span>Match ${String(matchup.index).padStart(2, "0")}</span>
          ${matchup.matchesProposal ? `<em class="h2-match-tag">= Proposition</em>` : ""}
        </header>
        <div><strong>${escapeHtml(matchup.managerA)}</strong><i>VS</i><strong>${escapeHtml(matchup.managerB)}</strong></div>
        ${matchup.hasScore ? `<small>${formatPoints(matchup.pointsA)} — ${formatPoints(matchup.pointsB)}</small>` : `<small>À jouer</small>`}
      </article>`).join("")}</div>`
    : "";

  const cardsHtml = cardModels.map(card => `
    <article class="rivalry-card h2-card">
      <header>
        <span>Affiche ${card.numberLabel}${card.isOfficialWeek8 ? ` · <em class="h2-official-pill">Publié S${RIVALRY_WEEK}</em>` : ""}</span>
        <strong>${escapeHtml(card.title)}</strong>
      </header>
      <div class="rivalry-contenders">
        <div class="rivalry-manager rivalry-manager-a"><small>Manager</small><strong>${escapeHtml(card.managerA)}</strong><span>${card.winsA} victoire${card.winsA > 1 ? "s" : ""}</span></div>
        <div class="rivalry-score"><span>Régulier</span><strong>${card.winsA}<i>—</i>${card.winsB}</strong><small>${card.games} match${card.games > 1 ? "s" : ""}</small></div>
        <div class="rivalry-manager rivalry-manager-b"><small>Manager</small><strong>${escapeHtml(card.managerB)}</strong><span>${card.winsB} victoire${card.winsB > 1 ? "s" : ""}</span></div>
      </div>
      <footer>
        <div><span>Diff. points</span><strong>${escapeHtml(card.pointDiffLabel)}</strong></div>
        <div><span>Série</span><strong>${escapeHtml(card.streakLabel)}</strong></div>
        <div><span>Playoffs (à part)</span><strong>${escapeHtml(card.playoffs.label)}</strong></div>
      </footer>
      <div class="h2-recent">
        <span class="h2-recent-label">5 derniers matchs · vue ${escapeHtml(card.managerA)}</span>
        <ol class="h2-recent-list" aria-label="Cinq derniers résultats de ${escapeHtml(card.managerA)} face à ${escapeHtml(card.managerB)}">
          ${card.recentGames.map(game => `<li class="h2-recent-item${game.isLive2026 ? " is-live" : ""}">
            <b class="h2-res result-${game.cssResult}" aria-label="${game.code === "V" ? "Victoire" : game.code === "D" ? "Défaite" : "Nul"} ${escapeHtml(card.managerA)}">${game.code}</b>
            <span class="h2-recent-date">${escapeHtml(game.dateLabel)}${game.isLive2026 ? " <small>2026</small>" : ""}</span>
            <strong class="h2-recent-score">${escapeHtml(game.scoreLabel)}</strong>
          </li>`).join("")}
        </ol>
      </div>
      <details class="h2-card-note">
        <summary>Contexte du duel</summary>
        <p>${escapeHtml(card.balanceSummary)} ${escapeHtml(card.note)}</p>
      </details>
    </article>`).join("");

  document.getElementById("app").innerHTML = `
    <section class="rivalry-hero"><div class="shell rivalry-hero-grid">
      <div class="rivalry-hero-copy">
        <p class="eyebrow">Adineu Rivalry Week · Semaine ${RIVALRY_WEEK}</p>
        <h1>Toute une histoire.<br><em>Un seul dimanche.</em></h1>
        <p class="lede">Proposition communautaire de six affiches pour la semaine ${RIVALRY_WEEK}. Le statut Sleeper ci-dessous indique en premier ce que le calendrier officiel publie réellement.</p>
        <div class="rivalry-hero-facts"><span>6 affiches proposées</span><span>${totalMeetings} précédents réguliers</span><span>12 managers</span></div>
      </div>
      <aside class="rivalry-week-mark" aria-label="Semaine proposée pour les rivalités">
        <span>Saison régulière</span>
        <strong>08</strong>
        <small>Rivalry Week</small>
      </aside>
    </div></section>

    <section class="section schedule-planner h2-status-section" id="rivalry-official-status"><div class="shell">
      <div class="section-head">
        <div><p class="eyebrow">Statut officiel · Sleeper Semaine ${RIVALRY_WEEK}</p><h2>La proposition face au calendrier réel.</h2></div>
        <p>Le site lit l'API publique Sleeper sans jamais modifier le calendrier. La proposition S${RIVALRY_WEEK} ne devient jamais un résultat ni un calendrier appliqué d'office.</p>
      </div>
      <div class="h2-status-card h2-tone-${statusModel.tone}" aria-live="polite">
        <div class="h2-status-top">
          <span class="h2-status-pill h2-pill-${statusModel.tone}">${escapeHtml(statusModel.badge)}</span>
          <strong class="h2-match-count">${escapeHtml(statusModel.matchCountLabel)}</strong>
        </div>
        <h3>${escapeHtml(statusModel.title)}</h3>
        <p class="h2-status-synth">${escapeHtml(statusModel.synthesis)}</p>
        <div class="h2-status-foot">
          <span>${escapeHtml(statusModel.trackerNote)}</span>
          <a class="source-link" href="/matchups/">Voir le Game Center ↗</a>
        </div>
      </div>
      ${officialGridHtml}
    </div></section>

    <section class="section rivalry-slate" id="rivalry-cards"><div class="shell">
      <div class="section-head">
        <div><p class="eyebrow">La carte proposée · 12 managers</p><h2>Les six affiches historiques.</h2></div>
        <p>Ordre alphabétique par duo (sans classement). Saison régulière et playoffs restent séparés ; date et score des 5 derniers matchs sont lisibles directement.</p>
      </div>
      <div class="rivalry-grid">${cardsHtml}</div>
      <p class="note"><strong>Périmètre :</strong> les bilans couvrent la saison régulière — Yahoo 2019–2025, et Sleeper 2026 dès qu'un vrai matchup entre les deux managers a été publié avec un score non nul. Aucun résultat n'est jamais deviné ni projeté à l'avance.</p>
    </div></section>

    <section class="section rivalry-method"><div class="shell">
      <details class="method-note h2-method-fold">
        <summary>Méthode de sélection, critères pondérés et mise en place sur Sleeper</summary>
        <div class="h2-method-body">
          <p class="h2-method-intro">La fréquence seule favorise parfois un duel à sens unique. Cette proposition équilibre l'histoire, la compétitivité et les matchs qui comptaient vraiment.</p>
          <div class="rivalry-criteria">${RIVALRY_CRITERIA.map((criterion, index) => `<article><span>0${index + 1} · ${escapeHtml(criterion.label)}</span><strong>${criterion.weight}%</strong><p>${escapeHtml(criterion.detail)}</p></article>`).join("")}</div>
          <div class="rivalry-schedule">
            <div><p class="eyebrow">Si le groupe valide</p><h3>La semaine ${RIVALRY_WEEK} peut devenir officielle.</h3></div>
            <ol><li>Valider le principe avec les membres.</li><li>Ouvrir <strong>Edit Schedule Matchups</strong> après la draft.</li><li>Reporter les six affiches proposées.</li></ol>
            <a class="source-link" href="https://support.sleeper.com/en/articles/1955931-can-i-randomize-my-league-s-schedule" target="_blank" rel="noreferrer">Guide officiel Sleeper ↗</a>
          </div>
          <p class="note"><strong>Équité :</strong> si elle est adoptée, la Rivalry Week remplace une semaine normale ; elle ne crée pas un match supplémentaire.</p>
        </div>
      </details>
    </div></section>`;
}

function buildFranchiseRecords(data, matchupArchive, playoffArchive) {
  const regularByManager = new Map(aggregateHeadToHead(matchupArchive).leaderboard
    .map(record => [record.manager, record]));
  const records = new Map(data.managerHistory.map(profile => {
    const seasons = Object.entries(profile.seasons).map(([year, teamName]) => {
      const season = data.seasons.find(item => item.year === Number(year));
      const team = season.teams.find(item => normalizeTeamName(item.team) === normalizeTeamName(teamName));
      return { ...team, year: Number(year), team: teamName };
    }).sort((a, b) => a.year - b.year);
    const aliases = [...new Map(seasons.map(season => [normalizeTeamName(season.team), season.team])).values()];
    const regular = regularByManager.get(profile.manager) || {
      games: 0, wins: 0, losses: 0, ties: 0, pointsFor: 0, pointsAgainst: 0, winRate: 0
    };
    return [profile.manager, {
      manager: profile.manager,
      seasons,
      aliases,
      firstYear: seasons[0].year,
      lastYear: seasons.at(-1).year,
      latestTeam: seasons.at(-1).team,
      seasonCount: seasons.length,
      bestFinish: Math.min(...seasons.map(season => season.rank)),
      podiums: seasons.filter(season => season.rank <= 3).length,
      regular,
      playoffs: { games: 0, wins: 0, losses: 0, pointsFor: 0, pointsAgainst: 0, finals: 0, titles: 0 }
    }];
  }));

  for (const season of allYahooPlayoffSeasons(data, playoffArchive)) {
    for (const game of season.games) {
      for (const [side, opponent, won] of [[game.winner, game.loser, true], [game.loser, game.winner, false]]) {
        const franchise = records.get(side.manager);
        franchise.playoffs.games += 1;
        franchise.playoffs.pointsFor += side.points;
        franchise.playoffs.pointsAgainst += opponent.points;
        if (won) franchise.playoffs.wins += 1;
        else franchise.playoffs.losses += 1;
        if (game.round === "final") {
          franchise.playoffs.finals += 1;
          if (won) franchise.playoffs.titles += 1;
        }
      }
    }
  }

  return [...records.values()].sort((a, b) =>
    b.regular.wins - a.regular.wins
    || b.regular.winRate - a.regular.winRate
    || b.playoffs.wins - a.playoffs.wins
    || a.manager.localeCompare(b.manager, "fr"));
}

async function renderFranchises(data) {
  const [matchupArchive, playoffArchive] = await Promise.all([
    loadYahooMatchups(),
    loadYahooPlayoffs()
  ]);
  const franchises = buildFranchiseRecords(data, matchupArchive, playoffArchive);
  const maxRegularWins = Math.max(...franchises.map(franchise => franchise.regular.wins));
  const regularWinsLeaders = franchises.filter(franchise => franchise.regular.wins === maxRegularWins);
  const regularWinsLeader = regularWinsLeaders[0];
  const playoffWinsLeader = [...franchises].sort((a, b) => b.playoffs.wins - a.playoffs.wins || a.playoffs.losses - b.playoffs.losses)[0];
  const maxTitles = Math.max(...franchises.map(franchise => franchise.playoffs.titles));
  const titleLeaders = franchises.filter(franchise => franchise.playoffs.titles === maxTitles);
  const maxSeasons = Math.max(...franchises.map(franchise => franchise.seasonCount));
  const ironManagers = franchises.filter(franchise => franchise.seasonCount === maxSeasons);
  const initialManager = new URLSearchParams(window.location.search).get("manager");
  const defaultManager = franchises.some(franchise => franchise.manager === initialManager)
    ? initialManager
    : regularWinsLeader.manager;

  document.getElementById("app").innerHTML = `${pageHero("Franchises", "Un manager. <em>Mille maillots.</em>", "Les noms d'équipe changent, la personne reste. Ces fiches réunissent chaque parcours Yahoo sans inventer d'identité entre deux franchises.", { label: "Golden records", value: franchises.length, note: "Managers · 88 participations" })}
    <section class="section franchise-leaders"><div class="shell">
      <div class="section-head"><div><p class="eyebrow">Le tableau d'honneur</p><h2>Les patrons du volume.</h2></div><p>Records cumulés sur la saison régulière et le tableau principal des playoffs, conservés comme deux contextes distincts.</p></div>
      <div class="record-grid h2h-records">
        <article class="record"><span class="record-label">Noyau historique</span><strong>${ironManagers.length} managers</strong><span>${maxSeasons} saisons chacun · 2019—2025</span></article>
        <article class="record"><span class="record-label">Victoires régulières</span><strong>${regularWinsLeaders.map(item => escapeHtml(item.manager)).join(" · ")}</strong><span>${maxRegularWins} victoires chacun</span></article>
        <article class="record"><span class="record-label">Victoires playoffs</span><strong>${escapeHtml(playoffWinsLeader.manager)}</strong><span>${playoffWinsLeader.playoffs.wins} victoires</span></article>
        <article class="record"><span class="record-label">Plus de titres</span><strong>${titleLeaders.map(item => escapeHtml(item.manager)).join(" · ")}</strong><span>${maxTitles} titres chacun</span></article>
      </div>
    </div></section>

    <section class="section franchise-dossier-section"><div class="shell">
      <div class="section-head"><div><p class="eyebrow">Carte d'identité</p><h2>Ouvre le dossier.</h2></div><p>Choisis un manager pour suivre ses équipes, ses classements et ses bilans sur les sept saisons Yahoo.</p></div>
      <div class="franchise-board">
        <aside class="franchise-control">
          <label for="franchise-manager">Manager
            <select id="franchise-manager">${[...franchises].sort((a, b) => a.manager.localeCompare(b.manager, "fr")).map(franchise => `<option value="${escapeHtml(franchise.manager)}"${franchise.manager === defaultManager ? " selected" : ""}>${escapeHtml(franchise.manager)}</option>`).join("")}</select>
          </label>
          <p>Une franchise correspond ici à un manager confirmé, pas à un nom d'équipe.</p>
        </aside>
        <div id="franchise-profile" class="franchise-profile" aria-live="polite"></div>
      </div>
      <div id="franchise-season-cards" class="franchise-season-grid"></div>
    </div></section>

    <section class="section"><div class="shell">
      <div class="section-head"><div><p class="eyebrow">Saison régulière</p><h2>Le registre all-time.</h2></div><p>Trié par victoires de saison régulière. Les titres ne servent pas à fabriquer un power ranking implicite.</p></div>
      <div class="table-wrap franchise-table" data-card-table><table>
        <thead><tr><th>Manager</th><th class="num">Saisons</th><th class="num">V</th><th class="num">D</th><th class="num">N</th><th class="num">Taux</th><th class="num">PF</th><th class="num">Playoffs</th><th class="num">Finales</th><th class="num">Titres</th></tr></thead>
        <tbody>${franchises.map(franchise => `<tr>
          <td class="team-name">${escapeHtml(franchise.manager)}</td><td class="num">${franchise.seasonCount}</td>
          <td class="num h2h-win">${franchise.regular.wins}</td><td class="num">${franchise.regular.losses}</td><td class="num">${franchise.regular.ties}</td>
          <td class="num">${formatPoints(franchise.regular.winRate * 100, 1)} %</td><td class="num">${formatPoints(franchise.regular.pointsFor)}</td>
          <td class="num">${franchise.playoffs.wins}—${franchise.playoffs.losses}</td><td class="num">${franchise.playoffs.finals}</td><td class="num franchise-title-count">${franchise.playoffs.titles}</td>
        </tr>`).join("")}</tbody>
      </table></div>
      <p class="note"><strong>Lecture :</strong> les 609 matchs réguliers déterminent V/D/N, taux et PF. Les 52 matchs de postseason déterminent le bilan playoffs, les finales et les titres.</p>
    </div></section>`;

  const managerSelect = document.getElementById("franchise-manager");
  const profile = document.getElementById("franchise-profile");
  const seasonCards = document.getElementById("franchise-season-cards");

  function showFranchise(manager) {
    const franchise = franchises.find(item => item.manager === manager);
    const number = String(franchises.findIndex(item => item.manager === manager) + 1).padStart(2, "0");
    const aliasLabel = franchise.aliases.length === 1 ? "Identité d'équipe" : "Identités d'équipe";
    profile.innerHTML = `<div class="franchise-profile-head">
        <div><span class="franchise-kicker">Depuis ${franchise.firstYear} · ${franchise.seasonCount} saison${franchise.seasonCount > 1 ? "s" : ""}</span><h3>${escapeHtml(franchise.manager)}</h3><p>Dernière équipe Yahoo · ${escapeHtml(franchise.latestTeam)}</p></div>
        <span class="franchise-number" aria-hidden="true">${number}</span>
      </div>
      <div class="franchise-aliases"><span>${aliasLabel}</span><div>${franchise.aliases.map(alias => `<small>${escapeHtml(alias)}</small>`).join("")}</div></div>
      <div class="franchise-metrics">
        <div><span>Saison régulière</span><strong>${franchise.regular.wins}—${franchise.regular.losses}${franchise.regular.ties ? `—${franchise.regular.ties}` : ""}</strong><small>${formatPoints(franchise.regular.winRate * 100, 1)} %</small></div>
        <div><span>Points marqués</span><strong>${formatPoints(franchise.regular.pointsFor, 0)}</strong><small>${formatPoints(franchise.regular.pointsAgainst, 0)} encaissés</small></div>
        <div><span>Playoffs</span><strong>${franchise.playoffs.wins}—${franchise.playoffs.losses}</strong><small>${franchise.playoffs.finals} ${franchise.playoffs.finals === 1 ? "finale" : "finales"}</small></div>
        <div><span>Palmarès</span><strong>${franchise.playoffs.titles}</strong><small>${franchise.playoffs.titles === 1 ? "titre" : "titres"} · ${franchise.podiums} ${franchise.podiums === 1 ? "podium" : "podiums"}</small></div>
      </div>`;

    seasonCards.innerHTML = [...franchise.seasons].reverse().map(season => `<article class="franchise-season${season.rank === 1 ? " champion" : ""}">
      <div><span>${season.year}</span><strong>#${season.rank}</strong></div>
      <h3>${escapeHtml(season.team)}</h3>
      <p>${season.wins}—${season.losses}${season.ties ? `—${season.ties}` : ""} · ${formatPoints(season.pf)} PF</p>
      ${season.rank <= 3 ? `<small>${season.rank === 1 ? "Champion" : season.rank === 2 ? "Finaliste" : "3e place"}</small>` : ""}
    </article>`).join("");
    window.history.replaceState(null, "", `${window.location.pathname}?manager=${encodeURIComponent(manager)}`);
  }

  managerSelect.addEventListener("change", () => showFranchise(managerSelect.value));
  showFranchise(managerSelect.value);
  enhanceResponsiveTables(document.getElementById("app"));
}

function sleeperStatusLabel(status) {
  return ({
    pre_draft: "Pré-draft",
    drafting: "Draft en cours",
    in_season: "Saison en cours",
    complete: "Terminée"
  })[status] || status || "À confirmer";
}

function formatDraftDate(timestamp) {
  if (!Number.isFinite(Number(timestamp))) return "À programmer";
  const formatted = new Intl.DateTimeFormat("fr-FR", {
    timeZone: "Europe/Paris",
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit"
  }).format(new Date(Number(timestamp)));
  return formatted.charAt(0).toUpperCase() + formatted.slice(1).replace(" à ", " · ");
}

/**
 * Playoff Probabilities data pipeline (docs/prd-playoff-probabilities.md). Builds everything
 * playoff-probabilities.js's pure simulatePlayoffProbabilities() needs: the remaining schedule
 * (Sleeper publishes matchup_id pairings for future weeks already), each team's current lineup
 * held fixed across all remaining weeks (nobody can predict other managers' future lineup
 * changes — an explicit, stated assumption), and a 3-tier per-player projection fallback (direct
 * weekly projection -> this player's own season-average actual score -> position replacement
 * level) so a missing projection never becomes a silent zero.
 */
async function loadSleeperProjections(week) {
  const positions = ["QB", "RB", "WR", "TE", "K", "DEF"];
  const query = positions.map(position => `position[]=${position}`).join("&");
  const response = await fetch(`https://api.sleeper.app/projections/nfl/${CURRENT_SEASON}/${week}?season_type=regular&${query}`, { cache: "no-store" });
  if (!response.ok) throw new Error(`Projections Sleeper HTTP ${response.status}`);
  const rows = await response.json();
  const byPlayerId = new Map();
  for (const row of rows) byPlayerId.set(String(row.player_id), row.stats || null);
  return byPlayerId;
}

async function loadPlayerCatalogPositions() {
  const response = await fetch("/data/players-catalog.json", { cache: "no-store" });
  if (!response.ok) throw new Error(`Catalogue joueurs HTTP ${response.status}`);
  const catalog = await response.json();
  const positionById = new Map();
  for (const player of catalog.players || []) positionById.set(String(player.sleeperId), player.position);
  return positionById;
}

async function buildPlayoffProbabilityContext(currentWeek, matchupRows = [], expectedManagers = []) {
  return buildSharedPlayoffContext(currentWeek, matchupRows, expectedManagers, {
    loadResource: loadSleeperResource, loadProjections: loadSleeperProjections,
    loadPositions: loadPlayerCatalogPositions, leagueId: SLEEPER_LEAGUE_ID
  });
}

/** Playoff odds shared by Power Rankings and Standings: same gate (only once Power Rankings is
 * ready), fixed seed so the same data always reproduces the same numbers, and an independent
 * failure path that never blocks the rest of the page (docs/prd-playoff-probabilities.md). */
async function computeLivePlayoffOdds(matchupRows, { ready, currentWeek, expectedManagers }) {
  let playoffProbabilities = null;
  let playoffProbabilitiesNote = "Le Power Ranking doit d'abord se déverrouiller.";
  if (ready) {
    if (currentWeek != null && currentWeek > GENERAL_SETTINGS_2026.regularSeasonWeeks) {
      playoffProbabilitiesNote = "Saison régulière terminée — plus rien à simuler.";
    } else {
      try {
        const context = await buildPlayoffProbabilityContext(currentWeek, matchupRows, expectedManagers);
        if (context) {
          playoffProbabilities = simulatePlayoffProbabilities(matchupRows, {
            currentWeek,
            expectedManagers,
            playoffSpots: GENERAL_SETTINGS_2026.playoffTeams,
            remainingWeeks: context.remainingWeeks,
            schedule: context.schedule,
            teamProjectionsByWeek: context.teamProjectionsByWeek,
            teamStrengthSd: context.teamStrengthSd,
            nearWeeks: NEAR_WEEKS,
            farWeekShrink: FAR_WEEK_SHRINK,
            simulations: DEFAULT_SIMULATIONS,
            seed: 1,
            modelDate: new Date().toISOString()
          });
        } else {
          playoffProbabilitiesNote = "Saison régulière terminée — plus rien à simuler.";
        }
      } catch {
        playoffProbabilitiesNote = "Estimation indisponible pour le moment — réessayez plus tard.";
      }
    }
  }
  return { playoffProbabilities, playoffProbabilitiesNote };
}

async function renderPowerRankings() {
  document.getElementById("app").innerHTML = `${pageHero("Power Rankings · 2026", "Mesurer le <em>momentum.</em>", "Trois lectures séparées : indice de force (0–100), situation arithmétique au seuil de la 8e place et qualification simulée (0–100 %).", { label: "Publication", value: "…", note: "Synchronisation Sleeper" })}
    <section class="section"><div class="shell">${tableSkeleton(8)}</div></section>`;
  const [league, nflState, standings, matchupRows, syncedAt] = await Promise.all([
    loadSleeperResource(`/league/${SLEEPER_LEAGUE_ID}`),
    loadSleeperResource("/state/nfl"),
    loadLiveStandings(),
    loadSleeperMatchups(),
    loadSeasonSyncedAt()
  ]);
  const draft = league.draft_id
    ? await loadSleeperResource(`/draft/${league.draft_id}`)
    : null;
  const expectedManagers = [...new Set(standings.map(row => row.owner_name).filter(Boolean))];
  const currentWeek = league.status === "in_season" && nflState.season_type === "regular"
    ? Number(nflState.week)
    : null;
  const result = calculatePowerRankings(matchupRows, { currentWeek, expectedManagers });
  const playoffRace = calculatePlayoffRace(matchupRows, { currentWeek, expectedManagers });

  // Playoff Probabilities: same gate as Power Rankings above (only attempted once result.ready),
  // then degrades independently on any fetch failure — never blocks the rest of the page.
  const { playoffProbabilities, playoffProbabilitiesNote } = await computeLivePlayoffOdds(matchupRows, { ready: result.ready, currentWeek, expectedManagers });

  const leagueStatus = sleeperStatusLabel(league.status);
  const draftDate = formatDraftDate(draft?.start_time);
  const teamCount = Number(league.total_rosters) || standings.length;
  const draftFormat = draft?.type === "snake" ? "Serpent" : draft?.type || "À confirmer";
  const draftRounds = Number(draft?.settings?.rounds) || 0;
  const pickTimer = Number(draft?.settings?.pick_timer) || 0;
  const progress = Math.min(result.completedWeekCount / MINIMUM_COMPLETED_WEEKS, 1) * 100;
  const latestWeek = result.completedWeeks.at(-1);

  const teamByManager = new Map((result.rankings || []).map(row => [row.manager, row.team]));
  const powerModel = buildPowerSectionModel(result);
  const raceModel = buildRaceSectionModel(playoffRace);
  const probModel = buildProbabilitySectionModel(playoffProbabilities, teamByManager);
  const savedTeam = loadSavedTeam();
  const savedManagerKey = standings.find(row => matchesSavedTeam({ teamName: row.team_name, account: row.owner_name }, savedTeam))?.owner_name || null;
  const synthesis = buildPowerSynthesis({ powerModel, raceModel, probModel, focusManagerKey: savedManagerKey });

  const rankingContent = powerModel.ready ? `
    <div class="power-podium">${result.rankings.slice(0, 3).map((row, index) => {
      const hasScore = row.powerScore !== null && row.powerScore !== undefined && Number.isFinite(Number(row.powerScore));
      return `<article>
      <span>#${row.rank} · ${index === 0 ? "Leader" : "Challenger"}</span>
      <strong>${escapeHtml(managerLabel(describeIdentity({ account: row.manager })))}</strong>
      <small>${storedTeamCell(row.manager, row.team)} · ${hasScore ? `${formatPoints(row.powerScore, 1)} / 100` : "n/d"}</small>
    </article>`;
    }).join("")}</div>
    <div class="e2-chart-shell" role="region" aria-label="Barres comparatives Indice Power Adineu sur 0 à 100">
      <div class="e2-scale-head">
        <span>Unité : indice Power Adineu (0–100 · S1 à S${latestWeek} · source Sleeper)</span>
        <span class="e2-scale-ticks" aria-hidden="true"><b>0</b><b>50</b><b>100</b></span>
      </div>
      <ol class="e2-bar-list">${powerModel.rows.map(row => `
        <li class="e2-bar-row${row.managerKey === savedManagerKey ? " is-mine" : ""}">
          <div class="e2-bar-meta">
            <span class="rank">#${row.rank}</span>
            <div class="e2-bar-name"><strong>${escapeHtml(row.team)}</strong><small>${escapeHtml(row.manager)} · ${escapeHtml(row.record)} · ${formatPoints(row.ppg, 1)} PPG · marge 3 sem. ${escapeHtml(row.recentMarginLabel)}</small></div>
            <b class="e2-bar-value">${escapeHtml(row.powerScoreLabel)}</b>
          </div>
          ${row.barPct !== null ? `<div class="e2-track" aria-hidden="true"><span class="e2-fill e2-fill-power" style="width:${row.barPct.toFixed(1)}%"></span></div>` : ""}
        </li>`).join("")}</ol>
    </div>
    <details class="method-note e2-table-fold">
      <summary>Voir le tableau complet de l’Indice Power (bilan, PPG, marge 3 sem.)</summary>
      <div class="table-wrap power-table" data-card-table><table>
        <thead><tr><th>Rang</th><th>Manager</th><th>Équipe</th><th class="num">Power /100</th><th class="num">Bilan</th><th class="num">PPG</th><th class="num">Marge 3 sem.</th></tr></thead>
        <tbody>${result.rankings.map(row => {
          const hasScore = row.powerScore !== null && row.powerScore !== undefined && Number.isFinite(Number(row.powerScore));
          return `<tr${row.manager === savedManagerKey ? ' class="is-mine"' : ""}>
          <td class="rank">#${row.rank}</td><td class="team-name">${storedManagerCell(row.manager, row.team)}</td><td>${storedTeamCell(row.manager, row.team)}</td>
          <td class="num power-score">${hasScore ? formatPoints(row.powerScore, 1) : "n/d"}</td>
          <td class="num">${row.wins}—${row.losses}${row.ties ? `—${row.ties}` : ""}</td>
          <td class="num">${formatPoints(row.pointsPerGame, 1)}</td>
          <td class="num ${row.recentMargin >= 0 ? "positive" : "negative"}">${row.recentMargin >= 0 ? "+" : ""}${formatPoints(row.recentMargin, 1)}</td>
        </tr>`;
        }).join("")}</tbody>
      </table></div>
    </details>
    <p class="note"><strong>Données arrêtées :</strong> semaine ${latestWeek}. La semaine live et les playoffs sont exclus du calcul.</p>` : `
    <div class="power-gate" aria-live="polite">
      <div class="power-lock" aria-hidden="true"><span></span><strong>${result.reason === "insufficient_weeks" ? `${result.completedWeekCount}/${MINIMUM_COMPLETED_WEEKS}` : "!"}</strong></div>
      <div class="power-gate-copy">
        <p class="eyebrow">Classement verrouillé</p>
        <h2>${result.reason === "insufficient_weeks" ? "Le terrain n’a pas encore parlé." : "Résultats à confirmer."}</h2>
        <p>${result.reason === "score_completion_unverified" ? "Une semaine entièrement à zéro est présente dans la source. Synchronisation des scores à vérifier : aucune égalité, aucun classement ne sont déduits de ces valeurs." : result.reason === "incomplete_coverage" ? "La couverture des résultats est incomplète ou contient des doublons. Le classement attend des résultats complets pour chaque équipe et chaque semaine." : `Le premier Power Ranking sera publié automatiquement après deux semaines régulières complètes pour les ${teamCount} équipes. Aucun classement pré-draft ne sera inventé.`}</p>
        <div class="power-progress" aria-label="${result.completedWeekCount} semaine complète sur ${MINIMUM_COMPLETED_WEEKS}"><span style="width:${progress}%"></span></div>
        <small>${result.teamsReady}/${teamCount} équipes ont actuellement le minimum de résultats requis.</small>
      </div>
    </div>`;

  const raceContent = raceModel.ready ? `
    <div class="e2-race-shell" role="region" aria-label="Situation arithmétique au seuil de la 8e place">
      <div class="e2-scale-head">
        <span>Unité : victoires puis PF · écart en matchs à la ${raceModel.playoffSpots}e place (sans simulation)</span>
      </div>
      <ol class="e2-race-list">${raceModel.rows.map((row, index) => {
        const cutline = index === raceModel.playoffSpots
          ? `<li class="e2-race-cutline" aria-hidden="true"><span>Seuil de la ${raceModel.playoffSpots}e place · Top ${raceModel.playoffSpots} dans les huit aujourd’hui</span></li>`
          : "";
        return `${cutline}<li class="e2-race-row${row.inPlayoffs ? " is-in" : " is-out"}${row.managerKey === savedManagerKey ? " is-mine" : ""}">
          <span class="rank">#${row.seed}</span>
          <div class="e2-race-team"><strong>${escapeHtml(row.team)}</strong><small>${escapeHtml(row.manager)} · ${escapeHtml(row.record)} · ${formatPoints(row.pointsFor, 1)} PF</small></div>
          <span class="e2-race-gap ${row.gamesBack <= 0 ? "positive" : "negative"}">${escapeHtml(row.gamesBackLabel)}</span>
          <span class="dash-badge ${row.inPlayoffs ? "dash-badge-grass" : "dash-badge-gold"}">${escapeHtml(row.statusLabel)}</span>
        </li>`;
      }).join("")}</ol>
    </div>
    <details class="method-note e2-table-fold">
      <summary>Voir le tableau arithmétique complet (${raceModel.teamCount} équipes)</summary>
      <div class="table-wrap power-table" data-card-table><table>
        <thead><tr><th>Seed</th><th>Manager</th><th>Équipe</th><th class="num">Bilan</th><th class="num">PF</th><th class="num">Écart</th><th>Situation</th></tr></thead>
        <tbody>${raceModel.rows.map(row => `<tr${row.managerKey === savedManagerKey ? ' class="is-mine"' : ""}>
          <td class="rank">#${row.seed}</td><td class="team-name">${escapeHtml(row.manager)}</td><td>${escapeHtml(row.team)}</td>
          <td class="num">${escapeHtml(row.record)}</td>
          <td class="num">${formatPoints(row.pointsFor, 1)}</td>
          <td class="num ${row.gamesBack <= 0 ? "positive" : "negative"}">${row.gamesBack <= 0 ? "—" : formatPoints(row.gamesBack, row.gamesBack % 1 === 0 ? 0 : 1)}</td>
          <td class="${row.inPlayoffs ? "positive" : "negative"}">${escapeHtml(row.statusLabel)}</td>
        </tr>`).join("")}</tbody>
      </table></div>
    </details>
    <p class="note"><strong>${raceModel.playoffSpots} places</strong> sur ${raceModel.teamCount} équipes. Lecture purement arithmétique sur les semaines terminées — ne prédit pas les résultats restants.</p>`
    : `<p class="note">La situation au seuil de la 8e place se déverrouille en même temps que l’Indice Power, une fois deux semaines régulières complètes disponibles pour les ${teamCount} équipes.</p>`;

  const probContent = probModel.ready ? `
    <div class="e2-chart-shell" role="region" aria-label="Probabilités de qualification simulées Adineu sur 0 à 100 pour cent">
      <div class="e2-scale-head">
        <span>Unité : % estimés de finir Top ${GENERAL_SETTINGS_2026.playoffTeams} · horizon S${GENERAL_SETTINGS_2026.regularSeasonWeeks} · ${probModel.simulations.toLocaleString("fr-FR")} simulations Adineu (pas Sleeper)</span>
        <span class="e2-scale-ticks" aria-hidden="true"><b>0 %</b><b>50 %</b><b>100 %</b></span>
      </div>
      <ol class="e2-bar-list">${probModel.rows.map(row => `
        <li class="e2-bar-row${row.managerKey === savedManagerKey ? " is-mine" : ""}">
          <div class="e2-bar-meta">
            <div class="e2-bar-name"><strong>${escapeHtml(row.team)}</strong><small>${escapeHtml(row.manager)} · actuel ${escapeHtml(row.currentRecord)} · projeté S${GENERAL_SETTINGS_2026.regularSeasonWeeks} : ${escapeHtml(row.projectedLabel)}${row.coveragePct != null ? ` · couv. ${row.coveragePct} %` : ""}</small></div>
            <b class="e2-bar-value${row.probabilityPct === null ? "" : row.probabilityPct >= 50 ? " positive" : " negative"}">${escapeHtml(row.probabilityLabel)}</b>
          </div>
          ${row.probabilityPct !== null ? `<div class="e2-track e2-track-prob" aria-hidden="true"><span class="e2-fill ${row.probabilityPct >= 50 ? "e2-fill-prob-high" : "e2-fill-prob-low"}" style="width:${row.probabilityPct}%"></span></div>` : ""}
        </li>`).join("")}</ol>
    </div>
    <details class="method-note e2-table-fold">
      <summary>Voir le tableau complet de la simulation (bilan projeté, couverture directe)</summary>
      <div class="table-wrap power-table" data-card-table><table>
        <thead><tr><th>Manager</th><th>Équipe</th><th class="num">Bilan actuel</th><th class="num">Probabilité</th><th class="num">Bilan projeté · S14</th><th class="num">Couverture directe</th></tr></thead>
        <tbody>${playoffProbabilities.probabilities.map(row => {
          const teamName = teamByManager.get(row.manager) ?? null;
          const hasProb = row.probability !== null && row.probability !== undefined && Number.isFinite(Number(row.probability));
          return `<tr${row.manager === savedManagerKey ? ' class="is-mine"' : ""}>
            <td class="team-name">${storedManagerCell(row.manager, teamName)}</td><td>${storedTeamCell(row.manager, teamName)}</td>
            <td class="num">${row.currentRecord.wins}–${row.currentRecord.losses}${row.currentRecord.ties ? `–${row.currentRecord.ties}` : ""}</td>
            <td class="num${hasProb ? (Number(row.probability) >= 0.5 ? " positive" : " negative") : ""}">${hasProb ? `${Math.round(Number(row.probability) * 100)} %` : "n/d"}</td>
            <td class="num">${formatProjectedRecord(row.projectedRecord)}</td>
            <td class="num">${row.coveragePct != null ? `${row.coveragePct}%` : "—"}</td>
          </tr>`;
        }).join("")}</tbody>
      </table></div>
    </details>
    <p class="note">Bilan projeté = moyenne V–D (–N si nécessaire) sur ${playoffProbabilities.simulations.toLocaleString("fr-FR")} simulations seedées (seed ${playoffProbabilities.seed}, date modèle ${new Date(playoffProbabilities.modelDate).toLocaleDateString("fr-FR")}). Écart-type force d’équipe ${playoffProbabilities.teamStrengthSd} pts, réduction ${Math.round(playoffProbabilities.farWeekShrink * 100)} % au-delà de ${playoffProbabilities.nearWeeks} semaines. <strong>Estimation Adineu, distincte de l’Indice Power et jamais une donnée officielle Sleeper.</strong></p>`
    : `<p class="note">${escapeHtml(playoffProbabilitiesNote)}</p>`;

  document.getElementById("app").innerHTML = `${pageHero("Power Rankings · 2026", "Mesurer le <em>momentum.</em>", "Trois questions séparées : la force mesurée (0–100), la situation arithmétique au seuil de la 8e place, et la simulation de fin de saison.", { label: "Publication", value: result.ready ? `S${latestWeek}` : (result.reason === "insufficient_weeks" ? `${result.completedWeekCount}/2` : "En attente"), note: result.ready ? "Mise à jour automatique" : result.reason === "insufficient_weeks" ? "2 semaines complètes requises" : "Couverture des scores à vérifier" })}
    <section class="section e2-synth-section"><div class="shell">
      <div class="e2-synthesis">
        <div>
          <span class="eyebrow">Synthèse · 3 lectures distinctes</span>
          <p>${escapeHtml(synthesis.text)}</p>
        </div>
        <div class="e2-synth-actions">
          ${synthesis.focusManagerKey ? `<a class="dash-pill dash-pill-primary" href="/teams/?team=${encodeURIComponent(synthesis.focusManagerKey)}">Calendrier & dossier →</a>` : ""}
          <a class="dash-pill" href="#power-method">Méthode 45/35/20 ↓</a>
        </div>
      </div>
    </div></section>

    <section class="section power-ranking-section" id="power-index"><div class="shell">
      <div class="section-head"><div><p class="eyebrow">01 · Indice de force (0–100)</p><h2>Indice Power Adineu.</h2></div><p>Percentiles pondérés (45 % taux de victoire, 35 % PPG, 20 % marge sur 3 semaines). Ne mesure pas une probabilité de qualification.</p></div>
      ${syncFreshness(syncedAt)}
      ${rankingContent}
    </div></section>

    <section class="section power-ranking-section" id="playoff-threshold"><div class="shell">
      <div class="section-head"><div><p class="eyebrow">02 · Arithmétique pure</p><h2>Situation actuelle au seuil de la 8e place.</h2></div><p>Victoires puis points marqués uniquement. « Dans les huit aujourd’hui » constate le rang actuel sans supposer une qualification acquise.</p></div>
      ${raceContent}
    </div></section>

    <section class="section power-ranking-section" id="playoff-simulation"><div class="shell">
      <div class="section-head"><div><p class="eyebrow">03 · Estimation Adineu (0–100 %)</p><h2>Qualification simulée.</h2></div><p>Simulation Monte Carlo du calendrier restant (projections joueurs rescorées aux règles Adineu). Échelle propre, séparée de l’Indice Power.</p></div>
      ${probContent}
    </div></section>

    <section class="section" id="power-method"><div class="shell">
      <div class="section-head"><div><p class="eyebrow">Méthode publique</p><h2>Comment l’Indice Power est calculé.</h2></div><p>Chaque métrique est convertie en percentile parmi les 12 équipes, puis pondérée.</p></div>
      <div class="power-formula-grid">
        <article class="power-formula"><span>01 · Résultats</span><strong>${Math.round(POWER_WEIGHTS.winRate * 100)}%</strong><h3>Taux de victoire</h3><p>Une égalité compte comme une demi-victoire.</p></article>
        <article class="power-formula"><span>02 · Production</span><strong>${Math.round(POWER_WEIGHTS.pointsPerGame * 100)}%</strong><h3>Points par match</h3><p>La force offensive sur toutes les semaines terminées.</p></article>
        <article class="power-formula"><span>03 · Forme</span><strong>${Math.round(POWER_WEIGHTS.recentMargin * 100)}%</strong><h3>Marge récente</h3><p>Le différentiel moyen sur les trois dernières semaines complètes.</p></article>
      </div>
      <p class="note"><strong>Garde-fous :</strong> saison régulière uniquement, semaine en cours exclue, couverture complète des équipes obligatoire. Le score va de 0 à 100 et ne remplace pas le classement officiel.</p>
    </div></section>

    <section class="section power-command"><div class="shell">
      <div class="section-head"><div><p class="eyebrow">Contexte ligue · Sleeper</p><h2>Format & Draft 2026.</h2></div><a class="source-link" href="https://sleeper.com/leagues/${SLEEPER_LEAGUE_ID}" target="_blank" rel="noreferrer">Ouvrir la ligue Sleeper ↗</a></div>
      <div class="power-status-grid">
        <article class="power-status power-status-primary"><span>Saison 2026</span><strong>${escapeHtml(leagueStatus)}</strong><small>${teamCount} équipes confirmées</small></article>
        <article class="power-status"><span>Draft</span><strong>${escapeHtml(draftDate)}</strong><small>${escapeHtml(sleeperStatusLabel(draft?.status))}</small></article>
        <article class="power-status"><span>Format</span><strong>${escapeHtml(draftFormat)} · ${draftRounds || "—"}</strong><small>${draftRounds ? `${draftRounds} tours` : "Tours à confirmer"}${pickTimer ? ` · ${pickTimer} s par choix` : ""}</small></article>
      </div>
    </div></section>`;
  enhanceResponsiveTables(document.getElementById("app"));
}

async function start() {
  const app = document.getElementById("app");
  try {
    if (page === "sos") { await renderSosExplorer(app); return; }
    if (page === "power-rankings") {
      await renderPowerRankings();
      return;
    }
    if (page === "trades") {
      await renderTradesPage(app);
      return;
    }
    if (page === "matchups") {
      await renderMatchupsHub(app, {
        renderArchive: async container => renderMatchupArchives(await loadHistory(), container)
      });
      return;
    }
    if (page === "teams") {
      await renderTeamsHub(app);
      return;
    }
    const data = await loadHistory();
    if (page === "home") await renderHome(data);
    if (page === "standings") await renderStandings(data);
    if (page === "history") renderHistory(data);
    if (page === "hall-of-fame") await renderHallOfFame(data);
    if (page === "rivalry-week") await renderRivalryWeek(data);
    if (page === "franchises") await renderFranchises(data);
  } catch (error) {
    app.innerHTML = `<section class="section"><div class="shell"><div class="state"><strong>Impossible de charger la page</strong>${escapeHtml(error.message)}</div></div></section>`;
  }
}

start();
