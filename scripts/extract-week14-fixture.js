// Builds test/fixtures/week14-2026-replay.json from a full local decision snapshot (output/, ignored).
// Usage: node scripts/extract-week14-fixture.js output/decision-snapshots/2026-12-10-s14-t0z.json
import { readFileSync, writeFileSync } from "node:fs";

const [input] = process.argv.slice(2);
if (!input) throw Error("Usage: extract-week14-fixture.js SNAPSHOT.json");
const snapshot = JSON.parse(readFileSync(input, "utf8"));
const { inputs } = snapshot;
const wanted = ["Tyler Higbee", "Darnell Mooney"];
const market = inputs.marketRows.filter(row => wanted.includes(row.name));
const kicker = inputs.marketRows.filter(row => row.position === "K" && Number.isFinite(row.effectivePpg)).sort((a, b) => b.effectivePpg - a.effectivePpg)[0];
if (kicker) market.push(kicker);
// Pace maps cover the whole evaluated pool: keep the roster and the excerpted candidates only.
const keep = new Set([...inputs.fitContext.myPlayers.map(player => String(player.sleeperId)), ...market.map(row => String(row.sleeperId))]);
const pick = map => Object.fromEntries(Object.entries(map).filter(([id]) => keep.has(id)));
const fitContext = { ...inputs.fitContext, paceById: pick(inputs.fitContext.paceById), weeklyPaceById: pick(inputs.fitContext.weeklyPaceById) };
const fixture = {
  meta: { description: "Excerpt of the decision snapshot collected on 2026-12-10 (S14) for roster t0z: archived fitContext + three free agents. Sleeper data as published that day; regression input only.",
    capturedAsOf: inputs.capturedAt, snapshotReportHash: snapshot.reportHash, inputsHash: snapshot.inputsHash, generator: "scripts/extract-week14-fixture.js" },
  week: inputs.week, season: inputs.season, fitContext, marketRows: market
};
writeFileSync(new URL("../test/fixtures/week14-2026-replay.json", import.meta.url), `${JSON.stringify(fixture)}\n`);
console.log(JSON.stringify({ market: market.map(row => row.name), bytes: JSON.stringify(fixture).length }));
