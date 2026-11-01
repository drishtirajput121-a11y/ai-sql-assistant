/**
 * Stable per-browser session id.
 *
 * Query history, the daily rate limit and follow-up memory are all keyed by
 * session_id on the backend. Generating a fresh id on every page load (the old
 * behaviour) made history vanish on refresh, so we persist it in localStorage.
 */
const KEY = "ai-sql-assistant:session-id";

function makeId() {
  return crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random());
}

export function getSessionId() {
  try {
    const existing = localStorage.getItem(KEY);
    if (existing) return existing;
    const fresh = makeId();
    localStorage.setItem(KEY, fresh);
    return fresh;
  } catch {
    // localStorage blocked (private mode etc.) — fall back to a per-load id.
    return makeId();
  }
}
