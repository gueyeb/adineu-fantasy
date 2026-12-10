import test from "node:test";
import assert from "node:assert/strict";
import { formatAge, freshnessLabel, renderFreshness } from "../public/assets/freshness.js";

const now = Date.parse("2026-12-10T17:00:00Z"); // 18:00 Paris

test("ages read naturally", () => {
  assert.equal(formatAge(10), "à l’instant");
  assert.equal(formatAge(180), "il y a 3 min");
  assert.equal(formatAge(2 * 3600 + 5 * 60), "il y a 2 h 05");
  assert.equal(formatAge(3 * 86400), "il y a 3 jours");
});

test("same day shows the Paris time, older reads the date", () => {
  assert.match(freshnessLabel("2026-12-10T16:57:00Z", { now }).text, /^Sleeper · lu à 17:57 \(il y a 3 min, heure de Paris\)$/);
  assert.match(freshnessLabel("2026-12-08T09:00:15Z", { now, verb: "mis à jour" }).text, /mis à jour le 08\/12 à 10:00 \(il y a 2 jours/);
});

test("stale only past the given threshold", () => {
  assert.equal(freshnessLabel("2026-12-10T16:57:00Z", { now, staleAfterSeconds: 120 }).stale, true);
  assert.equal(freshnessLabel("2026-12-10T16:59:30Z", { now, staleAfterSeconds: 120 }).stale, false);
  assert.match(renderFreshness("2026-12-10T16:57:00Z", { now, staleAfterSeconds: 120 }), /freshness-stale.*peut être périmé/);
});

test("an unknown timestamp is said, never replaced by now", () => {
  const label = freshnessLabel(null, { now, source: "Scores Sleeper" });
  assert.equal(label.text, "Scores Sleeper · heure de lecture inconnue");
  assert.equal(label.stale, true);
  assert.doesNotMatch(renderFreshness("nope", { now }), /data-asof/);
});

test("source text is escaped", () => {
  assert.doesNotMatch(renderFreshness("2026-12-10T16:57:00Z", { now, source: "<b>x</b>" }), /<b>x<\/b>/);
});
