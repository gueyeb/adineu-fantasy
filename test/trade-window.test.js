import test from "node:test";
import assert from "node:assert/strict";
import { formatTradeWindowNotice, tradeWindowStatus } from "../public/assets/trade-timing.js";

test("closed after the Sleeper deadline week, open through it", () => {
  assert.equal(tradeWindowStatus({ deadlineWeek: 12, disabled: false }, 14).status, "CLOSED");
  assert.equal(tradeWindowStatus({ deadlineWeek: 12, disabled: false }, 12).status, "OPEN");
  assert.equal(tradeWindowStatus({ deadlineWeek: 12, disabled: false }, 10).weeksLeft, 2);
});

test("disabled trades and unreadable settings are never guessed", () => {
  assert.equal(tradeWindowStatus({ deadlineWeek: 12, disabled: true }, 5).status, "DISABLED");
  assert.equal(tradeWindowStatus(null, 14).status, "UNKNOWN");
  assert.equal(tradeWindowStatus({ deadlineWeek: 0, disabled: false }, 14).status, "UNKNOWN");
  assert.equal(tradeWindowStatus({ deadlineWeek: 12, disabled: false }, null).status, "UNKNOWN");
});

test("notices name the deadline week and stay empty when nothing to say", () => {
  assert.match(formatTradeWindowNotice(tradeWindowStatus({ deadlineWeek: 12, disabled: false }, 14)), /jusqu’à la semaine 12/);
  assert.match(formatTradeWindowNotice(tradeWindowStatus({ deadlineWeek: 12, disabled: false }, 12)), /Dernière semaine/);
  assert.equal(formatTradeWindowNotice(tradeWindowStatus({ deadlineWeek: 12, disabled: false }, 10)), "");
  assert.equal(formatTradeWindowNotice(tradeWindowStatus(null, 14)), "");
});
