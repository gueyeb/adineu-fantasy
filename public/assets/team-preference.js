/**
 * Adineu Fantasy — préférence partagée « Mon équipe » (navigateur uniquement).
 *
 * Synchronise la sélection d'équipe entre le Dashboard (/), /teams/, /trades/ et /matchups/.
 * Ne stocke jamais d'identifiant interne Sleeper (owner_id / roster_id), uniquement
 * les noms publics d'affichage (teamName / account).
 */
export const SAVED_TEAM_STORAGE_KEY = "adineu:dashboard-team:2026";

export function loadSavedTeam() {
  if (typeof localStorage === "undefined") return null;
  try {
    const raw = localStorage.getItem(SAVED_TEAM_STORAGE_KEY);
    if (!raw) return null;
    if (raw.startsWith("{")) {
      const parsed = JSON.parse(raw);
      const teamName = typeof parsed?.teamName === "string" ? parsed.teamName.trim() : "";
      const account = typeof parsed?.account === "string" ? parsed.account.trim() : "";
      return (teamName || account) ? { teamName, account } : null;
    }
    const legacy = raw.trim();
    return legacy ? { teamName: legacy, account: "" } : null;
  } catch {
    return null;
  }
}

export function saveSavedTeam(team) {
  if (typeof localStorage === "undefined") return;
  try {
    const teamName = typeof team === "string" ? team.trim() : String(team?.teamName || "").trim();
    const account = typeof team === "object" && team ? String(team.account || "").trim() : "";
    if (!teamName && !account) {
      localStorage.removeItem(SAVED_TEAM_STORAGE_KEY);
      return;
    }
    localStorage.setItem(SAVED_TEAM_STORAGE_KEY, JSON.stringify({ teamName, account }));
  } catch { /* Optional browser storage */ }
}

const norm = value => String(value || "").trim().toLowerCase();

export function matchesSavedTeam(candidate, saved = loadSavedTeam()) {
  if (!saved || !candidate) return false;
  const targets = [saved.account, saved.teamName].map(norm).filter(Boolean);
  if (!targets.length) return false;
  const fields = [
    candidate.account,
    candidate.ownerName,
    candidate.sleeperName,
    candidate.teamName,
    candidate.publicTeamName,
    candidate.name
  ].map(norm).filter(Boolean);
  return fields.some(field => targets.includes(field));
}
