import test from "node:test";
import assert from "node:assert/strict";
import { loadSavedTeam, saveSavedTeam, matchesSavedTeam, SAVED_TEAM_STORAGE_KEY } from "../public/assets/team-preference.js";

function withMockStorage(fn) {
  const store = new Map();
  const prev = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: key => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: key => store.delete(key)
  };
  try {
    return fn(store);
  } finally {
    if (prev === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = prev;
  }
}

test("team preference is safe without localStorage", () => {
  assert.equal(loadSavedTeam(), null);
  assert.doesNotThrow(() => saveSavedTeam({ teamName: "Boukki", account: "t0z" }));
  assert.equal(matchesSavedTeam({ teamName: "Boukki" }, null), false);
});

test("team preference persists JSON, reads legacy strings, and matches across public identity fields", () => {
  withMockStorage(store => {
    saveSavedTeam({ teamName: "Saitaamaa", account: "Oumar" });
    assert.deepEqual(loadSavedTeam(), { teamName: "Saitaamaa", account: "Oumar" });
    assert.equal(matchesSavedTeam({ ownerName: "oumar" }), true);
    assert.equal(matchesSavedTeam({ publicTeamName: "SAITAAMAA" }), true);
    assert.equal(matchesSavedTeam({ sleeperName: "t0z", teamName: "Boukki" }), false);

    // Clearing removes storage key
    saveSavedTeam(null);
    assert.equal(loadSavedTeam(), null);
    assert.equal(store.has(SAVED_TEAM_STORAGE_KEY), false);

    // Legacy plain-string value still loads cleanly
    store.set(SAVED_TEAM_STORAGE_KEY, "Boukki");
    assert.deepEqual(loadSavedTeam(), { teamName: "Boukki", account: "" });
    assert.equal(matchesSavedTeam({ teamName: "boukki" }), true);
  });
});
