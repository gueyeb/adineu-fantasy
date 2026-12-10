/**
 * Data freshness: when a figure was last read from its source (Sleeper, ESPN, Adineu computation).
 * Pure label helpers + one tiny DOM ticker that refreshes the "il y a" part of rendered badges.
 * A missing or invalid timestamp says so; it is never replaced by the current time.
 */
const escape = value => String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
const PARIS = "Europe/Paris";

export function formatAge(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return "à l’instant";
  if (seconds < 45) return "à l’instant";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `il y a ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `il y a ${hours} h${minutes % 60 ? ` ${String(minutes % 60).padStart(2, "0")}` : ""}`;
  const days = Math.floor(hours / 24);
  return `il y a ${days} jour${days > 1 ? "s" : ""}`;
}

/**
 * { text, stale, ageSeconds } for a timestamp. `staleAfterSeconds` flags data older than the
 * page's normal refresh (live scores: 2 min). Same-day reads show the time; older ones the date too.
 */
export function freshnessLabel(iso, { now = Date.now(), source = "Sleeper", verb = "lu", staleAfterSeconds = null } = {}) {
  const at = Date.parse(iso);
  if (!Number.isFinite(at)) return { text: `${source} · heure de lecture inconnue`, stale: true, ageSeconds: null };
  const ageSeconds = Math.max(0, Math.round((now - at) / 1000));
  const day = value => new Date(value).toLocaleDateString("fr-FR", { timeZone: PARIS });
  const time = new Date(at).toLocaleTimeString("fr-FR", { timeZone: PARIS, hour: "2-digit", minute: "2-digit" });
  const when = day(at) === day(now) ? `${verb} à ${time}` : `${verb} le ${new Date(at).toLocaleDateString("fr-FR", { timeZone: PARIS, day: "2-digit", month: "2-digit" })} à ${time}`;
  const stale = Number.isFinite(staleAfterSeconds) && ageSeconds > staleAfterSeconds;
  return { text: `${source} · ${when} (${formatAge(ageSeconds)}, heure de Paris)${stale ? " · peut être périmé" : ""}`, stale, ageSeconds };
}

/** Badge HTML; data attributes let `tickFreshness` refresh the age without re-rendering the page. */
export function renderFreshness(iso, options = {}) {
  const label = freshnessLabel(iso, options);
  const attrs = Number.isFinite(Date.parse(iso))
    ? ` data-asof="${escape(iso)}" data-source="${escape(options.source ?? "Sleeper")}" data-verb="${escape(options.verb ?? "lu")}"${Number.isFinite(options.staleAfterSeconds) ? ` data-stale-after="${options.staleAfterSeconds}"` : ""}`
    : "";
  return `<p class="freshness${label.stale ? " freshness-stale" : ""}"${attrs}><span aria-hidden="true">⟳</span> ${escape(label.text)}</p>`;
}

/** Browser only: refresh every rendered badge's age (call on an interval). */
export function tickFreshness(root = globalThis.document, now = Date.now()) {
  if (!root?.querySelectorAll) return;
  for (const node of root.querySelectorAll(".freshness[data-asof]")) {
    const staleAfter = node.dataset.staleAfter === undefined ? null : Number(node.dataset.staleAfter);
    const label = freshnessLabel(node.dataset.asof, { now, source: node.dataset.source, verb: node.dataset.verb, staleAfterSeconds: staleAfter });
    node.lastChild.textContent = ` ${label.text}`;
    node.classList.toggle("freshness-stale", label.stale);
  }
}
