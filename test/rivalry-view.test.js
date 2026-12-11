import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildRivalryRecords, RIVALRY_PAIRS } from "../public/assets/rivalry-week.js";
import {
  rivalryPairKey,
  buildRivalryStatusModel,
  buildRivalryCardModel
} from "../public/assets/rivalry-view.js";

const matchupArchive = JSON.parse(readFileSync(new URL("../public/data/yahoo-matchups.json", import.meta.url), "utf8"));
const playoffArchive = JSON.parse(readFileSync(new URL("../public/data/yahoo-playoffs.json", import.meta.url), "utf8"));
const yahooHistory = JSON.parse(readFileSync(new URL("../public/data/yahoo-history.json", import.meta.url), "utf8"));

function allPlayoffGames() {
  const archived = playoffArchive.seasons.flatMap(season => season.games.map(game => ({
    year: season.year,
    winner: game.winner,
    loser: game.loser
  })));
  const managerForTeam = team => yahooHistory.managerHistory.find(profile => profile.seasons["2025"] === team)?.manager;
  const games2025 = yahooHistory.playoffs2025.map(game => ({
    year: 2025,
    winner: { manager: managerForTeam(game.winner), points: game.winnerPoints },
    loser: { manager: managerForTeam(game.loser), points: game.loserPoints }
  }));
  return [...archived, ...games2025];
}

test("buildRivalryStatusModel handles unavailable, pre_draft, and incomplete states without claiming proposal is applied", () => {
  const unavailable = buildRivalryStatusModel({ status: "unavailable", proposedRivalries: RIVALRY_PAIRS });
  assert.equal(unavailable.status, "unavailable");
  assert.equal(unavailable.matching, null);
  assert.match(unavailable.badge, /indisponible/i);
  assert.equal(unavailable.officialMatchups.length, 0);

  const preDraft = buildRivalryStatusModel({ status: "pre_draft", proposedRivalries: RIVALRY_PAIRS });
  assert.equal(preDraft.status, "pre_draft");
  assert.equal(preDraft.matching, 0);
  assert.match(preDraft.synthesis, /proposition à soumettre au groupe/i);

  const incomplete = buildRivalryStatusModel({
    status: "incomplete",
    liveMatchups: [{ managerA: "Birama", managerB: "Magatte", pointsA: 0, pointsB: 0 }],
    proposedRivalries: RIVALRY_PAIRS
  });
  assert.equal(incomplete.status, "incomplete");
  assert.equal(incomplete.matchCountLabel, "1 / 6 affiches attribuées");
});

test("buildRivalryStatusModel counts 0/6 through 6/6 matches accurately when Sleeper Week 8 is published", () => {
  // 0/6 matches
  const nonProposed = [
    { managerA: "Abdoulaye", managerB: "Ado", pointsA: 0, pointsB: 0 },
    { managerA: "Louis François", managerB: "Olivier", pointsA: 0, pointsB: 0 },
    { managerA: "Babacar", managerB: "Birama", pointsA: 0, pointsB: 0 },
    { managerA: "Tamsir", managerB: "Magatte", pointsA: 0, pointsB: 0 },
    { managerA: "Marius", managerB: "Mat", pointsA: 0, pointsB: 0 },
    { managerA: "Moussé", managerB: "Oumar", pointsA: 0, pointsB: 0 }
  ];
  const zeroMatch = buildRivalryStatusModel({
    status: "published",
    liveMatchups: nonProposed,
    proposedRivalries: RIVALRY_PAIRS
  });
  assert.equal(zeroMatch.matching, 0);
  assert.equal(zeroMatch.matchCountLabel, "0 / 6 correspondances");
  assert.ok(zeroMatch.officialMatchups.every(m => !m.matchesProposal));

  // 2/6 matches (including reversed manager order)
  const partialMatchups = [
    { managerA: "Magatte", managerB: "Birama", pointsA: 120.5, pointsB: 118.2 },
    { managerA: "Mat", managerB: "Oumar", pointsA: 0, pointsB: 0 },
    { managerA: "Abdoulaye", managerB: "Ado", pointsA: 0, pointsB: 0 },
    { managerA: "Louis François", managerB: "Olivier", pointsA: 0, pointsB: 0 },
    { managerA: "Babacar", managerB: "Marius", pointsA: 0, pointsB: 0 },
    { managerA: "Tamsir", managerB: "Moussé", pointsA: 0, pointsB: 0 }
  ];
  const twoMatch = buildRivalryStatusModel({
    status: "published",
    liveMatchups: partialMatchups,
    proposedRivalries: RIVALRY_PAIRS,
    liveRivalryCount: 1
  });
  assert.equal(twoMatch.matching, 2);
  assert.equal(twoMatch.officialMatchups[0].matchesProposal, true);
  assert.equal(twoMatch.officialMatchups[0].hasScore, true);
  assert.equal(twoMatch.officialMatchups[1].matchesProposal, true);
  assert.equal(twoMatch.officialMatchups[1].hasScore, false);
  assert.match(twoMatch.trackerNote, /1\/6 rivalités mises à jour/);

  // 6/6 matches
  const allSix = RIVALRY_PAIRS.map(p => ({ managerA: p.managerB, managerB: p.managerA, pointsA: 0, pointsB: 0 }));
  const fullMatch = buildRivalryStatusModel({
    status: "published",
    liveMatchups: allSix,
    proposedRivalries: RIVALRY_PAIRS
  });
  assert.equal(fullMatch.matching, 6);
  assert.equal(fullMatch.officialMatchKeys.size, 6);
  assert.match(fullMatch.synthesis, /intégralité des 6 affiches/);
});

test("buildRivalryCardModel exposes accessible date and score for every recent meeting and keeps playoffs separate", () => {
  const liveMeetings = [{ managerA: "Magatte", managerB: "Birama", pointsA: 105.4, pointsB: 98.2, week: 4, year: 2026 }];
  const records = buildRivalryRecords(matchupArchive, allPlayoffGames(), liveMeetings);
  const biramaMagatte = records.find(r => r.managerA === "Birama");
  const officialKeys = new Set([rivalryPairKey({ managerA: "Birama", managerB: "Magatte" })]);

  const card = buildRivalryCardModel(biramaMagatte, 3, { officialMatchKeys: officialKeys });
  assert.equal(card.numberLabel, "04");
  assert.equal(card.isOfficialWeek8, true);
  assert.equal(card.has2026, true);
  assert.equal(card.games, 11);
  assert.equal(card.winsA, 6);
  assert.equal(card.winsB, 5);
  assert.equal(card.playoffs.games, 3);
  assert.equal(card.playoffs.label, "3—0 (3 matchs)");

  // All 5 recent games carry visible date, V/D/N code, and formatted score without hover
  assert.equal(card.recentGames.length, 5);
  const latest = card.recentGames.at(-1);
  assert.equal(latest.dateLabel, "2026 S4");
  assert.equal(latest.code, "D");
  assert.equal(latest.isLive2026, true);
  assert.equal(latest.winnerLabel, "Magatte");
  assert.match(latest.scoreLabel, /98,20–105,40/);
});
