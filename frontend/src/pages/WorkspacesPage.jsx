import { useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { Users, Plus, Share2, Trash2, ChevronRight, History, Database, Shield, Lock, Check, FileSpreadsheet, Upload, Key, Sparkles, Link2 } from "lucide-react";
import { fetchWorkspaces, deleteWorkspace, fetchWorkspaceMembers, fetchWorkspaceHistory, updateWorkspace, fetchSchema } from "../services/api";
import { useAuth } from "../context/AuthContext";
import CreateWorkspaceModal from "../components/Workspace/CreateWorkspaceModal";
import JoinByLinkModal from "../components/Workspace/JoinByLinkModal";
import ShareWorkspaceModal from "../components/Workspace/ShareWorkspaceModal";
import MemberList from "../components/Workspace/MemberList";
import CsvUploadModal from "../components/Csv/CsvUploadModal";

const ROLE_COLORS = {
  admin: "bg-purple-100 text-purple-700",
  analyst: "bg-blue-100 text-blue-700",
  viewer: "bg-slate-100 text-slate-600",
};

const TABS = [
  { id: "files", label: "Files & schema" },
  { id: "members", label: "Members" },
  { id: "history", label: "History" },
  { id: "permissions", label: "Permissions" },
];

export default function WorkspacesPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [workspaces, setWorkspaces] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [showJoinLink, setShowJoinLink] = useState(false);
  const [shareTarget, setShareTarget] = useState(null);
  const [expandedId, setExpandedId] = useState(null);
  const [members, setMembers] = useState({});
  const [history, setHistory] = useState({});
  const [activeTab, setActiveTab] = useState({});
  const [permissionsForm, setPermissionsForm] = useState({});
  const [savingPerms, setSavingPerms] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(null);
  const [schemas, setSchemas] = useState({});      // workspaceId -> schema response (or {error})
  const [uploadTarget, setUploadTarget] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchWorkspaces();
      setWorkspaces(data);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  // Shared files + their schema, visible to every member of the workspace.
  const loadSchema = useCallback(async (wsId) => {
    try {
      const data = await fetchSchema(wsId);
      setSchemas((prev) => ({ ...prev, [wsId]: data }));
    } catch (e) {
      setSchemas((prev) => ({ ...prev, [wsId]: { error: e.message || "Could not load shared files.", tables: [] } }));
    }
  }, []);

  const handleExpand = async (ws) => {
    if (expandedId === ws.id) {
      setExpandedId(null);
      return;
    }
    setExpandedId(ws.id);
    setActiveTab((prev) => ({ ...prev, [ws.id]: prev[ws.id] || "files" }));
    if (!schemas[ws.id]) loadSchema(ws.id);
    setPermissionsForm((prev) => ({
      ...prev,
      [ws.id]: {
        restricted_tables: ws.restricted_tables || "",
        restricted_columns: ws.restricted_columns || "",
      },
    }));
    if (!members[ws.id]) refreshMembers(ws.id);
  };

  const handleSavePermissions = async (wsId) => {
    setSavingPerms(true);
    try {
      const form = permissionsForm[wsId] || {};
      await updateWorkspace(wsId, {
        restricted_tables: form.restricted_tables,
        restricted_columns: form.restricted_columns,
      });
      setSavedSuccess(wsId);
      setTimeout(() => setSavedSuccess(null), 3000);
      load();
    } catch (e) {
      alert(e.message || "Failed to update permissions");
    } finally {
      setSavingPerms(false);
    }
  };

  const handleTabChange = async (wsId, tab) => {
    setActiveTab((prev) => ({ ...prev, [wsId]: tab }));
    if (tab === "files" && !schemas[wsId]) loadSchema(wsId);
    if (tab === "history" && !history[wsId]) {
      try {
        const h = await fetchWorkspaceHistory(wsId);
        setHistory((prev) => ({ ...prev, [wsId]: h }));
      } catch (e) {
        console.error(e);
      }
    }
  };

  const handleDelete = async (wsId) => {
    if (!confirm("Delete this workspace? This cannot be undone.")) return;
    try {
      await deleteWorkspace(wsId);
      load();
    } catch (e) {
      alert(e.message);
    }
  };

  const refreshMembers = async (wsId) => {
    try {
      const m = await fetchWorkspaceMembers(wsId);
      setMembers((prev) => ({ ...prev, [wsId]: m }));
    } catch (e) {
      console.error(e);
    }
  };

  return (
    <div className="flex min-h-full flex-col px-4 py-8 sm:px-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-800">Workspaces</h1>
          <p className="mt-1 text-sm text-slate-500">Collaborate with your team on shared database queries.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setShowJoinLink(true)}
            className="flex items-center gap-2 rounded-xl border border-slate-300 bg-surface px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <Link2 size={16} className="text-brand-600" /> Add Link
          </button>
          <button
            onClick={() => setShowCreate(true)}
            className="flex items-center gap-2 rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-brand-700"
          >
            <Plus size={16} /> Create Workspace
          </button>
        </div>
      </div>

      {loading ? (
        <div className="flex flex-1 items-center justify-center text-slate-400">Loading…</div>
      ) : workspaces.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 text-center">
          <Database size={40} className="text-slate-300" />
          <p className="text-slate-500">No workspaces yet. Create one or join with an invite link.</p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              onClick={() => setShowCreate(true)}
              className="flex items-center gap-2 rounded-xl bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700"
            >
              <Plus size={15} /> Create Workspace
            </button>
            <button
              onClick={() => setShowJoinLink(true)}
              className="flex items-center gap-2 rounded-xl border border-brand-300 px-4 py-2 text-sm font-medium text-brand-600 hover:bg-brand-50"
            >
              <Link2 size={15} /> Add Link
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {workspaces.map((ws) => (
            <div key={ws.id} className="rounded-2xl border border-slate-200 bg-surface shadow-card overflow-hidden">
              {/* Workspace header row */}
              <div className="flex items-center justify-between p-4">
                <button
                  onClick={() => handleExpand(ws)}
                  className="flex flex-1 items-center gap-3 text-left"
                >
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-indigo-500 text-white">
                    <Database size={18} />
                  </div>
                  <div>
                    <p className="font-semibold text-slate-800">{ws.name}</p>
                    {ws.description && (
                      <p className="text-xs text-slate-500 mt-0.5 line-clamp-1">{ws.description}</p>
                    )}
                  </div>
                  <span className={`ml-2 rounded-full px-2.5 py-1 text-xs font-medium ${ROLE_COLORS[ws.role] || "bg-slate-100 text-slate-600"}`}>
                    {ws.role}
                  </span>
                  <ChevronRight
                    size={16}
                    className={`ml-auto text-slate-400 transition-transform ${expandedId === ws.id ? "rotate-90" : ""}`}
                  />
                </button>
                <div className="ml-3 flex items-center gap-2">
                  {(ws.role === "admin" || ws.owner_id === user?.id) && (
                    <>
                      <button
                        onClick={() => setShareTarget(ws)}
                        className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 flex items-center gap-1.5"
                      >
                        <Share2 size={13} /> Share
                      </button>
                      {ws.owner_id === user?.id && (
                        <button
                          onClick={() => handleDelete(ws.id)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-500"
                        >
                          <Trash2 size={15} />
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>

              {/* Expanded panel */}
              {expandedId === ws.id && (
                <div className="border-t border-slate-100 px-4 pb-4">
                  {/* Tabs */}
                  <div className="mb-4 flex gap-1 border-b border-slate-100 pt-3">
                    {TABS.map(({ id: tab, label }) => (
                      <button
                        key={tab}
                        onClick={() => handleTabChange(ws.id, tab)}
                        className={`flex items-center gap-1.5 rounded-t-lg px-3 py-2 text-xs font-medium transition-colors ${activeTab[ws.id] === tab
                            ? "border-b-2 border-brand-500 text-brand-600"
                            : "text-slate-500 hover:text-slate-700"
                          }`}
                      >
                        {tab === "files" ? (
                          <FileSpreadsheet size={13} />
                        ) : tab === "members" ? (
                          <Users size={13} />
                        ) : tab === "history" ? (
                          <History size={13} />
                        ) : (
                          <Lock size={13} />
                        )}
                        {label}
                      </button>
                    ))}
                  </div>

                  {activeTab[ws.id] === "files" && (
                    <div>
                      {!schemas[ws.id] ? (
                        <p className="py-4 text-center text-sm text-slate-400">Loading shared files…</p>
                      ) : schemas[ws.id].error ? (
                        <p className="py-4 text-center text-sm text-red-600">{schemas[ws.id].error}</p>
                      ) : (
                        <div className="space-y-2.5">
                          {schemas[ws.id].tables.length === 0 ? (
                            <div className="py-6 text-center text-slate-400">
                              <FileSpreadsheet size={24} className="mx-auto mb-1 text-slate-300" />
                              <p className="text-xs">
                                {ws.role === "admin"
                                  ? "No file uploaded yet. Upload a CSV so everyone here can see its schema."
                                  : "The workspace admin hasn't uploaded a file yet."}
                              </p>
                            </div>
                          ) : (
                            schemas[ws.id].tables.map((t) => (
                              <div key={t.upload_id} className="rounded-xl border border-slate-200 bg-surface p-3.5 text-xs shadow-sm">
                                <div className="flex items-start justify-between gap-2">
                                  <div className="flex min-w-0 items-center gap-2">
                                    <FileSpreadsheet size={15} className="shrink-0 text-emerald-600" />
                                    <p className="truncate font-semibold text-slate-800">{t.filename}</p>
                                  </div>
                                  <span className="shrink-0 text-[11px] text-slate-400">
                                    {t.row_count ?? "?"} rows · {t.columns.length} columns
                                  </span>
                                </div>
                                <p className="mt-0.5 text-[11px] text-slate-400">
                                  Uploaded by {t.is_mine ? "you" : t.uploaded_by} (admin)
                                  {t.uploaded_at && ` · ${new Date(t.uploaded_at).toLocaleDateString()}`}
                                </p>
                                <div className="mt-2 flex flex-wrap gap-1.5">
                                  {t.columns.map((c) => (
                                    <span
                                      key={c.name}
                                      className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-700"
                                    >
                                      {c.is_primary_key && <Key size={10} className="text-amber-600" />}
                                      {c.name}
                                      <span className="text-slate-400">{c.type}</span>
                                    </span>
                                  ))}
                                </div>
                              </div>
                            ))
                          )}
                          {schemas[ws.id].hidden_tables > 0 && (
                            <p className="text-[11px] italic text-slate-400">
                              🔒 {schemas[ws.id].hidden_tables} file{schemas[ws.id].hidden_tables === 1 ? "" : "s"} hidden by this workspace's restrictions.
                            </p>
                          )}
                          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                            {ws.role === "admin" && (
                              <button
                                onClick={() => setUploadTarget(ws)}
                                className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                              >
                                <Upload size={13} /> Upload CSV
                              </button>
                            )}
                            {schemas[ws.id].tables.length > 0 && (
                              <button
                                onClick={() => navigate(`/database-schema?workspace=${ws.id}`)}
                                className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-surface px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                              >
                                <Database size={13} /> Open full schema
                              </button>
                            )}
                            <button
                              onClick={() => navigate(`/new-query?workspace=${ws.id}`)}
                              className="flex items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-700"
                            >
                              <Sparkles size={13} /> Query in Chat
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {activeTab[ws.id] === "members" && (
                    members[ws.id] ? (
                      <MemberList
                        members={members[ws.id]}
                        workspaceId={ws.id}
                        ownerId={ws.owner_id}
                        currentUserId={user?.id}
                        currentRole={ws.role}
                        onRefresh={() => refreshMembers(ws.id)}
                      />
                    ) : (
                      <p className="text-sm text-slate-400">Loading members…</p>
                    )
                  )}

                  {activeTab[ws.id] === "history" && (
                    <div>
                      {!history[ws.id] ? (
                        <p className="text-sm text-slate-400 py-4 text-center">Loading workspace history…</p>
                      ) : history[ws.id].length === 0 ? (
                        <div className="py-6 text-center text-slate-400">
                          <History size={24} className="mx-auto mb-1 text-slate-300" />
                          <p className="text-xs">No shared queries executed in this workspace yet.</p>
                        </div>
                      ) : (
                        <div className="space-y-2.5">
                          {history[ws.id].map((h) => (
                            <div key={h.id} className="rounded-xl border border-slate-200 bg-surface p-3.5 shadow-sm text-xs">
                              <div className="flex items-start justify-between gap-2">
                                <p className="font-semibold text-slate-800">{h.question}</p>
                                {h.is_blocked ? (
                                  <span className="shrink-0 rounded bg-red-100 px-2 py-0.5 text-[10px] font-semibold text-red-700">
                                    Blocked
                                  </span>
                                ) : (
                                  <span className="shrink-0 rounded bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                                    Success
                                  </span>
                                )}
                              </div>
                              {h.generated_sql ? (
                                <pre className="mt-2 overflow-x-auto rounded-lg bg-slate-50 p-2.5 font-mono text-xs text-slate-700 border border-slate-200">
                                  {h.generated_sql}
                                </pre>
                              ) : (
                                ws.role === "viewer" && (
                                  <p className="mt-1 text-[11px] italic text-slate-400">
                                    🔒 SQL syntax is hidden based on Viewer role permissions.
                                  </p>
                                )
                              )}
                              <div className="mt-2 flex items-center gap-3 text-slate-400 text-[11px]">
                                <span>{new Date(h.created_at).toLocaleString()}</span>
                                {h.rows_returned != null && <span>· {h.rows_returned} rows</span>}
                                {h.execution_time_ms != null && <span>· {h.execution_time_ms} ms</span>}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {activeTab[ws.id] === "permissions" && (
                    <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/50 p-4">
                      <div>
                        <h4 className="text-sm font-semibold text-slate-800 flex items-center gap-1.5">
                          <Shield size={15} className="text-brand-600" /> Workspace Permission Control
                        </h4>
                        <p className="mt-0.5 text-xs text-slate-500">
                          Configure access restrictions on specific database tables and columns for members of this workspace.
                        </p>
                      </div>

                      {/* Role Matrix Summary */}
                      <div className="grid grid-cols-3 gap-2 text-xs">
                        <div className="rounded-lg border border-purple-200 bg-purple-50/50 p-2.5">
                          <p className="font-semibold text-purple-800">Admin</p>
                          <p className="mt-0.5 text-slate-500">Full access — view &amp; modify data, upload files, manage members &amp; permissions.</p>
                        </div>
                        <div className="rounded-lg border border-blue-200 bg-blue-50/50 p-2.5">
                          <p className="font-semibold text-blue-800">Analyst</p>
                          <p className="mt-0.5 text-slate-500">Can view and modify data (SELECT, INSERT, UPDATE, DELETE) on allowed tables &amp; columns.</p>
                        </div>
                        <div className="rounded-lg border border-slate-200 bg-surface p-2.5">
                          <p className="font-semibold text-slate-800">Viewer</p>
                          <p className="mt-0.5 text-slate-500">Read-only access — can view data, schemas &amp; shared history. Modifications blocked.</p>
                        </div>
                      </div>

                      {/* Restriction inputs */}
                      <div className="space-y-3 pt-2">
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Restricted Tables (comma-separated)
                          </label>
                          <input
                            type="text"
                            disabled={ws.role !== "admin" && ws.owner_id !== user?.id}
                            value={permissionsForm[ws.id]?.restricted_tables ?? (ws.restricted_tables || "")}
                            onChange={(e) => {
                              const val = e.target.value;
                              setPermissionsForm((prev) => ({
                                ...prev,
                                [ws.id]: { ...(prev[ws.id] || {}), restricted_tables: val },
                              }));
                            }}
                            placeholder="e.g. audit_logs, secrets, billing_records"
                            className="w-full rounded-lg border border-slate-300 bg-surface px-3 py-2 text-xs text-slate-800 placeholder-slate-400 focus:border-brand-500 focus:outline-none disabled:bg-slate-100"
                          />
                          <p className="mt-0.5 text-[11px] text-slate-400">
                            Queries trying to SELECT or read from these tables will be rejected with an access-denied error.
                          </p>
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Restricted Columns (comma-separated)
                          </label>
                          <input
                            type="text"
                            disabled={ws.role !== "admin" && ws.owner_id !== user?.id}
                            value={permissionsForm[ws.id]?.restricted_columns ?? (ws.restricted_columns || "")}
                            onChange={(e) => {
                              const val = e.target.value;
                              setPermissionsForm((prev) => ({
                                ...prev,
                                [ws.id]: { ...(prev[ws.id] || {}), restricted_columns: val },
                              }));
                            }}
                            placeholder="e.g. ssn, credit_card, password_hash, salary"
                            className="w-full rounded-lg border border-slate-300 bg-surface px-3 py-2 text-xs text-slate-800 placeholder-slate-400 focus:border-brand-500 focus:outline-none disabled:bg-slate-100"
                          />
                          <p className="mt-0.5 text-[11px] text-slate-400">
                            Queries requesting or filtering on these column names will be safely blocked by AST validation.
                          </p>
                        </div>

                        {(ws.role === "admin" || ws.owner_id === user?.id) && (
                          <div className="flex items-center justify-end gap-2 pt-1">
                            {savedSuccess === ws.id && (
                              <span className="flex items-center gap-1 text-xs text-emerald-600 font-medium">
                                <Check size={14} /> Permissions saved!
                              </span>
                            )}
                            <button
                              onClick={() => handleSavePermissions(ws.id)}
                              disabled={savingPerms}
                              className="rounded-lg bg-brand-600 px-4 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-brand-700 disabled:opacity-50"
                            >
                              {savingPerms ? "Saving…" : "Save Permissions"}
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {showCreate && (
        <CreateWorkspaceModal
          onClose={() => setShowCreate(false)}
          onCreated={(ws) => {
            setShowCreate(false);
            load();
          }}
        />
      )}

      {showJoinLink && (
        <JoinByLinkModal
          onClose={() => setShowJoinLink(false)}
          onJoined={(ws) => {
            setShowJoinLink(false);
            load();
            if (ws?.id) handleExpand(ws);
          }}
        />
      )}

      {uploadTarget && (
        <CsvUploadModal
          workspaceId={uploadTarget.id}
          onClose={() => setUploadTarget(null)}
          onSuccess={() => {
            loadSchema(uploadTarget.id);
            setUploadTarget(null);
          }}
        />
      )}

      {shareTarget && (
        <ShareWorkspaceModal
          workspaceId={shareTarget.id}
          onClose={() => setShareTarget(null)}
        />
      )}
    </div>
  );
}
