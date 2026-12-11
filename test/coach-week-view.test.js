import test from 'node:test';
import assert from 'node:assert/strict';
import { renderWeeklyRoster, renderWeeklyMoves } from '../public/assets/coach-week-view.js';
const player = (id,name) => ({sleeperId:id,name,position:'WR',weekProjection:10,rosPpg:9,usageScore:70});
test('suggested roster moves a bench player into the numbered WR slot and returns the cut to bench', () => {
  const old=player('old','Wicks'), stay=player('stay','Downs'), incoming=player('new','Puka');
  const plan={week:5,roster:{starters:[{slot:'WR',player:old},{slot:'WR',player:stay}],bench:[incoming],ir:[]},
    lineup:{optimal:{changes:[{slot:'WR1',in:incoming,out:old}]}}};
  const html=renderWeeklyRoster(plan,true);
  assert.match(html, /WR1<\/td><td><strong>Puka/);
  assert.equal((html.match(/<strong>Wicks/g)||[]).length,1);
  assert.match(html, /Banc[\s\S]*<strong>Wicks/);
});
test('unpriced ceilings stay unknown and unsafe names are escaped', () => {
  const html=renderWeeklyMoves({waiverActions:{CLAIM_IF_CHEAP:[{name:'<script>bad</script>',dropCandidate:{name:'RB',sleeperId:'r'},suggestedBid:null,maxForTeam:null,dropCostComponents:{unpricedCutPotential:true}}]}});
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /Claim · non déterminé/);
  assert.match(html, /Potentiel de la coupe non chiffré/);
});
test('missing projections distinguish a bye from source failure and absent player', () => {
  const html=renderWeeklyMoves({projectionDiagnostics:[{name:'P',week:7,cause:'PLAYER_MISSING'},{name:'Q',week:8,cause:'LOAD_FAILED'}]});
  assert.match(html,/joueur absent des projections publiées/);
  assert.match(html,/chargement de la source échoué/);
});

test('missing projections collapse into one line per player with week ranges, roster first', () => {
  const rows=[7,8,9,10,12,13,14].map(week=>({playerId:'g',name:'Blake Grupe',week,cause:'PLAYER_MISSING',scope:'candidates'}));
  const html=renderWeeklyMoves({projectionDiagnostics:[...rows,{playerId:'c',name:'Jonah Coleman',week:6,cause:'PLAYER_MISSING',scope:'roster'}],coherence:{warnings:[{message:'w'}]}});
  assert.match(html,/Données à vérifier \(1 alerte · 2 joueurs sans projection\)/);
  assert.match(html,/Candidat · Blake Grupe · S7–S10, S12–S14/);
  assert.ok(html.indexOf('Ton roster · Jonah Coleman · S6')<html.indexOf('Blake Grupe'));
});

test('moves show fallback claims once and retain injury alerts', () => {
  const primary={playerId:'a',name:'A'}, fallback={playerId:'b',name:'B'};
  const html=renderWeeklyMoves({acquisitionPlan:{steps:[primary],claimPortfolio:{alternativeClaimGroups:[{claims:[primary,fallback]}]}},lineup:{alerts:[{slot:'RB',reason:'Questionable',advice:'Surveiller Love'}]}});
  assert.equal((html.match(/<strong>A<\/strong>/g)||[]).length,1);
  assert.match(html,/<strong>B<\/strong>/);
  assert.match(html,/choisir un seul ajout/);
  assert.match(html,/Surveiller Love/);
});

test('F1: lineup comparison only with a real reading; move summary carries status, gain and cost', () => {
  const p=player('p','Puka');
  const base={week:14,roster:{starters:[{slot:'WR',player:p}],bench:[],ir:[]}};
  assert.doesNotMatch(renderWeeklyRoster({...base,lineup:{optimal:{changes:[]}}}),/Changements de la semaine/,'no covered flag, no comparison');
  assert.match(renderWeeklyRoster({...base,lineup:{optimal:{covered:false,changes:[]}}}),/non déterminés/);
  assert.match(renderWeeklyRoster({...base,lineup:{optimal:{covered:true,gain:0,currentTotal:101.2,optimalTotal:101.2,changes:[],movementGroups:[]}}}),/Aucun changement/);
  const html=renderWeeklyMoves({acquisitionPlan:{steps:[{playerId:'a',name:'A',recommendedAction:'CLAIM_IF_CHEAP',suggestedBid:7,netGainTotal:12.34,horizonWeeks:3,dropCandidate:{name:'Cut',sleeperId:'c'}},{playerId:'b',name:'B',recommendedAction:'ADD_NOW',netGainTotal:null,dropCandidate:{name:'Cut',sleeperId:'c'}}]}});
  const [summaryA]=html.match(/<summary><strong>A<\/strong>[\s\S]*?<\/summary>/);
  assert.match(summaryA,/Claim · 7 \$/);
  assert.match(summaryA,/data-coach-decision-status/);
  assert.match(summaryA,/Gain net \+12\.3 pts sur 3 sem/);
  assert.match(html,/<summary><strong>B<\/strong>[\s\S]*?Gain net non déterminé/);
  assert.match(html,/Alternatives sur la même coupe/);
});
