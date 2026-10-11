/**
 * Centralized API helper — every backend call goes through here.
 * Makes it trivial to swap the base URL, add auth headers later, etc.
 */

const API_BASE = "http://localhost:8000";

/* ---------- generic helpers ---------- */

async function _json(res) {
  const body = await res.json();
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


/* ---------- History ---------- */

export function fetchHistory(session_id, limit = 20) {
  return _get(`/api/history?session_id=${encodeURIComponent(session_id)}&limit=${limit}`);
}

export function fetchHistoryItem(historyId) {
  return _get(`/api/history/${encodeURIComponent(historyId)}`);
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
