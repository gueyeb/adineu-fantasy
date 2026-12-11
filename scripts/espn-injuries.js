/**
 * ESPN league-wide injury report (keyless, one request for all 32 teams).
 * Used only to recognize a season-ending absence; nothing else is inferred from it.
 */
export const ESPN_INJURIES_URL = 'https://site.api.espn.com/apis/site/v2/sports/football/nfl/injuries';

const SEASON_OVER = /season-ending|for the (?:rest|remainder) of the (?:\d{4} )?(?:regular )?season|out for the season|done for the season|end(?:s|ed)? his (?:\d{4} )?season/i;
// A hedge, a negation or a conditional means the season is not confirmed over.
const HEDGE = /\b(?:could|may|might|likely|possibl\w*|potential\w*|fear\w*|avoid\w*|not|n't|question\w*|unless|if|whether|risk|chance|aiming|hope\w*|expected to return)\b/i;
const ABSENT = new Set(['Injured Reserve', 'Out']);
const espnIdOf = athlete => athlete?.links?.map(link => /\/id\/(\d+)\//.exec(link.href || '')?.[1]).find(Boolean) ?? (athlete?.id ? String(athlete.id) : null);

// ESPN team id -> Sleeper team code (ids are stable; 31 and 32 do not exist).
const ESPN_TEAM = { 1: 'ATL', 2: 'BUF', 3: 'CHI', 4: 'CIN', 5: 'CLE', 6: 'DAL', 7: 'DEN', 8: 'DET', 9: 'GB', 10: 'TEN', 11: 'IND', 12: 'KC', 13: 'LV', 14: 'LAR', 15: 'MIA', 16: 'MIN',
  17: 'NE', 18: 'NO', 19: 'NYG', 20: 'NYJ', 21: 'PHI', 22: 'ARI', 23: 'PIT', 24: 'LAC', 25: 'SF', 26: 'SEA', 27: 'TB', 28: 'WAS', 29: 'CAR', 30: 'JAX', 33: 'BAL', 34: 'HOU' };
const nameKey = name => String(name || '').toLowerCase().replace(/[^a-z ]/g, '').replace(/\b(jr|sr|ii|iii|iv|v)\b/g, '').replace(/\s+/g, ' ').trim();

/** ESPN id first; else the same full name on the same NFL team with exactly one candidate. Never a name alone. */
export function matchEspnPlayer(row, index, byEspn = null) {
  const direct = (byEspn ?? new Map([...index].filter(([, p]) => p.espnId).map(([id, p]) => [p.espnId, id]))).get(row.espnId);
  if (direct) return { playerId: direct, matchedBy: 'espn_id' };
  if (!row.nflTeam) return null;
  const candidates = [...index].filter(([, p]) => p.active !== false && p.nflTeam === row.nflTeam && nameKey(p.name) === nameKey(row.name));
  return candidates.length === 1 ? { playerId: candidates[0][0], matchedBy: 'name+team' } : null;
}

export function parseEspnInjuries(payload) {
  if (!Array.isArray(payload?.injuries)) throw Error('ESPN injuries payload invalid');
  return payload.injuries.flatMap(team => (team.injuries || []).map(row => ({
    nflTeam: ESPN_TEAM[team.id] ?? null, espnId: espnIdOf(row.athlete), name: row.athlete?.displayName ?? null, lastName: row.athlete?.lastName ?? null,
    status: row.status ?? null, date: row.date ?? null, returnDate: row.details?.returnDate ?? null,
    text: [row.shortComment, row.longComment].filter(Boolean).join(' ')
  }))).filter(row => row.espnId);
}

/**
 * Season over only when all three agree: ESPN lists him absent (IR/Out), ESPN's return date
 * falls after the fantasy final, and a sentence about him (his name, or He/His) states it without hedge.
 * A teammate's note mentioning his injury does not count: it fails the status test.
 */
export function seasonEndingEvidence(row, { fantasyEndsAt }) {
  const end = Date.parse(fantasyEndsAt), back = Date.parse(row.returnDate);
  if (!ABSENT.has(row.status)) return null;
  if (!Number.isFinite(end) || !Number.isFinite(back) || back <= end) return null;
  const sentences = row.text.split(/(?<=[.!?])\s+/);
  const about = sentence => (row.lastName && sentence.includes(row.lastName)) || /^(?:He|His)\b/.test(sentence.trim());
  const sentence = sentences.find(s => SEASON_OVER.test(s) && about(s) && !HEDGE.test(s));
  return sentence ? { sentence: sentence.trim().slice(0, 300), returnDate: row.returnDate, status: row.status } : null;
}
