import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseEspnInjuries, seasonEndingEvidence, matchEspnPlayer, ESPN_INJURIES_URL } from '../scripts/espn-injuries.js';
import { createPlayerIntelligenceService } from '../scripts/player-intelligence-service.js';
import { createPlayerIntelligenceStore, intelligenceEvidence, applyPlayerIntelligence } from '../scripts/player-intelligence.js';

const feed = JSON.parse(readFileSync(new URL('./fixtures/espn-injuries-2026-12-11.json', import.meta.url)));
const fantasyEndsAt = '2027-01-05T06:00:00Z';
const verdicts = Object.fromEntries(parseEspnInjuries(feed).map(row => [row.name, Boolean(seasonEndingEvidence(row, { fantasyEndsAt }))]));

test('ESPN season-ending: IR + return after the final + plain sentence about the player', () => {
  assert.equal(verdicts['David Montgomery'], true);
  assert.equal(verdicts['Jalen Hurts'], true);
  // Teammate note mentioning Montgomery's injury: Active, never confirmed.
  assert.equal(verdicts['Woody Marks'], false);
  // IR but ESPN's return date (S17) is before the final.
  assert.equal(verdicts['Kenny Gainwell'], false);
  // Questionable, "for the remainder of the season" about practice reps.
  assert.equal(verdicts['Mike Evans'], false);
});

test('a hedged or contradicted sentence never confirms', () => {
  const base = { status: 'Injured Reserve', lastName: 'Doe', returnDate: '2027-02-15', text: '' };
  assert.equal(seasonEndingEvidence({ ...base, text: 'Doe could miss the rest of the season.' }, { fantasyEndsAt }), null);
  assert.equal(seasonEndingEvidence({ ...base, text: 'Doe avoided a season-ending injury.' }, { fantasyEndsAt }), null);
  assert.equal(seasonEndingEvidence({ ...base, returnDate: null, text: 'Doe suffered a season-ending injury.' }, { fantasyEndsAt }), null);
  assert.ok(seasonEndingEvidence({ ...base, text: 'Doe suffered a season-ending injury.' }, { fantasyEndsAt }));
});

test('collector writes CONFIRMED season-ending INJURY for fantasy players only, matched by ESPN id', async () => {
  const now = Date.parse('2026-12-11T20:00:00Z');
  const index = new Map([
    ['5892', { id: '5892', name: 'David Montgomery', position: 'RB', nflTeam: 'HOU', injuryStatus: 'IR', espnId: '4035538' }],
    ['marks', { id: 'marks', name: 'Woody Marks', position: 'RB', nflTeam: 'HOU', injuryStatus: null, espnId: (parseEspnInjuries(feed).find(r => r.name === 'Woody Marks') || {}).espnId }],
    ['cb', { id: 'cb', name: 'Chris Johnson', position: 'CB', nflTeam: 'SF', espnId: '4869579' }]
  ]);
  const fetchImpl = async url => ({ ok: true, json: async () => url === ESPN_INJURIES_URL ? feed : { season: '2026', week: 14, display_week: 14 } });
  const getSchedule = async () => [{ week: 17, kickoffAt: '2027-01-04T01:20:00Z' }, { week: 16, kickoffAt: '2026-12-28T01:20:00Z' }];
  const directory = await mkdtemp(join(tmpdir(), 'adineu-espn-'));
  const store = createPlayerIntelligenceStore({ directory, now: () => now });
  try {
    const service = createPlayerIntelligenceService({ store, getIndex: async () => index, getSchedule, fetchImpl, now: () => now, leagueId: 'L' });
    const result = await service.collectInjuries();
    assert.deepEqual(result.seasonEnding, ['David Montgomery']);
    assert.equal(result.shouldRecompute, true);
    assert.equal((await service.collectInjuries()).status, 'INJURY_SOURCE_COOLDOWN');
    const rows = (await store.load()).observations;
    const scope = { leagueId: 'L', season: 2026, targetWeek: 14, now };
    assert.equal(intelligenceEvidence(rows, scope).eventsById['5892'].seasonEndingConfirmed, true);
    assert.equal(applyPlayerIntelligence(index, rows, scope).get('5892').injuryStatus, 'Out');
  } finally { await rm(directory, { force: true, recursive: true }); }
});

test('without a Sleeper ESPN id: same name and NFL team, single candidate only', () => {
  const penix = parseEspnInjuries(feed).find(row => row.name === 'Michael Penix Jr.');
  assert.equal(penix.nflTeam, 'ATL');
  const index = new Map([['11559', { id: '11559', name: 'Michael Penix', position: 'QB', nflTeam: 'ATL', espnId: null }]]);
  assert.deepEqual(matchEspnPlayer(penix, index), { playerId: '11559', matchedBy: 'name+team' });
  assert.equal(matchEspnPlayer(penix, new Map([['x', { id: 'x', name: 'Michael Penix', position: 'QB', nflTeam: 'MIN' }]])), null);
  index.set('dup', { id: 'dup', name: 'Michael Penix Jr.', position: 'QB', nflTeam: 'ATL' });
  assert.equal(matchEspnPlayer(penix, index), null);
});
