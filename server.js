#!/usr/bin/env node

import { createPlayerIntelligenceService } from "./scripts/player-intelligence-service.js";
import { getLiveStandings as getLiveStandingsDefault } from "./scripts/live-standings.js";
import { TRADE_TARGET_POSITIONS, LAST_TRADE_TARGET_WEEK } from "./public/assets/trade-target.js";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { analyzeTrades, evaluateTradeOffer, formatTradeBulletin, formatTradeOffer, loadPlayerValues } from "./scripts/analyze-trades.js";
import { createWarRoomStore } from "./scripts/war-room-sync.js";
import { createCoachSettingsStore, listLeagueTeams, resolveCoachTeam, resolveDeltaMode, validateCoachSettingsPatch } from "./scripts/coach-settings.js";
import { createDecisionLogStore, refreshDecisionJournal } from "./scripts/decision-log.js";
import { tradeOptionRecord } from "./public/assets/decision-log.js";
import {
  getLeagueContext,
  getMatchupContext as getMatchupContextDefault,
  formatContextText,
  getFreeAgents as getFreeAgentsDefault,
  getWeeklyProjections as getWeeklyProjectionsDefault,
  getUsageReport as getUsageReportDefault,
  getHandcuffBoard as getHandcuffBoardDefault,
  getWeeklyLeaders as getWeeklyLeadersDefault,
  getWeeklyRankings as getWeeklyRankingsDefault,
  getSeasonLeaders as getSeasonLeadersDefault,
  getDefenseMatchups as getDefenseMatchupsDefault,
  getPlayersIndex as getPlayersIndexDefault,
  getSchedule as getScheduleDefault,
  formatWaiverReport,
  setAuctionCalibrationSource
} from "./scripts/league-context.js";
import { loadLatestCalibration } from "./scripts/calibrate-faab.js";
import {
  getInjuryStatuses as getInjuryStatusesDefault,
  diagnoseLineup,
  compareWithOptimalLineup,
  getStartSit as getStartSitDefault,
  formatLineupAdvisory
} from "./scripts/lineup-advisor.js";
import {
  LEAGUE_METADATA_2026,
  GENERAL_SETTINGS_2026,
  ROSTER_SETTINGS_2026,
  SCORING_SETTINGS_2026,
  BYE_WEEKS_2026
} from "./public/assets/league-settings.js";
import { getPlayoffDecisionContext } from "./scripts/playoff-context.js";
import { buildCoachPlan, formatCoachPlan, normalizeCoachPreferences } from "./scripts/coach-assistant.js";
import { buildDecisionContext, formatDecisionContext } from "./scripts/ai-context.js";
import { buildCoachHandcuffs, formatCoachHandcuffs } from "./scripts/handcuff-coach.js";
import { createCoachAuth } from "./scripts/coach-auth.js";
import { parseWatchIds } from "./public/assets/war-room.js";
import { createSupabaseFromEnv, getLatestFeedback, runWeeklyJob } from "./scripts/model-tracking.js";
import { timingSafeEqual, createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

import { buildCoachSos, formatCoachSos, formatCoachSosBrief } from "./scripts/sos-coach.js";
import { getExpertRos as fetchExpertRos } from "./scripts/expert-ros.js";
import { buildExpertConsensus, formatExpertConsensus } from "./public/assets/expert-consensus.js";
import { fitTelegramMessage } from "./scripts/telegram-message.js";
import { coachDecisionState, diffCoachStates, formatCoachDelta, kickoffLookup } from "./scripts/coach-delta.js";

import { sosService } from "./scripts/sos-service.js";
import { sosStore, historicalSos } from "./scripts/sos-store.js";
import { frozenPastSos } from "./scripts/sos-history.js";
import { evaluateSos } from "./scripts/sos-feedback.js";
import { captureExperts } from "./scripts/expert-benchmark.js";
import { getPrelockCheck } from "./scripts/prelock-check.js";
import { SOS_HORIZONS, sosMethodology } from "./public/assets/wr-ros-sos.js";

const COACH_PAGE_URL = "https://adineu-fantasy.bakene.tech/coach/";

/** The chosen cut (`fit.dropCandidate`) stays; only the full comparison list is replaced by its size. */
export function omitCutComparisons(report) {
  const trim = row => row?.waiver?.fit?.dropCandidates
    ? { ...row, waiver: { ...row.waiver, fit: { ...row.waiver.fit, dropCandidates: undefined, dropCandidatesOmitted: row.waiver.fit.dropCandidates.length } } }
    : row;
  return { ...report, byPosition: Object.fromEntries(Object.entries(report.byPosition ?? {}).map(([position, rows]) => [position, rows.map(trim)])) };
}

const DEFAULT_PUBLIC_ROOT = fileURLToPath(new URL("./public", import.meta.url));
const MIME_TYPES = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".webp": "image/webp"
};

/** Automated senders (n8n) must never forward a report that failed its coherence checks.
 * 409 with no `message`: there is nothing to forward. `notice` says why, for an error branch.
 * An absent verdict (no roster context) is not a refusal. Returns true when the response was sent. */
function refuseUnpublishable(response, coherence) {
  if (coherence?.publishable !== false) return false;
  const blocking = (coherence.warnings || []).filter(row => row.category === "CALCULATION_INCONSISTENCY");
  sendJson(response, 409, { error: "REPORT_NOT_PUBLISHABLE", publishable: false, message: null,
    notice: `Bulletin Adineu retenu : ${blocking.length} incohérence(s) de calcul (${blocking.map(row => row.code).join(", ") || "n/d"}). Aucun envoi.`,
    coherence });
  return true;
}

function sendJson(response, statusCode, body) {
  const payload = JSON.stringify(body);
  response.writeHead(statusCode, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(payload),
    "cache-control": "no-store",
    "x-content-type-options": "nosniff"
  });
  response.end(payload);
}

function resolvePublicPath(publicRoot, pathname) {
  const decodedPath = decodeURIComponent(pathname);
  const requestedPath = decodedPath.endsWith("/") ? `${decodedPath}index.html` : decodedPath;
  const filePath = resolve(publicRoot, `.${requestedPath}`);
  if (filePath !== publicRoot && !filePath.startsWith(`${publicRoot}${sep}`)) return null;
  return filePath;
}

function tradeIntentFromUrl(url) {
  const preferredPosition = url.searchParams.get("tradePosition");
  const rawWeek = url.searchParams.get("targetWeek");
  const targetWeek = rawWeek === null ? null : Number(rawWeek);
  if ((preferredPosition !== null && !TRADE_TARGET_POSITIONS.includes(preferredPosition)) ||
      (rawWeek !== null && (!Number.isInteger(targetWeek) || targetWeek < 1 || targetWeek > LAST_TRADE_TARGET_WEEK))) return null;
  return { preferredPosition, targetWeek };
}

export function createAppServer({
  publicRoot = DEFAULT_PUBLIC_ROOT,
  getSosBundle,
  sosArchives = sosStore,
  analyze = analyzeTrades,
  getContext = getLeagueContext,
  getPlayoffContext = getContext === getLeagueContext ? getPlayoffDecisionContext : async () => null,
  // Private expert ROS consensus: real fetch only with the real league context (tests never hit the network).
  getExpertRos = getContext === getLeagueContext ? fetchExpertRos : async () => null,
  getFreeAgents = getFreeAgentsDefault,
  getInjuryStatuses = getInjuryStatusesDefault,
  getPlayersIndex = getPlayersIndexDefault,
  getProjections = getWeeklyProjectionsDefault,
  getUsage = getUsageReportDefault,
  // League-wide handcuff board: real fetch only with the real league context (tests inject it).
  getHandcuffs = getContext === getLeagueContext ? getHandcuffBoardDefault : async () => null,
  getLeaders = getWeeklyLeadersDefault,
  getRankings = getWeeklyRankingsDefault,
  getLiveStandings = getLiveStandingsDefault,
  getSeasonLeaders = getSeasonLeadersDefault,
  getDefenseMatchups = getDefenseMatchupsDefault,
  getPlayerValues = loadPlayerValues,
  evaluateOffer = evaluateTradeOffer,
  getStartSit = getStartSitDefault,
  getMatchupContext = getMatchupContextDefault,
  playerIntelligenceService = createPlayerIntelligenceService({ getIndex: getPlayersIndex, getSchedule: getScheduleDefault }),
  playerIntelligenceToken = process.env.PLAYER_INTELLIGENCE_TOKEN || "",
  modelJobToken = process.env.MODEL_JOB_TOKEN || "",
  runModelJob = async ({ team } = {}) => runWeeklyJob({ supabase: await createSupabaseFromEnv(), team }),
  runPrelockJob = getPrelockCheck,
  runExpertsJob = async () => captureExperts({ supabase: await createSupabaseFromEnv() }),
  runJournalJob = async ({ team } = {}) => refreshDecisionJournal({ team }),
  getModelFeedback = () => getLatestFeedback(),
  warRoomStore = createWarRoomStore(),
  coachSettingsStore = createCoachSettingsStore(),
  listCoachTeams = listLeagueTeams,
  decisionLogStore = createDecisionLogStore(),
  coachToken = process.env.COACH_API_TOKEN || "",
  coachPassword = process.env.COACH_WEB_PASSWORD || "",
  secureCookies = process.env.NODE_ENV !== "development",
  // The decision context takes seconds (every add × cut × week): reused briefly, production wiring only.
  contextCacheMs = getContext === getLeagueContext ? 3 * 60_000 : 0,
  // Start/Sit, the AI context and the lineup advisor ask for the same team report within seconds.
  freeAgentsCacheMs = getFreeAgents === getFreeAgentsDefault ? 60_000 : 0
} = {}) {
  const contextCache = new Map();
  const freeAgentsCache = new Map();
  const sharedFreeAgents = ({ fetchImpl, ...options } = {}) => {
    const keys = Object.keys(options);
    if (!freeAgentsCacheMs || keys.some(key => !["team", "limitPerPosition"].includes(key))) return getFreeAgents(options);
    const key = JSON.stringify([options.team ?? null, options.limitPerPosition ?? null]);
    const hit = freeAgentsCache.get(key);
    if (!hit || Date.now() - hit.at > freeAgentsCacheMs) {
      const entry = { at: Date.now(), promise: getFreeAgents(options) };
      entry.promise.catch(() => freeAgentsCache.delete(key));
      freeAgentsCache.set(key, entry);
    }
    // Callers enrich the report: each gets its own copy.
    return freeAgentsCache.get(key).promise.then(report => structuredClone(report));
  };
  const loadSos = getSosBundle || (getContext === getLeagueContext ? position => sosService.getBundle(position) : async () => null);
  const coachAuth = createCoachAuth({ password: coachPassword, secure: secureCookies });
  return createServer(async (request, response) => {
    const url = new URL(request.url, "http://localhost");
    if (url.pathname.startsWith("/coach/") || url.pathname.startsWith("/api/coach")) {
      response.setHeader("x-robots-tag", "noindex, nofollow");
      response.setHeader("referrer-policy", "no-referrer");
      response.setHeader("x-frame-options", "DENY");
      response.setHeader("content-security-policy", "default-src 'self'; script-src 'self'; style-src 'self' https://fonts.googleapis.com 'unsafe-inline'; font-src 'self' https://fonts.gstatic.com; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    }
    if (url.pathname === "/api/coach-session" && request.method === "POST") {
      if (!coachAuth.enabled) return sendJson(response, 503, { error: "Accès privé non configuré." });
      const origin = request.headers.origin;
      if (!origin || !URL.canParse(origin) || new URL(origin).host !== request.headers.host) return sendJson(response, 403, { error: "Forbidden" });
      if (url.searchParams.get("logout") === "1") {
        response.setHeader("set-cookie", coachAuth.logout(request.headers.cookie));
        return sendJson(response, 200, { ok: true });
      }
      try {
        let body = "";
        for await (const chunk of request) {
          body += chunk;
          if (Buffer.byteLength(body) > 1024) return sendJson(response, 413, { error: "Payload too large" });
        }
        const result = coachAuth.login(JSON.parse(body).password, request.socket.remoteAddress);
        if (result.cookie) response.setHeader("set-cookie", result.cookie);
        if (result.status === 429) response.setHeader("retry-after", "900");
        return sendJson(response, result.status, { ok: result.status === 200 });
      } catch {
        return sendJson(response, 400, { error: "Invalid request" });
      }
    }
    const followedTeam = async () => resolveCoachTeam({ param: url.searchParams.get("team"), settings: (await coachSettingsStore.load()).settings }).team;
    if (url.pathname.startsWith('/api/player-intelligence')) {
    // The hourly n8n status call also runs the ESPN season-ending check (own 50 min cooldown);
    // its failure never blocks the Sleeper snapshot.
    const collectStatusesAndInjuries = async input => {
      const injuries = await playerIntelligenceService.collectInjuries().catch(error => ({ status: 'INJURY_SOURCE_UNAVAILABLE', error: String(error.message).slice(0, 200), changed: false, shouldRecompute: false }));
      const statuses = await playerIntelligenceService.collect({ team: await followedTeam(), watchIds: input.watchIds ?? [] });
      return { ...statuses, changed: Boolean(statuses.changed || injuries.changed), shouldRecompute: Boolean(statuses.shouldRecompute || injuries.shouldRecompute), injuries };
    };
      if (!playerIntelligenceToken) return sendJson(response, 503, { error: 'PLAYER_INTELLIGENCE_TOKEN not configured' });
      const expected = Buffer.from(`Bearer ${playerIntelligenceToken}`), received = Buffer.from(request.headers.authorization || '');
      if (received.length !== expected.length || !timingSafeEqual(received, expected)) return sendJson(response, 401, { error: 'Unauthorized' });
      try {
        if (url.pathname === '/api/player-intelligence' && request.method === 'GET') return sendJson(response, 200, await playerIntelligenceService.status());
        if (!['/api/player-intelligence/ingest', '/api/player-intelligence/collect', '/api/player-intelligence/collect-news', '/api/player-intelligence/collect-injuries', '/api/player-intelligence/news/ack'].includes(url.pathname)) return sendJson(response, 404, { error: 'Not found' });
        if (request.method !== 'POST') return sendJson(response, 405, { error: 'Method not allowed' });
        let body = '';
        for await (const chunk of request) {
          body += chunk;
          if (Buffer.byteLength(body) > 128 * 1024) return sendJson(response, 413, { error: 'Payload too large' });
        }
        let input;
        try { input = JSON.parse(body || '{}'); } catch { return sendJson(response, 400, { error: 'Invalid JSON' }); }
        const result = url.pathname.endsWith('/ingest') ? await playerIntelligenceService.ingest(input)
          : url.pathname.endsWith('/news/ack') ? await playerIntelligenceService.acknowledgeNews(input)
          : url.pathname.endsWith('/collect-news') ? await playerIntelligenceService.collectNews({ team: await followedTeam() })
          : url.pathname.endsWith('/collect-injuries') ? await playerIntelligenceService.collectInjuries()
          : await collectStatusesAndInjuries(input);
        if (result.changed) { contextCache.clear(); freeAgentsCache.clear(); }
        return sendJson(response, 200, result);
      } catch (error) { return sendJson(response, error.status || 503, { error: error.status ? error.message : 'PLAYER_INTELLIGENCE_SOURCE_UNAVAILABLE' }); }
    }
    // Weekly model tracking job (n8n, Tuesday): feedback on the completed week + snapshot.
    // Journal refresh (n8n, Thursday): re-sync after Wednesday's waivers + post-waiver review.
    // Followed team: explicit ?team= > Coach settings > COACH_TEAM > t0z (docs/prd-coach-settings.md).
    const jobRoutes = { "/api/model/experts/capture": () => runExpertsJob(), "/api/coach/prelock": async () => runPrelockJob({ team: await followedTeam() }), "/api/model/weekly": async () => runModelJob({ team: await followedTeam() }), "/api/coach/decisions/sync": async () => runJournalJob({ team: await followedTeam() }) };
    if (jobRoutes[url.pathname] && request.method === "POST") {
      if (!modelJobToken) return sendJson(response, 503, { error: "MODEL_JOB_TOKEN non configuré." });
      const expected = Buffer.from(`Bearer ${modelJobToken}`);
      const received = Buffer.from(request.headers.authorization || "");
      if (received.length !== expected.length || !timingSafeEqual(received, expected)) return sendJson(response, 401, { error: "Unauthorized" });
      try {
        const result = await jobRoutes[url.pathname]();
        return sendJson(response, 200, result);
      } catch (error) {
        // Missing server configuration is a 503 with a clear message (Cloudflare masks origin 502s).
        const misconfigured = /requis|Cannot find package/.test(error.message);
        return sendJson(response, misconfigured ? 503 : 500, { error: error.message });
      }
    }
    // War Room sync: the Coach's own watchlist and bid readings, behind the same access as the plan.
    if (url.pathname === "/api/coach/war-room") {
      const apiAuthorized = coachToken && request.headers.authorization === `Bearer ${coachToken}`;
      if (!apiAuthorized && !coachAuth.authenticated(request.headers.cookie)) return sendJson(response, 404, { error: "Not found" });
      const validRoster = value => Number.isInteger(value) && value >= 1 && value <= 32;
      try {
        if (request.method === "GET") {
          const rosterId = Number(url.searchParams.get("roster"));
          if (!validRoster(rosterId)) return sendJson(response, 400, { error: "roster invalide" });
          return sendJson(response, 200, { state: await warRoomStore.load(rosterId) });
        }
        if (request.method !== "PUT") return sendJson(response, 405, { error: "Method not allowed" });
        const origin = request.headers.origin;
        if (!apiAuthorized && (!origin || !URL.canParse(origin) || new URL(origin).host !== request.headers.host)) return sendJson(response, 403, { error: "Forbidden" });
        let body = "";
        for await (const chunk of request) {
          body += chunk;
          if (Buffer.byteLength(body) > 64 * 1024) return sendJson(response, 413, { error: "Payload too large" });
        }
        let payload;
        try { payload = JSON.parse(body); } catch { return sendJson(response, 400, { error: "Invalid request" }); }
        if (!validRoster(payload?.rosterId)) return sendJson(response, 400, { error: "roster invalide" });
        return sendJson(response, 200, { state: await warRoomStore.save(payload.rosterId, { watchlist: payload.watchlist, bidHistory: payload.bidHistory }) });
      } catch (error) {
        return sendJson(response, 503, { error: "SYNC_UNAVAILABLE" });
      }
    }

    // Operator validation of sourced facts; same private session and origin checks as settings.
    if (url.pathname === '/api/coach/player-intelligence') {
      const apiAuthorized = coachToken && request.headers.authorization === `Bearer ${coachToken}`;
      if (!apiAuthorized && !coachAuth.authenticated(request.headers.cookie)) return sendJson(response, 404, { error: 'Not found' });
      try {
        if (request.method === 'GET') return sendJson(response, 200, await playerIntelligenceService.reviewList({ team: await followedTeam() }));
        if (request.method !== 'PUT') return sendJson(response, 405, { error: 'Method not allowed' });
        const origin = request.headers.origin;
        if (!apiAuthorized && (!origin || !URL.canParse(origin) || new URL(origin).host !== request.headers.host)) return sendJson(response, 403, { error: 'Forbidden' });
        let body = '';
        for await (const chunk of request) {
          body += chunk;
          if (Buffer.byteLength(body) > 4096) return sendJson(response, 413, { error: 'Payload too large' });
        }
        let input;
        try { input = JSON.parse(body); } catch { return sendJson(response, 400, { error: 'Invalid JSON' }); }
        const result = await playerIntelligenceService.reviewNews(input, { team: await followedTeam() });
        if (result.changed) { contextCache.clear(); freeAgentsCache.clear(); }
        return sendJson(response, 200, result);
      } catch (error) { return sendJson(response, error.status || 503, { error: error.status ? error.message : 'PLAYER_REVIEW_UNAVAILABLE' }); }
    }

    // Coach settings: followed team, bulletin mode, manager display names (docs/prd-coach-settings.md).
    if (url.pathname === "/api/coach/settings" || url.pathname.startsWith("/api/coach/settings/owners/")) {
      const apiAuthorized = coachToken && request.headers.authorization === `Bearer ${coachToken}`;
      if (!apiAuthorized && !coachAuth.authenticated(request.headers.cookie)) return sendJson(response, 404, { error: "Not found" });
      const ownerMatch = url.pathname.match(/^\/api\/coach\/settings\/owners\/([0-9a-f-]{36})$/i);
      if (url.pathname !== "/api/coach/settings" && !ownerMatch) return sendJson(response, 404, { error: "Not found" });
      if (request.method === "GET" && !ownerMatch) {
        const current = await coachSettingsStore.load({ fresh: true });
        const [teams, owners] = await Promise.all([
          listCoachTeams().catch(() => null),
          coachSettingsStore.listOwners().catch(() => null)
        ]);
        return sendJson(response, 200, { ...current, resolvedTeam: resolveCoachTeam({ settings: current.settings }), teams, owners });
      }
      if (request.method !== "PUT") return sendJson(response, 405, { error: "Method not allowed" });
      const origin = request.headers.origin;
      if (!apiAuthorized && (!origin || !URL.canParse(origin) || new URL(origin).host !== request.headers.host)) return sendJson(response, 403, { error: "Forbidden" });
      let body = "";
      for await (const chunk of request) {
        body += chunk;
        if (Buffer.byteLength(body) > 2 * 1024) return sendJson(response, 413, { error: "Payload too large" });
      }
      let payload;
      try { payload = JSON.parse(body); } catch { return sendJson(response, 400, { error: "Invalid request" }); }
      try {
        if (ownerMatch) {
          if (!payload || typeof payload.displayName !== "string" || typeof payload.expected !== "string") return sendJson(response, 400, { error: "Requête invalide" });
          return sendJson(response, 200, { change: await coachSettingsStore.renameOwner(ownerMatch[1].toLowerCase(), { expected: payload.expected, next: payload.displayName }) });
        }
        const { patch, error } = validateCoachSettingsPatch(payload);
        if (error) return sendJson(response, 400, { error });
        return sendJson(response, 200, await coachSettingsStore.save(patch));
      } catch (error) {
        return sendJson(response, error.status || 503, { error: error.code || "SETTINGS_UNAVAILABLE" });
      }
    }

    // Decision journal: the team's real moves with outcomes; only the operator's reason is writable.
    if (url.pathname === "/api/coach/decisions") {
      const apiAuthorized = coachToken && request.headers.authorization === `Bearer ${coachToken}`;
      if (!apiAuthorized && !coachAuth.authenticated(request.headers.cookie)) return sendJson(response, 404, { error: "Not found" });
      const validRoster = value => Number.isInteger(value) && value >= 1 && value <= 32;
      try {
        if (request.method === "GET") {
          const rosterId = Number(url.searchParams.get("roster"));
          if (!validRoster(rosterId)) return sendJson(response, 400, { error: "roster invalide" });
          return sendJson(response, 200, await decisionLogStore.list(rosterId));
        }
        if (request.method !== "PUT") return sendJson(response, 405, { error: "Method not allowed" });
        const origin = request.headers.origin;
        if (!apiAuthorized && (!origin || !URL.canParse(origin) || new URL(origin).host !== request.headers.host)) return sendJson(response, 403, { error: "Forbidden" });
        let body = "";
        for await (const chunk of request) {
          body += chunk;
          if (Buffer.byteLength(body) > 4 * 1024) return sendJson(response, 413, { error: "Payload too large" });
        }
        let payload;
        try { payload = JSON.parse(body); } catch { return sendJson(response, 400, { error: "Invalid request" }); }
        if (!validRoster(payload?.rosterId) || typeof payload.id !== "string") return sendJson(response, 400, { error: "Requête invalide" });
        try {
          // A choice answers one Tuesday recommendation (plan id + player); otherwise only the reason of a move.
          if (Object.hasOwn(payload, "choice")) {
            if (typeof payload.playerId !== "string" || !/^[A-Za-z0-9]{1,12}$/.test(payload.playerId)) return sendJson(response, 400, { error: "Requête invalide" });
            return sendJson(response, 200, await decisionLogStore.setChoice(payload.rosterId, payload.id, payload.playerId, { choice: payload.choice, reason: payload.reason ?? null }));
          }
          return sendJson(response, 200, await decisionLogStore.setReason(payload.rosterId, payload.id, payload.reason));
        }
        catch (error) { if (/inconnue?|invalide/i.test(error.message)) return sendJson(response, 400, { error: error.message }); throw error; }
      } catch {
        return sendJson(response, 503, { error: "JOURNAL_UNAVAILABLE" });
      }
    }

    if (request.method !== "GET" && request.method !== "HEAD") {
      response.writeHead(405, { allow: "GET, HEAD" });
      response.end();
      return;
    }

    if (["/api/sos", "/api/sos/bundle", "/api/sos/snapshots", "/api/sos/evaluation", "/api/sos/trends"].includes(url.pathname)) {
      const fail = (status, code) => sendJson(response, status, { error: { code, message: code } });
      const supported = ["position", "horizon", "snapshotId", "perspective"];
      if ([...url.searchParams.keys()].some(key => !supported.includes(key) || url.searchParams.getAll(key).length > 1)) return fail(400, "INVALID_SOS_QUERY");
      const position = url.searchParams.get("position") ?? "WR";
      const rawHorizon = url.searchParams.get("horizon") ?? "FANTASY_ROS";
      const horizon = rawHorizon === "ROS" ? "FANTASY_ROS" : rawHorizon;
      const id = url.searchParams.get("snapshotId");
      const perspective = url.searchParams.get("perspective") || "CURRENT";
      if (!["WR", "RB"].includes(position)) return fail(400, "INVALID_SOS_QUERY");
      if (!["CURRENT", "FROZEN"].includes(perspective) || (perspective === "FROZEN" && (horizon !== "PAST" || id))) return fail(400, "INVALID_SOS_PERSPECTIVE");
      if (!SOS_HORIZONS.includes(horizon) || (id !== null && !/^[a-f0-9]{64}$/.test(id))) return fail(400, "INVALID_SOS_QUERY");
      if (url.pathname.endsWith("/evaluation") && url.searchParams.has("horizon") && horizon !== "NFL_ROS") return fail(400, "INVALID_EVALUATION_HORIZON");
      if (url.pathname.endsWith("/evaluation") && !id) return fail(400, "SNAPSHOT_REQUIRED");
      const methodologyVersion = sosMethodology(position);
      try {
        if (url.pathname.endsWith("/trends")) {
          const archives = await Promise.all((await sosArchives.list(position)).filter(row => row.methodologyVersion === methodologyVersion).map(row => sosArchives.load(row.snapshotId)));
          return sendJson(response, 200, { horizon, methodologyVersion,
            snapshots: archives.filter(Boolean).map(bundle => ({ snapshotId: bundle.snapshotId, asOf: bundle.asOf, week: bundle.week, methodologyVersion: bundle.methodologyVersion,
              teams: bundle.horizons[horizon].teams.map(team => ({ team: team.team, rank: team.rank, sosScore: team.sosScore, coverageStatus: team.coverageStatus })) })) });
        }
        if (url.pathname.endsWith("/snapshots")) return sendJson(response, 200, { snapshots: (await sosArchives.list(position)).filter(row => row.methodologyVersion === methodologyVersion) });
        const bundle = id ? await sosArchives.load(id) : await loadSos(position);
        if (bundle && bundle.methodologyVersion !== methodologyVersion) return fail(404, "SNAPSHOT_NOT_FOUND");
        if (!bundle) return fail(id ? 404 : 503, id ? "SNAPSHOT_NOT_FOUND" : "SOS_SOURCE_UNAVAILABLE");
        if (url.pathname.endsWith("/evaluation")) {
          const current = await loadSos(position);
          if (!current || current.methodologyVersion !== methodologyVersion) return fail(503, "SOS_SOURCE_UNAVAILABLE");
          return sendJson(response, 200, { ...evaluateSos(bundle, current.inputs.dvp.observations, current.asOf), forecast: historicalSos(bundle, "NFL_ROS"),
            observationSources: current.horizons.NFL_ROS.sources });
        }
        if (url.pathname.endsWith("/bundle")) {
          if (perspective !== "CURRENT") return fail(400, "INVALID_SOS_PERSPECTIVE");
          return sendJson(response, 200, { horizons: Object.fromEntries(SOS_HORIZONS.map(key => [key, id ? historicalSos(bundle, key) : bundle.horizons[key]])) });
        }
        if (perspective === "FROZEN") {
          const archives = await Promise.all((await sosArchives.list(position)).map(row => sosArchives.load(row.snapshotId)));
          return sendJson(response, 200, frozenPastSos(bundle, archives.filter(Boolean)));
        }
        return sendJson(response, 200, id ? historicalSos(bundle, horizon) : bundle.horizons[horizon]);
      } catch { return fail(503, "SOS_SOURCE_UNAVAILABLE"); }
    }

    if (url.pathname === "/api/version") {
      const paths = ["scripts/sos-sources.js", "scripts/sos-service.js", "scripts/sos-store.js", "public/assets/wr-ros-sos.js", "public/assets/sos-explorer.js", "server.js", "scripts/league-context.js", "scripts/waiver-evaluator.js", "public/assets/waiver-model.js", "public/assets/waiver-board.js", "public/assets/waiver-plan.js", "scripts/coach-assistant.js", "scripts/lineup-advisor.js", "public/assets/coach-ui.js", "public/assets/coach-week-view.js"];
      const files = Object.fromEntries(await Promise.all(paths.map(async path => {
        try { return [path, createHash("sha256").update(await readFile(new URL(path, import.meta.url))).digest("hex")]; }
        catch { return [path, null]; }
      })));
      sendJson(response, 200, { sourceFingerprint: createHash("sha256").update(JSON.stringify(files)).digest("hex"), files });
      return;
    }
    if (url.pathname === "/api/health") {
      sendJson(response, 200, { status: "ok" });
      return;
    }

    if (url.pathname === "/api/trades") {
      try {
        const tradeIntent = tradeIntentFromUrl(url);
        if (!tradeIntent) return sendJson(response, 400, { error: "Priorité de trade invalide : tradePosition QB/RB/WR/TE et targetWeek de 1 à 14." });
        const analysis = await analyze({ team: url.searchParams.get("team") || "t0z", ...tradeIntent });
        sendJson(response, 200, { ...analysis, message: formatTradeBulletin(analysis) });
      } catch (error) {
        const isUnknownTeam = error.message.startsWith("Équipe Sleeper inconnue");
        sendJson(response, isUnknownTeam ? 404 : 502, { error: error.message });
      }
      return;
    }

    if (url.pathname === "/api/context") {
      try {
        const team = url.searchParams.get("team") || "t0z";
        const tradeIntent = tradeIntentFromUrl(url);
        if (!tradeIntent) return sendJson(response, 400, { error: "Priorité de trade invalide : tradePosition QB/RB/WR/TE et targetWeek de 1 à 14." });
        const mode = url.searchParams.get("mode") || "decision";
        if (!["compact", "decision"].includes(mode)) {
          sendJson(response, 400, { error: "Mode inconnu. Valeurs acceptées : compact, decision." });
          return;
        }
        const buildContext = async () => {
          const compactContext = await getContext({ team });
          let context = compactContext;
          let sosWaivers = null;
          let message = formatContextText(compactContext);
          let shortMessage = message;
          if (mode === "decision") {
            const playerIds = [...new Set([
              ...(compactContext.leagueRosters?.teams || []).flatMap(team => team.players.map(player => player.sleeperId)),
              ...compactContext.myTeam.starters.map(entry => entry.player?.sleeperId),
              ...compactContext.myTeam.bench.map(player => player.sleeperId),
              ...compactContext.myTeam.ir.map(player => player.sleeperId)
            ].filter(Boolean))];
            const [valuesResult, statusesResult, waiversResult, matchupResult, playoffResult] = await Promise.allSettled([
              getPlayerValues({ week: compactContext.week, playerIds }),
              getInjuryStatuses(),
              sharedFreeAgents({ team, limitPerPosition: 5 }),
              getMatchupContext({ team, week: compactContext.week }),
              getPlayoffContext({ week: compactContext.week, rosterId: compactContext.myTeam.rosterId, leagueId: compactContext.league.id })
            ]);
            const playerValues = valuesResult.status === "fulfilled" ? valuesResult.value : { byId: new Map(), weeklyProjections: {} };
            const statuses = statusesResult.status === "fulfilled" ? statusesResult.value : new Map();
            const waivers = waiversResult.status === "fulfilled" ? waiversResult.value : null;
            sosWaivers = waivers;
            const matchup = matchupResult.status === "fulfilled" ? matchupResult.value : null;
            const lineup = diagnoseLineup({
              myTeam: compactContext.myTeam,
              playerStatuses: statuses,
              freeAgentsByPosition: waivers?.byPosition || {},
              byeWeeks: BYE_WEEKS_2026,
              currentWeek: compactContext.week,
              availabilityAsOf: waivers?.availabilityAsOf, dataThroughWeek: waivers?.lastCompletedWeek, publishable: waivers?.coherence?.publishable, timingContext: playerValues.timingContext,
              acquisitionPlan: waivers?.acquisitionPlan ?? null
            });
            try {
              lineup.optimal = compareWithOptimalLineup({
                myTeam: compactContext.myTeam,
                projections: playerValues.weeklyProjections || {},
                playerStatuses: statuses,
                week: compactContext.week
              });
            } catch { lineup.optimal = null; }
            context = buildDecisionContext({ context: compactContext, playerValues, statuses, waivers, lineup, matchup, tradeIntent, playoffContext: playoffResult.status === "fulfilled" ? playoffResult.value : { ready: false, reason: "SOURCE_UNAVAILABLE" } });
            context.handcuffFinder = buildCoachHandcuffs({ decisionContext: context, board: await getHandcuffs().catch(() => null) });
            const handcuffText = formatCoachHandcuffs(context.handcuffFinder);
            message = formatDecisionContext(context) + handcuffText;
            shortMessage = formatDecisionContext(context, { short: true }) + handcuffText;
          }
          context = { ...context, sos: buildCoachSos({ context: compactContext, waivers: sosWaivers, bundle: await loadSos().catch(() => null), rbBundle: await loadSos('RB').catch(() => null) }) };
          message += formatCoachSos(context.sos);
          shortMessage += formatCoachSos(context.sos, { short: true });
          return { context, message, shortMessage };
        };
        const key = `${team}|${mode}|${tradeIntent.preferredPosition || ""}|${tradeIntent.targetWeek ?? ""}`;
        const cached = contextCache.get(key);
        // ?fresh=1 bypasses the cache (e.g. right after a transaction).
        if (!cached || Date.now() - cached.at > contextCacheMs || url.searchParams.get("fresh") === "1") {
          const entry = { at: Date.now(), promise: buildContext() };
          contextCache.set(key, entry);
          entry.promise.catch(() => { if (contextCache.get(key) === entry) contextCache.delete(key); });
        }
        const built = await contextCache.get(key).promise;
        const { context } = built;
        // ?length=short: same decisions, compact rows (footer copy button). Default stays the full text.
        const lengthParam = url.searchParams.get("length") || "full";
        if (!["short", "full"].includes(lengthParam)) return sendJson(response, 400, { error: "length doit valoir short ou full." });
        const message = lengthParam === "short" ? built.shortMessage : built.message;
        if (url.searchParams.get("requirePublishable") === "1" && refuseUnpublishable(response, context.coherence)) return;
        if (url.searchParams.get("format") === "text") {
          response.writeHead(200, { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" });
          response.end(message);
          return;
        }
        // The footer copy button only needs the text and the roster (to name saved preferences): ~1 MB less.
        if (url.searchParams.get("view") === "copy") {
          const { rosterId, starters, bench, ir } = context.myTeam;
          sendJson(response, 200, { message, myTeam: { rosterId, starters, bench, ir } });
          return;
        }
        sendJson(response, 200, { ...context, message });
      } catch (error) {
        const isUnknownTeam = error.message.startsWith("Équipe Sleeper inconnue");
        sendJson(response, isUnknownTeam ? 404 : 502, { error: error.message });
      }
      return;
    }

    if (url.pathname === "/api/free-agents") {
      try {
        const report = await getFreeAgents({
          position: url.searchParams.get("position"),
          limitPerPosition: Number(url.searchParams.get("limit")) || 10,
          team: url.searchParams.get("team") || null
        });
        const message = formatWaiverReport(report);
        if (url.searchParams.get("requirePublishable") === "1" && refuseUnpublishable(response, report.coherence)) return;
        if (url.searchParams.get("format") === "text") {
          response.writeHead(200, { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" });
          response.end(message);
          return;
        }
        // Per-candidate cut comparisons are 28 % of the payload and unused by the page; ?detail=1 keeps them.
        sendJson(response, 200, { ...(url.searchParams.get("detail") === "1" ? report : omitCutComparisons(report)), message });
      } catch (error) {
        sendJson(response, 502, { error: error.message });
      }
      return;
    }

    if (url.pathname === "/api/model/feedback") {
      try {
        const feedback = await getModelFeedback();
        if (url.searchParams.get("format") === "text") {
          response.writeHead(200, { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" });
          response.end(feedback?.message || "Aucun bilan de modèle pour l'instant.");
          return;
        }
        sendJson(response, 200, feedback || { report: null });
      } catch (error) {
        sendJson(response, 503, { error: error.message });
      }
      return;
    }

    if (url.pathname === "/api/start-sit") {
      try {
        const ids = (url.searchParams.get("ids") || "").split(",").map(id => id.trim()).filter(Boolean);
        sendJson(response, 200, await getStartSit({ team: url.searchParams.get("team") || null, ids, getWaivers: sharedFreeAgents }));
      } catch (error) {
        const isUnknownTeam = error.message.startsWith("Équipe Sleeper inconnue");
        sendJson(response, isUnknownTeam ? 404 : 502, { error: error.message });
      }
      return;
    }

    if (url.pathname === "/api/trade-offer") {
      const ids = name => (url.searchParams.get(name) || "").split(",").map(id => id.trim()).filter(id => /^[A-Za-z0-9]{1,12}$/.test(id)).slice(0, 6);
      if (!ids("give").length || !ids("receive").length) return sendJson(response, 400, { error: "give et receive requis (ids Sleeper séparés par des virgules)" });
      try {
        const offer = await evaluateOffer({ give: ids("give"), receive: ids("receive") });
        sendJson(response, 200, { ...offer, message: formatTradeOffer(offer) });
      } catch (error) {
        sendJson(response, error.message.startsWith("Offre") ? 422 : 502, { error: error.message });
      }
      return;
    }

    if (url.pathname === "/api/player-values") {
      try {
        const { week, byId, projectionsByWeek = {}, timingContext = null } = await getPlayerValues();
        // The browser needs the real per-week window, limited to rostered players and PPR points.
        const window = Object.fromEntries(Object.entries(projectionsByWeek).map(([week, projections]) => [week,
          Object.fromEntries([...byId.keys()].filter(id => Number.isFinite(projections[id]?.pts_ppr)).map(id => [id, { pts_ppr: projections[id].pts_ppr }]))]));
        sendJson(response, 200, { week, players: Object.fromEntries(byId), projectionsByWeek: window, timingContext });
      } catch (error) {
        sendJson(response, 502, { error: error.message });
      }
      return;
    }

    if (url.pathname === "/api/usage") {
      try {
        sendJson(response, 200, await getUsage({ team: url.searchParams.get("team") || null }));
      } catch (error) {
        const isUnknownTeam = error.message.startsWith("Équipe Sleeper inconnue");
        sendJson(response, isUnknownTeam ? 404 : 502, { error: error.message });
      }
      return;
    }

    if (url.pathname === "/api/handcuffs") {
      try {
        const board = await getHandcuffs();
        sendJson(response, board ? 200 : 503, board ?? { error: "HANDCUFF_BOARD_UNAVAILABLE" });
      } catch (error) {
        sendJson(response, 502, { error: error.message });
      }
      return;
    }

    if (url.pathname === "/api/defense-matchups") {
      const requested = url.searchParams.get("week");
      const week = requested === null ? null : Number(requested);
      if (week !== null && !(Number.isInteger(week) && week >= 1 && week <= 18)) return sendJson(response, 400, { error: "week doit être un entier entre 1 et 18" });
      try {
        sendJson(response, 200, await getDefenseMatchups({ week }));
      } catch (error) {
        sendJson(response, 502, { error: error.message });
      }
      return;
    }

    if (url.pathname === "/api/live-standings") {
      try {
        sendJson(response, 200, await getLiveStandings());
      } catch {
        sendJson(response, 502, { error: "Scores live indisponibles ; aucun classement provisoire recalculé." });
      }
      return;
    }

    if (url.pathname === "/api/rankings") {
      const requested = url.searchParams.get("week");
      const week = requested === null ? null : Number(requested);
      if (week !== null && !(Number.isInteger(week) && week >= 1 && week <= 18)) {
        sendJson(response, 400, { error: "week doit être un entier entre 1 et 18" });
        return;
      }
      try {
        sendJson(response, 200, await getRankings({ week }));
      } catch (error) {
        sendJson(response, 502, { error: error.message });
      }
      return;
    }

    if (url.pathname === "/api/leaders") {
      const requested = url.searchParams.get("week");
      if (requested === "season") {
        try {
          sendJson(response, 200, await getSeasonLeaders());
        } catch (error) {
          sendJson(response, 502, { error: error.message });
        }
        return;
      }
      const week = requested === null ? null : Number(requested);
      if (week !== null && !(Number.isInteger(week) && week >= 1 && week <= 18)) {
        sendJson(response, 400, { error: "week doit être un entier entre 1 et 18, ou season" });
        return;
      }
      try {
        sendJson(response, 200, await getLeaders({ week }));
      } catch (error) {
        sendJson(response, 502, { error: error.message });
      }
      return;
    }

    // Slim catalog for the browser (weekly awards): only requested ids, never the 15 MB Sleeper dump.
    if (url.pathname === "/api/players") {
      const ids = (url.searchParams.get("ids") || "").split(",").map(id => id.trim()).filter(id => /^[A-Za-z0-9]{1,8}$/.test(id));
      if (!ids.length || ids.length > 600) return sendJson(response, 400, { error: "ids : 1 à 600 identifiants Sleeper" });
      try {
        const index = await getPlayersIndex();
        const players = Object.fromEntries(ids.filter(id => index.has(id)).map(id => {
          const player = index.get(id);
          return [id, { full_name: player.name, position: player.position, fantasy_positions: player.fantasyPositions || (player.position ? [player.position] : []) }];
        }));
        sendJson(response, 200, { players });
      } catch (error) {
        sendJson(response, 502, { error: error.message });
      }
      return;
    }

    if (url.pathname === "/api/player-status") {
      try {
        const statuses = await getInjuryStatuses();
        sendJson(response, 200, { statuses: Object.fromEntries(statuses) });
      } catch (error) {
        sendJson(response, 502, { error: error.message });
      }
      return;
    }

    if (url.pathname === "/api/lineup-advisor") {
      try {
        const team = url.searchParams.get("team") || "t0z";
        const [context, playerStatuses, freeAgents] = await Promise.all([
          getContext({ team }),
          getInjuryStatuses(),
          sharedFreeAgents({ team, limitPerPosition: 5 })
        ]);
        const diagnosis = diagnoseLineup({
          myTeam: context.myTeam,
          playerStatuses,
          freeAgentsByPosition: freeAgents.byPosition,
          byeWeeks: BYE_WEEKS_2026,
          currentWeek: context.week,
          availabilityAsOf: freeAgents.availabilityAsOf, dataThroughWeek: freeAgents.lastCompletedWeek, publishable: freeAgents.coherence?.publishable, acquisitionPlan: freeAgents.acquisitionPlan,
          timingContext: (await getPlayerValues({ week: context.week }).catch(() => ({}))).timingContext
        });
        let optimal = null;
        try {
          const projections = await getProjections({ week: context.week });
          optimal = compareWithOptimalLineup({ myTeam: context.myTeam, projections, playerStatuses, week: context.week });
        } catch {}
        diagnosis.optimal = optimal;
        const message = formatLineupAdvisory(diagnosis);
        if (url.searchParams.get("format") === "text") {
          response.writeHead(200, { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" });
          response.end(message);
          return;
        }
        sendJson(response, 200, { ...diagnosis, week: context.week, message });
      } catch (error) {
        const isUnknownTeam = error.message.startsWith("Équipe Sleeper inconnue");
        sendJson(response, isUnknownTeam ? 404 : 502, { error: error.message });
      }
      return;
    }

    if (url.pathname === "/api/coach") {
      const apiAuthorized = coachToken && request.headers.authorization === `Bearer ${coachToken}`;
      const webAuthorized = coachAuth.authenticated(request.headers.cookie);
      if (!apiAuthorized && !webAuthorized) {
        sendJson(response, 404, { error: "Not found" });
        return;
      }
      try {
        const coachSettings = (await coachSettingsStore.load()).settings;
        // The signed-in page follows the saved team; only automation may name another one.
        const { team } = resolveCoachTeam({ param: apiAuthorized ? url.searchParams.get("team") : null, settings: coachSettings });
        let preferences = {};
        try {
          preferences = normalizeCoachPreferences(JSON.parse(request.headers["x-coach-preferences"] || "{}"));
        } catch {}
        const context = await getContext({ team });
        const [playerStatuses, playerValues, freeAgents, trades, matchup, playoffContext] = await Promise.all([
          getInjuryStatuses().catch(() => new Map()),
          getPlayerValues().catch(() => ({ byId: new Map(), weeklyProjections: {} })),
          getFreeAgents({ limitPerPosition: 8, team, watchIds: parseWatchIds(request.headers["x-coach-watchlist"]) }),
          analyze({ team, playerPreferences: preferences }),
          getMatchupContext({ team, week: context.week }).catch(() => null),
          getPlayoffContext({ week: context.week, rosterId: context.myTeam.rosterId, leagueId: context.league.id }).catch(() => ({ ready: false, reason: "SOURCE_UNAVAILABLE" }))
        ]);
        const lineup = diagnoseLineup({
          myTeam: context.myTeam,
          playerStatuses,
          freeAgentsByPosition: freeAgents.byPosition,
          byeWeeks: BYE_WEEKS_2026,
          currentWeek: context.week,
          availabilityAsOf: freeAgents.availabilityAsOf, dataThroughWeek: freeAgents.lastCompletedWeek, publishable: freeAgents.coherence?.publishable, timingContext: playerValues.timingContext,
          acquisitionPlan: freeAgents.acquisitionPlan ?? null
        });
        try {
          lineup.optimal = compareWithOptimalLineup({
            myTeam: context.myTeam,
            projections: playerValues.weeklyProjections || {},
            playerStatuses,
            week: context.week
          });
        } catch { lineup.optimal = null; }
        const decisionContext = buildDecisionContext({ context, playerValues, statuses: playerStatuses, waivers: freeAgents, lineup, matchup, playoffContext });
        const plan = buildCoachPlan({ decisionContext, trades, preferences });
        plan.sos = buildCoachSos({ context, waivers: freeAgents, bundle: await loadSos().catch(() => null), rbBundle: await loadSos('RB').catch(() => null) });
        // Display only (docs/prd-handcuff-finder.md): never alters the plan, its coherence or the bulletin.
        plan.handcuffs = buildCoachHandcuffs({ decisionContext, board: await getHandcuffs().catch(() => null) });
        // Complementary signal only (ADIN-22): never alters the plan, never published outside the Coach.
        plan.expertConsensus = buildExpertConsensus({
          ros: await getExpertRos({ season: LEAGUE_METADATA_2026.season }).catch(() => null),
          boardRows: Object.values(freeAgents.byPosition || {}).flat(),
          rosteredIds: new Set([...(context.myTeam?.starters || []).map(entry => entry.player?.sleeperId), ...(context.myTeam?.bench || []), ...(context.myTeam?.ir || []),
            ...(decisionContext.leagueTradeIntelligence?.teams || []).flatMap(team => [...(team.declaredStarters || []).map(slot => slot.player), ...(team.bench || []), ...(team.ir || [])])]
            .map(player => (player && typeof player === "object" ? player.sleeperId : player)).filter(id => id != null).map(String))
        });
        // Bearer = automation: refuse. The signed-in page still shows the plan with its warning.
        if (apiAuthorized && refuseUnpublishable(response, plan.coherence)) return;
        const detailMessage = formatCoachPlan(plan) + formatCoachSos(plan.sos) + formatCoachHandcuffs(plan.handcuffs) + formatExpertConsensus(plan.expertConsensus);
        // Bearer = n8n → Telegram (4096 max): readable bulletin, full text kept in detailMessage.
        if (apiAuthorized) {
          // The Tuesday bulletin's trade option joins that week's plan (first write wins) for the "et si ?" journal.
          if (typeof decisionLogStore?.recordTradeOption === "function" && Number.isInteger(plan.week)) {
            await decisionLogStore.recordTradeOption(plan.rosterId, plan.week, tradeOptionRecord(plan.tradeTarget)).catch(() => null);
          }
          const fullBulletin = formatCoachPlan(plan, { compact: true }) + formatCoachSosBrief(plan.sos);
          // ?delta=1 (or the saved default): only what changed since the last bulletin; `notify` false = nothing to send.
          if (resolveDeltaMode(url.searchParams.get("delta"), coachSettings)) {
            const state = coachDecisionState(plan);
            const previous = await decisionLogStore.coachState(plan.rosterId).then(value => ({ value }), () => null);
            const delta = previous ? diffCoachStates(previous.value, state, { kickoffOf: kickoffLookup(playerValues.timingContext, plan.week), nearKickoffMs: coachSettings.nearKickoffHours * 3_600_000 })
              : { reset: "STATE_UNAVAILABLE", events: [], notify: true, since: null };
            const stored = await decisionLogStore.saveCoachState(plan.rosterId, state).then(() => true, () => false);
            const chat = fitTelegramMessage(formatCoachDelta(delta, { team: plan.team, owner: plan.owner, week: plan.week, fullBulletin, pageUrl: COACH_PAGE_URL }), { moreAt: COACH_PAGE_URL });
            return sendJson(response, 200, { ...plan, notify: delta.notify, delta: { ...delta, stateStored: stored }, message: chat.message, messageTruncated: chat.truncated, detailMessage });
          }
          const chat = fitTelegramMessage(fullBulletin, { moreAt: COACH_PAGE_URL });
          return sendJson(response, 200, { ...plan, message: chat.message, messageTruncated: chat.truncated, detailMessage });
        }
        sendJson(response, 200, { ...plan, message: detailMessage });
      } catch (error) {
        const isUnknownTeam = error.message.startsWith("Équipe Sleeper inconnue");
        sendJson(response, isUnknownTeam ? 404 : 502, { error: error.message });
      }
      return;
    }

    if (url.pathname === "/api/settings") {
      sendJson(response, 200, {
        metadata: LEAGUE_METADATA_2026,
        general: GENERAL_SETTINGS_2026,
        roster: ROSTER_SETTINGS_2026,
        scoring: SCORING_SETTINGS_2026,
        byeWeeks: BYE_WEEKS_2026
      });
      return;
    }

    try {
      let filePath = resolvePublicPath(publicRoot, url.pathname);
      if (!filePath) {
        response.writeHead(403);
        response.end();
        return;
      }
      const fileStat = await stat(filePath);
      if (fileStat.isDirectory()) filePath = resolve(filePath, "index.html");
      const finalStat = await stat(filePath);
      const extension = extname(filePath).toLowerCase();
      const cacheControl = url.pathname.startsWith("/coach/") ? "no-store" : extension === ".html" || extension === ".json"
        ? "no-cache"
        : "public, max-age=3600";
      response.writeHead(200, {
        "content-type": MIME_TYPES[extension] || "application/octet-stream",
        "content-length": finalStat.size,
        "cache-control": cacheControl,
        "x-content-type-options": "nosniff"
      });
      if (request.method === "HEAD") response.end();
      else createReadStream(filePath).pipe(response);
    } catch {
      response.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
      response.end("Not found");
    }
  });
}

function main() {
  const port = Number(process.env.PORT || 3000);
  // Latest FAAB calibration stored by the Tuesday job; the committed file stays the fallback.
  if (process.env.SUPABASE_URL && (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY)) {
    setAuctionCalibrationSource(async () => loadLatestCalibration(await createSupabaseFromEnv(), LEAGUE_METADATA_2026.season));
  }
  const server = createAppServer();
  server.listen(port, "0.0.0.0", () => {
    console.log(`Adineu Fantasy listening on port ${port}`);
  });
}

const isDirectExecution = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isDirectExecution) main();
