import { formatHandcuffFinder } from "./handcuff-finder.js?v=078175d4dd";

const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** Coach panel « Handcuff Finder » (docs/prd-handcuff-finder.md): same text as the AI context, display only. */
export function renderCoachHandcuffs(result) {
  if (!result) return '';
  const [intro, ...lines] = formatHandcuffFinder(result);
  return `<h2>Handcuff Finder</h2><p class="coach-empty">${escapeHtml(intro)}</p>${lines.length ? `<ul class="coach-handcuffs">${lines.map(line => `<li>${escapeHtml(line)}</li>`).join('')}</ul>` : ''}`;
}
