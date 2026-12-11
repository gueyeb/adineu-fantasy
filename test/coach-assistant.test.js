import test from "node:test";
import assert from "node:assert/strict";
import { buildCoachPlan, formatCoachPlan, normalizeCoachPreferences } from "../scripts/coach-assistant.js";
import { once } from "node:events";
import { createAppServer } from "../server.js";

test("coach plan combines lineup, waiver and trade actions for one week", () => {
  const plan = buildCoachPlan({
    decisionContext: {
      week: 2, dataThroughWeek: 1,
      league: { teams: 12 },
      myTeam: { rosterId: 1, teamName: "Boukki", owner: "t0z", record: { wins: 1, losses: 0, ties: 0 }, standingsRank: 3, faab: { remaining: 497, budget: 1000 } },
      strategyState: { playoffUrgency: "LOW", faabPosture: "MODERATE", benchFlexibility: "LOW" },
      lineup: { alerts: [{ slot: "RB", reason: "Out" }], optimal: { gain: 3.2, changes: [{ slot: "RB", in: { name: "Bench RB" }, out: { name: "Injured RB" }, gain: 3.2 }] } },
      waiverActions: { ADD_NOW: [{ sleeperId: "fa", name: "Runner", position: "RB", decisionClass: "STARTER_UPGRADE", recommendedAction: "ADD_NOW", netGain: 2, maxForTeam: 105, dropCandidate: { name: "Bench WR" }, interpretation: "Upgrade" }], CLAIM_IF_CHEAP: [], WATCH: [] },
      teamDiagnosis: { dropCandidates: [{ name: "Bench WR", totalCostPerWeek: 0.4 }] },
      modelCoverage: { degraded: false }
    },
    trades: { results: [{ proposals: [{ partnerName: "Rival", title: "Upgrade RB" }] }] }
  });
  assert.equal(plan.week, 2);
  assert.deepEqual(plan.priorities.map(item => item.type), ["LINEUP", "WAIVERS", "TRADE"]);
  assert.match(formatCoachPlan(plan), /• Runner \(RB\) · [^\n]+\n  Coût : coupe Bench WR · max 105 \$\n  Gain : net 2 pt\/sem sur le rôle/);
  assert.match(formatCoachPlan(plan), /Bench RB à la place de Injured RB/);
});

test("coach preferences accept only known statuses and bounded player keys", () => {
  assert.deepEqual(normalizeCoachPreferences({ p1: "KEEP", p2: "DELETE", ["x".repeat(81)]: "SHOP" }), { p1: "KEEP" });
});

test("coach explains blocked watch targets and excludes incoming players already owned", () => {
  const plan = buildCoachPlan({ decisionContext: {
    week: 5, league: { teams: 12 }, myTeam: { teamName: 'Boukki', record: { wins: 1, losses: 3 },
      bench: [{ sleeperId: 'dj', name: 'DJ Moore' }] },
    waiverActions: { WATCH: [{ name: 'Harris', position: 'WR', actionBlockers: ['INCOMPLETE_HORIZON', 'ROLE_UNCONFIRMED'] }] }
  }, trades: { results: [{ proposals: [{ partnerName: 'Other', title: 'Receive DJ', receive: [{ sleeperId: 'dj' }] }] }] } });
  assert.equal(plan.tradeTarget, null);
  assert.ok(plan.snapshotIssues.includes('TRADE_RECEIVE_ALREADY_OWNED'));
  const text = formatCoachPlan(plan);
  assert.match(text, /projections incomplètes sur la durée du rôle/);
  assert.match(text, /promotion non confirmée/);
  assert.doesNotMatch(text, /INCOMPLETE_HORIZON|Scénarios alternatifs|TRADE À EXPLORER/);
});

test("coach API is hidden without its private bearer token", async t => {
  const server = createAppServer({ coachToken: "private-test-token" });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/coach?team=t0z`);
  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), { error: "Not found" });
});

test("coach API serves the private n8n workflow with the correct token", async t => {
  const server = createAppServer({
    coachToken: "private-test-token",
    getContext: async () => ({
      week: 2, league: { teams: 12, playoffTeams: 8, rosterSettings: { starters: {}, benchSlots: 6, reserveSlots: 1 } },
      myTeam: { rosterId: 1, teamName: "Boukki", owner: "t0z", starters: [], bench: [], ir: [], record: { wins: 1, losses: 0 }, standingsRank: 3, faab: { remaining: 497, budget: 1000 } }
    }),
    getInjuryStatuses: async () => new Map(),
    getPlayerValues: async () => ({ byId: new Map(), weeklyProjections: {} }),
    getFreeAgents: async options => ({ lastCompletedWeek: 1, byPosition: {}, receivedTeam: options.team }),
    getMatchupContext: async () => null,
    analyze: async () => ({ results: [{ proposals: [] }] })
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/coach?team=t0z`, {
    headers: { authorization: "Bearer private-test-token" }
  });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.week, 2);
  assert.equal(body.teamState.faab.remaining, 497);
});

test('coach separates an empty slot from a small projected lineup edge', () => {
  const plan = buildCoachPlan({ decisionContext: { week: 5, league: { teams: 12 }, myTeam: { teamName: 'Boukki' },
    lineup: { optimal: { gain: 11.3, changes: [
      { slot: 'WR2', in: { name: 'Downs' }, out: null, gain: 10.7 },
      { slot: 'FLEX', in: { name: 'Moore' }, out: { name: 'Kamara' }, gain: 0.6 }
    ] } } }, trades: { results: [] } });
  const text = formatCoachPlan(plan);
  assert.match(text, /Compléter WR2/);
  assert.match(text, /Choix proche — FLEX/);
  assert.match(text, /santé\/rôle à confirmer/);
});

test("Coach preserves original availability timestamp and decision facts without using generation time as evidence", () => {
  const availabilityAsOf = '2026-10-28T07:00:00Z';
  const plan = buildCoachPlan({ trades: { results: [] }, decisionContext: { availabilityAsOf, week: 8, league: { teams: 12 }, myTeam: { teamName: 'Boukki', record: {} },
    waiverActions: { ADD_NOW: [{ name: 'A', position: 'WR', recommendedAction: 'ADD_NOW', legalTransaction: true, horizonCovered: true,
      decision: { actionBlockers: [], confirmation: 'CONFIRM_IN_SLEEPER' }, availability: { availability: 'FREE_AGENT', canAddNow: true, verified: false, availabilitySource: 'LEAGUE_RULES_INFERRED' } }] } } });
  assert.equal(plan.availabilityAsOf, availabilityAsOf);
  assert.equal(plan.waiverActions.ADD_NOW[0].presentationFacts.confirmation, 'CONFIRM_IN_SLEEPER');
  const fresh = formatCoachPlan(plan, { now: Date.parse(availabilityAsOf) });
  assert.match(fresh, /Confirmer la disponibilité avant ajout/);
  assert.ok(!fresh.includes('AJOUTER MAINTENANT'));
  assert.match(formatCoachPlan(plan, { now: Date.parse(availabilityAsOf) + 300001 }), /Rapport à rafraîchir/);
});

test("F2: each plan step keeps player, cut, status, cost, gain, period and dependencies on short lines", () => {
  const base = { week: 14, team: "Boukki", owner: "t0z", teamState: { record: { wins: 7, losses: 6 }, rank: 6, leagueTeams: 12, faab: { remaining: 40 }, playoffUrgency: "MODERATE" },
    lineup: { alerts: [], optimal: null }, snapshotIssues: [], waiverActions: { ADD_NOW: [], CLAIM_IF_CHEAP: [] }, watchlist: [], priorities: [], availabilityAsOf: null };
  const step = (name, extra) => ({ playerId: name, name, recommendedAction: "CLAIM_IF_CHEAP", suggestedBid: 6, dropCandidate: { name: "Cut" }, budgetAfter: 34, netGainTotal: 9.5, horizonWeeks: 3, targetWeekDelta: 2.1, dependsOnPlayerIds: [], ...extra });
  const plan = { ...base, acquisitionPlan: { steps: [step("A"), step("B", { recommendedAction: "ADD_NOW", dropCandidate: null, dependsOnPlayerIds: ["A"], preferenceOverridden: true, preferencePenaltyTotal: 4 })], reservedFaab: 6 } };
  const text = formatCoachPlan(plan);
  assert.match(text, /• A · [^\n]+ · claim, réserver 6 \$\n  Coût : coupe Cut · budget après 34 \$\n  Gain : marginal 9\.5 pts sur 3 sem\. \(S14 : 2\.1 pts/);
  assert.match(text, /• B · [^\n]+ · ajout libre\n  Coût : coupe place libre/);
  assert.match(text, /  Conditions : préférence temporaire dépassée \(4 points d’utilité\) ; suppose les ajouts précédents \(A\)/);
  assert.doesNotMatch(text.split("\n").find(line => line.startsWith("• A")), /Conditions/, "no empty conditions line");
  assert.ok(text.split("\n").every(line => line.length <= 200), "no very long line");
  const refused = formatCoachPlan({ ...plan, publishable: false, coherence: { warnings: [{ category: "CALCULATION_INCONSISTENCY", code: "X", message: "écart" }], decisionStatus: { status: "BLOCKED", reasons: [] } } });
  assert.match(refused, /NON publiable[\s\S]*X — écart/);
  assert.match(formatCoachPlan({ ...base, priorities: [{ type: "HOLD" }] }), /Aucun mouvement prioritaire/);
});
