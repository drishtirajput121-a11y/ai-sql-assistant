/**
 * Centralized API helper — every backend call goes through here.
 * Makes it trivial to swap the base URL, add auth headers later, etc.
 */

export const API_BASE = "http://localhost:8000";

/* ---------- login token (JWT) ---------- */

const TOKEN_KEY = "ai-sql-assistant:token";

export function getToken() {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setToken(token) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* storage blocked — you stay logged in until the tab closes */
  }
}

/** Headers for every request: the logged-in user's token (plus any extras). */
function _headers(extra = {}) {
  const token = getToken();
  return { ...extra, ...(token ? { Authorization: `Bearer ${token}` } : {}) };
}

// A 401 while we HAVE a token means it expired or was revoked: AuthContext logs out.
function _checkExpired(status) {
  if (status === 401 && getToken()) window.dispatchEvent(new Event("auth:unauthorized"));
}

/** fetch() with the Authorization header added — for components that call the API directly. */
export function authFetch(url, options = {}) {
  return fetch(url, { ...options, headers: _headers(options.headers) }).then((res) => {
    _checkExpired(res.status);
    return res;
  });
}

/* ---------- generic helpers ---------- */

function _errorMessage(body, status) {
  const detail = body?.detail;
  if (typeof detail === "string") return detail;
  if (detail?.message) return detail.message;
  // FastAPI validation errors: [{ msg: "Value error, Enter a valid email address." }, ...]
  if (Array.isArray(detail) && detail[0]?.msg) return String(detail[0].msg).replace(/^Value error, /, "");
  return `Server error ${status}`;
}

async function _json(res) {
  // Error responses aren't always JSON (e.g. a proxy 502 page), so don't let
  // res.json() throw a confusing SyntaxError.
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    _checkExpired(res.status);
    // 429 comes back with { detail: { message, limit, used, reset_at } }
    const err = new Error(_errorMessage(body, res.status));
    err.status = res.status;
    err.body = body?.detail || body;
    throw err;
  }
  return body;
}

function _get(path) {
  return fetch(`${API_BASE}${path}`, { headers: _headers() }).then(_json);
}

function _post(path, payload) {
  return fetch(`${API_BASE}${path}`, {
    method: "POST",
    headers: _headers({ "Content-Type": "application/json" }),
    body: JSON.stringify(payload),
  }).then(_json);
}

function _delete(path) {
  return fetch(`${API_BASE}${path}`, { method: "DELETE", headers: _headers() }).then(_json);
}

function _put(path, payload) {
  return fetch(`${API_BASE}${path}`, {
    method: "PUT",
    headers: _headers({ "Content-Type": "application/json" }),
    body: JSON.stringify(payload),
  }).then(_json);
}


/* ---------- Auth ---------- */

export function signup(name, email, password) {
  return _post("/api/auth/signup", { name, email, password });
}

export function login(email, password) {
  return _post("/api/auth/login", { email, password });
}

export function fetchMe() {
  return _get("/api/auth/me");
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

// Settings belong to the logged-in user — the server reads who that is from the token.
export function fetchSettings() {
  return _get("/api/settings");
}

export function updateSettings(payload) {
  return _put("/api/settings", payload);
}


/* ---------- Rate Limit ---------- */

export function fetchRateLimit(session_id = "default") {
  return _get(`/api/rate-limit?session_id=${encodeURIComponent(session_id)}`);
}
