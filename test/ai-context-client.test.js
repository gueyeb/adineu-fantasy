import test from "node:test";
import assert from "node:assert/strict";
import { appendManagerPreferences } from "../public/assets/ai-context-client.js";

test("copied AI context appends only valid browser-saved roster preferences", () => {
  const context = { myTeam: {
    starters: [{ player: { sleeperId: "p1", name: "Starter" } }],
    bench: [{ sleeperId: "p2", name: "Bench" }],
    ir: []
  } };
  const text = appendManagerPreferences("BASE", context, { p1: "UNTOUCHABLE", p2: "SHOP", stale: "KEEP" });
  assert.match(text, /MANAGER PREFERENCES — browser saved/);
  assert.match(text, /SHOP: Bench/);
  assert.match(text, /UNTOUCHABLE: Starter/);
  assert.doesNotMatch(text, /stale/);
});

test("copied AI context stays unchanged when no explicit preference exists", () => {
  assert.equal(appendManagerPreferences("BASE", { myTeam: { starters: [], bench: [], ir: [] } }, {}), "BASE");
});

test("the context file is offered on a touch screen that can share files, never elsewhere", async () => {
  const { contextFileName, shareableContextFile } = await import("../public/assets/ai-context-client.js");
  const date = new Date(2026, 11, 13, 19, 5);
  assert.equal(contextFileName(date), "adineu-contexte-2026-12-13-19h05.txt");
  const touch = () => ({ matches: true });
  const shared = shareableContextFile("contexte", { nav: { canShare: () => true }, matchMedia: touch, date });
  assert.equal(shared.name, "adineu-contexte-2026-12-13-19h05.txt");
  assert.equal(await shared.text(), "contexte");
  assert.equal(shareableContextFile("x", { nav: { canShare: () => true }, matchMedia: () => ({ matches: false }) }), null, "desktop: copy only");
  assert.equal(shareableContextFile("x", { nav: { canShare: () => false }, matchMedia: touch }), null, "no file sharing");
  assert.equal(shareableContextFile("x", { nav: {}, matchMedia: touch }), null, "no Web Share");
});
