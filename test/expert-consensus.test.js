import test from "node:test";
import assert from "node:assert/strict";
import { parseRosEcrData, matchRosRanks, buildExpertConsensus, formatExpertConsensus } from "../public/assets/expert-consensus.js";

const page = data => `<script>var ecrData = ${JSON.stringify(data)};</script>`;
const ros = { sport: "NFL", ranking_type_name: "ros", year: "2026", position_id: "WR", scoring: "PPR", total_experts: 4, last_updated: "12/09",
  players: [{ player_name: "Darnell Mooney", player_team_id: "NYG", player_position_id: "WR", rank_ecr: 30 }] };

test("ROS ECR contract: season, position, PPR and ranking type are checked", () => {
  assert.equal(parseRosEcrData(page(ros), { season: 2026, position: "WR" }).players.length, 1);
  assert.throws(() => parseRosEcrData(page({ ...ros, ranking_type_name: "weekly" }), { season: 2026, position: "WR" }), /CONTRACT/);
  assert.throws(() => parseRosEcrData(page({ ...ros, scoring: "STD" }), { season: 2026, position: "WR" }), /CONTRACT/);
  assert.throws(() => parseRosEcrData("<html></html>", { season: 2026, position: "WR" }), /MISSING/);
});

test("ROS ranks match one Sleeper player by name + team + position, never by name alone", () => {
  const index = new Map([["7090", { name: "Darnell Mooney", nflTeam: "NYG", position: "WR" }], ["1", { name: "Twin", nflTeam: "NYJ", position: "WR" }], ["2", { name: "Twin", nflTeam: "NYJ", position: "WR" }]]);
  const { ranks, unmatched } = matchRosRanks([{ name: "Darnell Mooney", team: "NYG", position: "WR", rank: 30 }, { name: "Twin", team: "NYJ", position: "WR", rank: 5 }, { name: "Nobody", team: "NYG", position: "WR", rank: 9 }], index);
  assert.deepEqual(ranks.map(row => row.sleeperId), ["7090"]);
  assert.equal(unmatched, 2);
});

test("divergences: expert-startable free agents the engine leaves out, ignores or finds no gain for (ADIN-22)", () => {
  const rank = (sleeperId, position, value) => ({ sleeperId, name: sleeperId, position, rank: value });
  const consensus = buildExpertConsensus({
    ros: { ranks: [rank("absent", "WR", 20), rank("ignored", "RB", 10), rank("useful", "WR", 25), rank("nogain", "TE", 8), rank("deep", "WR", 80), rank("mine", "QB", 3)], lastUpdated: "12/09", totalExperts: 4 },
    boardRows: [
      { sleeperId: "ignored", waiver: { decision: { recommendedAction: "IGNORE" }, fit: { netGainTotal: 0 } } },
      { sleeperId: "useful", waiver: { decision: { recommendedAction: "CLAIM_IF_CHEAP" }, fit: { netGainTotal: 3 } } },
      { sleeperId: "nogain", waiver: { decision: { recommendedAction: "WATCH" }, fit: { netGainTotal: -0.7 } } }
    ],
    rosteredIds: new Set(["mine"])
  });
  assert.equal(consensus.affectsDecision, false);
  assert.deepEqual(consensus.divergences.map(row => [row.sleeperId, row.status]),
    [["ignored", "ENGINE_IGNORE"], ["absent", "ABSENT_FROM_BOARD"], ["nogain", "NO_POSITIVE_NET_GAIN"]]);
  const text = formatExpertConsensus(consensus);
  assert.match(text, /ne change aucune décision/);
  assert.match(text, /ignored RB — rang expert RB10 ; IGNORE pour le moteur \(net 0 pt\)/);
  assert.equal(buildExpertConsensus({ ros: null }).status, "UNAVAILABLE");
  assert.match(formatExpertConsensus(buildExpertConsensus({ ros: null })), /Indisponible/);
});
