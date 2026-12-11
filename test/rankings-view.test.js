import test from "node:test";
import assert from "node:assert/strict";
import { renderRankingsTable } from "../public/assets/rankings-view.js";

const row = extra => ({ rank: 1, tier: 1, name: "A", position: "WR", nflTeam: "DAL", holder: "Boukki", projection: 15, floor: 8, ceiling: 24, boomPct: 31.4, bustPct: 12, injuryStatus: null, matchup: { opponent: "PHI", label: "difficile", rank: 3 }, ...extra });

test("G2: four columns, range on one scale, values in text, ranks untouched", () => {
  const html = renderRankingsTable([row(), row({ rank: 2, name: "B", projection: 10, floor: 4, ceiling: 12, holder: null })], { position: "WR" });
  assert.equal((html.match(/<th scope="col"/g) || []).length, 4);
  assert.match(html, /left:33\.3%;width:calc\(100\.0% - 33\.3%\)/, "A spans 8–24 on a 24-pt scale");
  assert.match(html, /left:62\.5%/, "A projection mark");
  assert.match(html, /8,0 – 24,0 · Boom 31 % · Bust 12 %/);
  assert.match(html, /DAL · PHI · difficile #3/);
  assert.match(html, /Free agent/);
  assert.match(html, /atteindre 20 pts ou plus \/ 6 pts ou moins \(seuils WR\)/);
  assert.ok(html.indexOf(">A<") < html.indexOf(">B<"));
});

test("G2: missing or inconsistent range draws no bar; statuses and empty filter stay explicit", () => {
  const html = renderRankingsTable([row({ floor: null }), row({ name: "C", floor: 20, ceiling: 10 }), row({ name: "<x>", injuryStatus: "Questionable" })], { position: "FLEX" });
  assert.equal((html.match(/class="rk-range"/g) || []).length, 1);
  assert.equal((html.match(/Fourchette non disponible/g) || []).length, 2);
  assert.match(html, /&lt;x&gt;<\/strong> <span class="rk-status">Questionable/);
  assert.match(renderRankingsTable([], { position: "K" }), /Aucun joueur dans ce filtre/);
});
