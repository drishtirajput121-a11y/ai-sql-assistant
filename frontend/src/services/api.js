/**
 * Centralized API helper — every backend call goes through here.
 *
 * The backend URL comes from VITE_API_URL (set it in Vercel -> Settings -> Environment
 * Variables to your Render URL, e.g. https://ai-sql-assistant-api.onrender.com).
 * Falls back to localhost for local development.
 */

export const API_BASE = (import.meta.env.VITE_API_URL || "http://localhost:8000").replace(/\/+$/, "");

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

export function runQuery(message, session_id, workspace_id = null) {
  const payload = { message, session_id };
  if (workspace_id) payload.workspace_id = workspace_id;
  return _post("/api/query", payload);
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
  const { limit = 20, offset = 0, q = "", status = "all", workspace_id = null } =
    typeof opts === "number" ? { limit: opts } : opts;
  const params = new URLSearchParams({
    session_id,
    limit: String(limit),
    offset: String(offset),
    status,
  });
  if (workspace_id) params.set("workspace_id", workspace_id);
  if (q.trim()) params.set("q", q.trim());
  return _get(`/api/history?${params}`);
}

export function fetchHistoryStats(session_id, workspace_id = null) {
  let url = `/api/history/stats?session_id=${encodeURIComponent(session_id)}`;
  if (workspace_id) url += `&workspace_id=${encodeURIComponent(workspace_id)}`;
  return _get(url);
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

export function fetchSchema(workspace_id = null) {
  let url = "/api/schema";
  if (workspace_id) url += `?workspace_id=${encodeURIComponent(workspace_id)}`;
  return _get(url);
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


/* ---------- CSV Upload ---------- */

export async function uploadCsv(files, workspaceId = null, removeNulls = true, removeDuplicates = true) {
  const formData = new FormData();
  const fileList = Array.isArray(files) ? files : [files];
  for (const f of fileList) {
    formData.append("files", f);
  }
  if (fileList.length === 1) {
    formData.append("file", fileList[0]);
  }
  // The backend reads workspace_id from the query string (not the form body).
  const params = new URLSearchParams({
    remove_nulls: String(removeNulls),
    remove_duplicates: String(removeDuplicates),
  });
  if (workspaceId) params.set("workspace_id", workspaceId);
  const res = await fetch(`${API_BASE}/api/csv/upload?${params}`, {
    method: "POST",
    headers: _headers(), // no Content-Type so browser sets multipart boundary
    body: formData,
  });
  return _json(res);
}

// No workspaceId -> my own files. With one -> every file shared in that workspace.
export function fetchCsvUploads(workspaceId = null) {
  return _get(workspaceId ? `/api/csv/uploads?workspace_id=${encodeURIComponent(workspaceId)}` : "/api/csv/uploads");
}

export function deleteCsvUpload(uploadId) {
  return _delete(`/api/csv/uploads/${uploadId}`);
}

export function updateSensitiveColumns(uploadId, sensitiveColumns) {
  return _put(`/api/csv/uploads/${uploadId}/sensitive`, { sensitive_columns: sensitiveColumns });
}


/* ---------- Workspaces ---------- */

export function fetchWorkspaces() {
  return _get("/api/workspaces");
}

export function createWorkspace(name, description = "") {
  return _post("/api/workspaces", { name, description });
}

export function getWorkspace(id) {
  return _get(`/api/workspaces/${id}`);
}

export function updateWorkspace(id, payload) {
  return _put(`/api/workspaces/${id}`, payload);
}

export function deleteWorkspace(id) {
  return _delete(`/api/workspaces/${id}`);
}

export function fetchWorkspaceMembers(workspaceId) {
  return _get(`/api/workspaces/${workspaceId}/members`);
}

export function removeWorkspaceMember(workspaceId, userId) {
  return _delete(`/api/workspaces/${workspaceId}/members/${userId}`);
}

export function updateMemberRole(workspaceId, userId, role) {
  return _put(`/api/workspaces/${workspaceId}/members/${userId}`, { role });
}

export function createWorkspaceInvite(workspaceId, email, role) {
  return _post(`/api/workspaces/${workspaceId}/invite`, { email, role });
}

export function previewInvite(token) {
  return _get(`/api/workspaces/join/${token}`);
}

export function acceptInvite(token) {
  return _post(`/api/workspaces/join/${token}`, {});
}

export function fetchWorkspaceHistory(workspaceId, limit = 50) {
  return _get(`/api/workspaces/${workspaceId}/history?limit=${limit}`);
}
