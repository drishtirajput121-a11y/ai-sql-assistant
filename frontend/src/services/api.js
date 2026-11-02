/**
 * Centralized API helper — every backend call goes through here.
 * Makes it trivial to swap the base URL, add auth headers later, etc.
 */

const API_BASE = "http://localhost:8000";

/* ---------- generic helpers ---------- */

async function _json(res) {
  // Error responses aren't always JSON (e.g. a proxy 502 page), so don't let
  // res.json() throw a confusing SyntaxError.
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    // 429 comes back with { detail: { message, limit, used, reset_at } }
    const err = new Error(body?.detail?.message || body?.detail || `Server error ${res.status}`);
    err.status = res.status;
    err.body = body?.detail || body;
    throw err;
  }
  return body;
}

function _get(path) {
  return fetch(`${API_BASE}${path}`).then(_json);
}

function _post(path, payload) {
  return fetch(`${API_BASE}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  }).then(_json);
}

function _delete(path) {
  return fetch(`${API_BASE}${path}`, { method: "DELETE" }).then(_json);
}

function _put(path, payload) {
  return fetch(`${API_BASE}${path}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  }).then(_json);
}


/* ---------- Query ---------- */

export function runQuery(message, session_id) {
  return _post("/api/query", { message, session_id });
}


/**
 * Answer a "this will change your data — continue?" prompt.
 * confirm=true  -> server runs the statement it stored for this token.
 * confirm=false -> cancels. Only the token is sent, never SQL.
 */
export function confirmWrite(token, session_id, confirm) {
  return _post("/api/query/confirm", { token, session_id, confirm });
}


/* ---------- History ---------- */

/**
 * List history for a session.
 * opts: { limit = 20, offset = 0, q = "", status = "all" | "success" | "blocked" }
 * (A bare number is still accepted as `limit` for older callers.)
 */
export function fetchHistory(session_id, opts = {}) {
  const { limit = 20, offset = 0, q = "", status = "all" } =
    typeof opts === "number" ? { limit: opts } : opts;
  const params = new URLSearchParams({
    session_id,
    limit: String(limit),
    offset: String(offset),
    status,
  });
  if (q.trim()) params.set("q", q.trim());
  return _get(`/api/history?${params}`);
}

export function fetchHistoryStats(session_id) {
  return _get(`/api/history/stats?session_id=${encodeURIComponent(session_id)}`);
}

export function fetchHistoryItem(historyId, session_id) {
  const qs = session_id ? `?session_id=${encodeURIComponent(session_id)}` : "";
  return _get(`/api/history/${encodeURIComponent(historyId)}${qs}`);
}

export function deleteHistoryItem(historyId, session_id) {
  return _delete(
    `/api/history/${encodeURIComponent(historyId)}?session_id=${encodeURIComponent(session_id)}`
  );
}

export function clearHistory(session_id) {
  return _delete(`/api/history?session_id=${encodeURIComponent(session_id)}`);
}


/* ---------- Schema ---------- */

export function fetchSchema() {
  return _get("/api/schema");
}

export function refreshSchema() {
  return _post("/api/schema/refresh");
}


/* ---------- Explain / Optimize ---------- */

export function optimizeQuery(sql) {
  return _post("/api/optimize", { sql });
}

export function explainSimple(sql) {
  return _post("/api/explain-simple", { sql });
}


/* ---------- Sample Queries ---------- */

export function fetchSamples() {
  return _get("/api/samples");
}


/* ---------- Settings ---------- */

export function fetchSettings(userId = "default") {
  return _get(`/api/settings?user_id=${encodeURIComponent(userId)}`);
}

export function updateSettings(payload, userId = "default") {
  return _put(`/api/settings?user_id=${encodeURIComponent(userId)}`, payload);
}


/* ---------- Rate Limit ---------- */

export function fetchRateLimit(session_id = "default") {
  return _get(`/api/rate-limit?session_id=${encodeURIComponent(session_id)}`);
}
