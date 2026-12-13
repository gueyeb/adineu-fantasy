/** Appends browser-only Trade Finder preferences to the server-generated decision context. */
export function appendManagerPreferences(message, context, preferences = {}) {
  const players = [
    ...(context?.myTeam?.starters || []).map(entry => entry.player),
    ...(context?.myTeam?.bench || []),
    ...(context?.myTeam?.ir || [])
  ].filter(Boolean);
  const nameByKey = new Map(players.map(player => [String(player.sleeperId || player.name), player.name]));
  const groups = { KEEP: [], SHOP: [], UNTOUCHABLE: [] };
  for (const [key, status] of Object.entries(preferences || {})) {
    if (groups[status] && nameByKey.has(key)) groups[status].push(nameByKey.get(key));
  }
  if (!Object.values(groups).some(list => list.length)) return message;
  return [
    message,
    "",
    "MANAGER PREFERENCES — browser saved",
    `KEEP: ${groups.KEEP.join(", ") || "none"}`,
    `SHOP: ${groups.SHOP.join(", ") || "none"}`,
    `UNTOUCHABLE: ${groups.UNTOUCHABLE.join(", ") || "none"}`
  ].join("\n");
}

let pageContextProvider = null;
export function registerPageAiContext(provider) { pageContextProvider = provider; }
export function getPageAiContext() { return pageContextProvider ? pageContextProvider() : null; }

// Safari (and Chrome once the tab loses focus) drop the click's permission while a slow fetch runs:
// a ClipboardItem built synchronously in the click keeps it, writeText is the fallback.
export async function copyTextFrom(textPromise) {
  if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
    const blob = Promise.resolve(textPromise).then(text => new Blob([text], { type: "text/plain" }));
    try {
      await navigator.clipboard.write([new ClipboardItem({ "text/plain": blob })]);
      return;
    } catch (error) {
      await blob; // a failed fetch must surface as itself, not as a clipboard error
      if (error?.name !== "NotAllowedError" && error?.name !== "TypeError") throw error;
    }
  }
  await navigator.clipboard.writeText(await textPromise);
}

/** Name of the shared context file: adineu-contexte-2026-12-13-19h05.txt (local time). */
export function contextFileName(date = new Date()) {
  const pad = value => String(value).padStart(2, "0");
  return `adineu-contexte-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}-${pad(date.getHours())}h${pad(date.getMinutes())}.txt`;
}

/**
 * On a phone, pasting a long context into a chat app's input box may cut it: sharing it as a .txt file sends it
 * as an attachment instead. Returns the File when the device can share files (touch screen + Web Share Level 2).
 */
export function shareableContextFile(text, { nav = globalThis.navigator, matchMedia = globalThis.matchMedia, date = new Date() } = {}) {
  if (typeof File === "undefined" || !nav?.canShare || !matchMedia?.("(pointer: coarse)")?.matches) return null;
  const file = new File([text], contextFileName(date), { type: "text/plain" });
  return nav.canShare({ files: [file] }) ? file : null;
}
