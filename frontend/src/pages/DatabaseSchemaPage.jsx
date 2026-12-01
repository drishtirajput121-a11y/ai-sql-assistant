import { useCallback, useEffect, useState } from "react";
import {
  Database, ChevronRight, ChevronDown, Columns3, RefreshCw, Search, Loader2, FileSpreadsheet,
  ArrowRight, Upload, Trash2, Key, Link2, Sparkles, Users, EyeOff, Lock,
} from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { fetchSchema, refreshSchema, deleteCsvUpload, fetchWorkspaces } from "../services/api";
import CsvUploadModal from "../components/Csv/CsvUploadModal";

function TableNode({ table, inWorkspace, onDelete, deleting }) {
  const [open, setOpen] = useState(true);

  const pkCol = table.columns?.find((c) => c.tag === "PK" || c.is_primary_key);
  const uqCount = table.columns?.filter((c) => c.tag === "UNIQUE" || (c.is_unique && !c.is_primary_key)).length || 0;
  const fkCount = table.columns?.filter((c) => c.tag === "FK" || c.is_foreign_key).length || 0;

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-surface shadow-sm transition-all hover:shadow-md">
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors hover:bg-slate-50"
      >
        <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-emerald-100 text-emerald-600">
          <FileSpreadsheet size={18} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-semibold text-slate-800">{table.display_name || table.name}</p>
            {inWorkspace ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-bold text-blue-700">
                <Users size={10} /> Shared by {table.is_mine ? "you" : table.uploaded_by}
              </span>
            ) : (
              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                Active CSV
              </span>
            )}
            {pkCol && (
              <span className="flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                <Key size={10} /> PK: {pkCol.name}
              </span>
            )}
            {uqCount > 0 && (
              <span className="rounded-full bg-purple-100 px-2 py-0.5 text-[10px] font-bold text-purple-700">
                {uqCount} Unique
              </span>
            )}
            {fkCount > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-bold text-blue-700">
                <Link2 size={10} /> {fkCount} FK
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-slate-400">
            {table.columns.length} columns {table.row_count != null && `· ${table.row_count} rows`}
            {table.display_name && table.display_name !== table.name && ` (table: ${table.name})`}
            {table.uploaded_at && ` · uploaded ${new Date(table.uploaded_at).toLocaleDateString()}`}
          </p>
        </div>
        {open ? <ChevronDown size={16} className="text-slate-400" /> : <ChevronRight size={16} className="text-slate-400" />}
      </button>

      {open && (
        <div className="space-y-3 border-t border-slate-100 bg-slate-50/50 px-4 py-3">
          {table.ai_constraint_reasoning && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50/90 p-2.5 text-xs text-amber-900">
              <Sparkles size={14} className="mt-0.5 shrink-0 text-amber-600" />
              <div>
                <span className="font-semibold text-amber-950">AI & Records Constraint Judgment: </span>
                <span>{table.ai_constraint_reasoning}</span>
              </div>
            </div>
          )}

          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs text-slate-400">
                <th className="pb-2 text-left font-medium">Column</th>
                <th className="pb-2 text-left font-medium">Constraints</th>
                <th className="pb-2 text-right font-medium">Type</th>
              </tr>
            </thead>
            <tbody>
              {table.columns.map((col) => {
                const isPk = col.tag === "PK" || col.is_primary_key;
                const isUq = col.tag === "UNIQUE" || (col.is_unique && !isPk);
                const isFk = col.tag === "FK" || col.is_foreign_key;
                const isNn = col.is_not_null;

                return (
                  <tr key={col.name} className="border-t border-slate-100">
                    <td className="flex items-center gap-2 py-2 font-mono text-xs text-slate-700">
                      <Columns3 size={13} className="shrink-0 text-slate-400" />
                      <span className={isPk ? "font-bold text-slate-900" : ""}>{col.name}</span>
                    </td>
                    <td className="py-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {isPk && (
                          <span className="inline-flex items-center gap-0.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                            <Key size={10} /> PK
                          </span>
                        )}
                        {isUq && (
                          <span className="rounded bg-purple-100 px-1.5 py-0.5 text-[10px] font-bold text-purple-700">UNIQUE</span>
                        )}
                        {isFk && (
                          <span
                            title={col.references_table ? `Foreign Key referencing ${col.references_table}.${col.references_column || 'id'}` : "Foreign Key"}
                            className="inline-flex items-center gap-0.5 rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-bold text-blue-700"
                          >
                            <Link2 size={10} /> FK{col.references_table ? ` → ${col.references_table}` : ""}
                          </span>
                        )}
                        {isNn && !isPk && (
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">NOT NULL</span>
                        )}
                        {col.is_sensitive && (
                          <span
                            title="Values in this column are masked in query results"
                            className="inline-flex items-center gap-0.5 rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700"
                          >
                            <EyeOff size={10} /> MASKED
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-2 text-right">
                      {col.type && (
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600">{col.type}</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {table.is_mine !== false && onDelete && (
            <div className="flex justify-end pt-1">
              <button
                onClick={() => onDelete(table)}
                disabled={deleting}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-surface px-3 py-1.5 text-xs font-semibold text-red-600 shadow-sm hover:border-red-300 hover:bg-red-50 disabled:opacity-50"
              >
                <Trash2 size={13} />
                {deleting ? "Deleting…" : "Delete this file"}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function DatabaseSchemaPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const workspaceId = searchParams.get("workspace");
  const inWorkspace = Boolean(workspaceId);

  const [schema, setSchema] = useState(null);
  const [workspaces, setWorkspaces] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [search, setSearch] = useState("");
  const [showUploadModal, setShowUploadModal] = useState(false);

  useEffect(() => {
    fetchWorkspaces().then(setWorkspaces).catch(() => setWorkspaces([]));
  }, []);

  const load = useCallback(() => {
    setLoading(true);
    setError("");
    fetchSchema(workspaceId)
      .then(setSchema)
      .catch((e) => {
        setSchema(null);
        setError(e.message || "Could not load the schema.");
      })
      .finally(() => setLoading(false));
  }, [workspaceId]);

  useEffect(load, [load]);

  const chooseSource = (value) => {
    setSearch("");
    setSearchParams(value ? { workspace: value } : {});
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshSchema();
      load();
    } finally {
      setRefreshing(false);
    }
  };

  const handleDelete = async (uploadId, filename) => {
    if (!uploadId) return;
    if (!confirm(`Are you sure you want to delete "${filename}" and remove its table from the system database?`)) return;
    setDeleting(true);
    try {
      await deleteCsvUpload(uploadId);
      load();
    } catch (e) {
      alert(e.message || "Failed to delete file.");
    } finally {
      setDeleting(false);
    }
  };

  const term = search.toLowerCase();
  const tables =
    schema?.tables?.filter(
      (t) =>
        t.name.toLowerCase().includes(term) ||
        (t.display_name && t.display_name.toLowerCase().includes(term)) ||
        t.columns?.some((c) => c.name.toLowerCase().includes(term))
    ) || [];

  const hasFiles = schema?.is_uploaded_file === true && schema?.tables?.length > 0;
  const fileCount = schema?.tables?.length || 0;
  const wsInfo = schema?.workspace;
  const canUploadToWorkspace = inWorkspace && wsInfo?.role === "admin";
  const canUploadMore = (!inWorkspace && fileCount < 5) || (canUploadToWorkspace && fileCount < 5);

  const subtitle = hasFiles
    ? inWorkspace
      ? `${wsInfo?.name || "Workspace"} · ${fileCount} shared file${fileCount === 1 ? "" : "s"} (${fileCount}/5) · ${schema.row_count || 0} rows`
      : `${fileCount} uploaded file${fileCount === 1 ? "" : "s"} (${fileCount}/5 limit) · ${schema.row_count || 0} total rows`
    : inWorkspace
      ? "The workspace admin hasn't uploaded a file yet"
      : "Upload up to 5 CSV files to see schemas and cross-table Foreign Keys";

  return (
    <div className="scrollbar-thin flex-1 overflow-y-auto p-4 sm:p-6">
      {/* Header */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-indigo-500 text-white shadow-md">
            {inWorkspace ? <Users size={22} /> : hasFiles ? <FileSpreadsheet size={22} /> : <Database size={22} />}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold text-slate-800">View Schema</h1>
              {hasFiles && (
                <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                  {inWorkspace ? "Shared" : `${fileCount}/5 Files Active`}
                </span>
              )}
            </div>
            <p className="text-sm text-slate-400">{subtitle}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Choose whose files to look at: mine, or a workspace I belong to */}
          {workspaces.length > 0 && (
            <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-surface px-3 py-2 text-sm shadow-sm">
              <span className="text-xs font-medium text-slate-400">Viewing</span>
              <select
                value={workspaceId || ""}
                onChange={(e) => chooseSource(e.target.value)}
                className="bg-transparent text-sm font-medium text-slate-700 focus:outline-none"
              >
                <option value="">My uploaded files</option>
                {workspaces.map((w) => (
                  <option key={w.id} value={w.id}>
                    Workspace: {w.name} ({w.role})
                  </option>
                ))}
              </select>
            </label>
          )}

          {/* Upload Button (Up to 5 files allowed) */}
          {canUploadMore && (
            <button
              onClick={() => setShowUploadModal(true)}
              className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-brand-600 to-indigo-500 px-4 py-2.5 text-sm font-semibold text-white shadow-md transition-all hover:opacity-90"
            >
              <Upload size={15} />
              {inWorkspace ? "Upload CSV to workspace" : `Upload CSV (${fileCount}/5)`}
            </button>
          )}

          {!canUploadMore && hasFiles && (!inWorkspace || canUploadToWorkspace) && (
            <span className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-500">
              5/5 Files Uploaded (Limit reached)
            </span>
          )}

          {inWorkspace && (
            <button
              onClick={() => navigate(`/new-query?workspace=${workspaceId}`)}
              className="flex items-center gap-1.5 rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-all hover:bg-brand-700"
            >
              <Sparkles size={15} />
              Query Workspace
            </button>
          )}

          {hasFiles && (
            <button
              onClick={handleRefresh}
              disabled={refreshing}
              className="flex items-center gap-2 rounded-xl border border-slate-200 bg-surface px-4 py-2.5 text-sm font-medium text-slate-700 shadow-sm transition-all hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw size={16} className={refreshing ? "animate-spin" : ""} />
              Refresh
            </button>
          )}
        </div>
      </div>

      {/* Loading */}
      {loading && (
        <div className="flex items-center justify-center py-24">
          <Loader2 size={28} className="animate-spin text-brand-500" />
        </div>
      )}

      {/* Error */}
      {!loading && error && (
        <div className="mx-auto max-w-md rounded-xl border border-red-200 bg-red-50 p-4 text-center text-sm text-red-700">
          <Lock size={18} className="mx-auto mb-1" />
          {error}
        </div>
      )}

      {/* Empty state */}
      {!loading && !error && !hasFiles && (
        <div className="flex flex-col items-center justify-center py-24 text-center">
          <div className="mb-5 flex h-20 w-20 items-center justify-center rounded-2xl bg-slate-100">
            <FileSpreadsheet size={38} className="text-slate-300" />
          </div>
          <h2 className="mb-2 text-base font-semibold text-slate-700">
            {inWorkspace ? "No files in this workspace yet" : "No files uploaded yet"}
          </h2>
          <p className="mb-6 max-w-xs text-sm text-slate-400">
            {inWorkspace
              ? canUploadToWorkspace
                ? "Upload CSV files (up to 5) and every member of the workspace will see their schemas and foreign key connections here."
                : "Once the workspace admin uploads CSV files, their schemas will appear here."
              : "Upload up to 5 CSV files. Once uploaded, their schemas, Primary Keys, and cross-table Foreign Keys will appear here automatically."}
          </p>
          <div className="flex gap-3">
            {(!inWorkspace || canUploadToWorkspace) && (
              <button
                onClick={() => setShowUploadModal(true)}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-brand-600 to-indigo-500 px-5 py-2.5 text-sm font-semibold text-white shadow-md hover:opacity-90"
              >
                <Upload size={16} />
                {inWorkspace ? "Upload CSV to workspace" : "Upload CSV File"}
              </button>
            )}
            <button
              onClick={() => navigate(inWorkspace ? "/workspaces" : "/")}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-surface px-5 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-50"
            >
              {inWorkspace ? "Back to Workspaces" : "Go to Home"}
            </button>
          </div>
        </div>
      )}

      {/* Schema */}
      {!loading && !error && hasFiles && (
        <>
          <div className="mb-6 flex flex-col items-center justify-between gap-4 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 sm:flex-row">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-emerald-600 text-white">
                {inWorkspace ? <Users size={20} /> : <FileSpreadsheet size={20} />}
              </div>
              <div>
                {inWorkspace ? (
                  <>
                    <p className="text-sm font-bold text-emerald-900">
                      {fileCount} files shared in <span className="font-mono">{wsInfo?.name}</span> ({fileCount}/5)
                    </p>
                    <p className="text-xs text-emerald-700">
                      You are {wsInfo?.role === "admin" ? "an admin" : `a${/^[aeiou]/i.test(wsInfo?.role || "") ? "n" : ""} ${wsInfo?.role}`}
                      {schema.hidden_tables > 0 &&
                        ` · ${schema.hidden_tables} file${schema.hidden_tables === 1 ? "" : "s"} hidden by workspace restrictions`}
                    </p>
                  </>
                ) : (
                  <>
                    <p className="text-sm font-bold text-emerald-900">
                      Active Schema: {fileCount} file{fileCount === 1 ? "" : "s"} ({fileCount}/5 uploaded)
                    </p>
                    <p className="text-xs text-emerald-700">
                      {schema.row_count} total rows · Cross-table relationships and Foreign Keys mapped
                    </p>
                  </>
                )}
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                onClick={() => navigate("/new-query")}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow hover:bg-emerald-700"
              >
                <Sparkles size={14} />
                Ask questions in Chat
                <ArrowRight size={14} />
              </button>
            </div>
          </div>

          <div className="mb-4 flex items-center gap-2 rounded-xl border border-slate-200 bg-surface px-4 py-2.5 shadow-sm">
            <Search size={16} className="text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search files or columns..."
              className="flex-1 bg-transparent text-sm text-slate-700 placeholder:text-slate-400 focus:outline-none"
            />
          </div>

          <div className="grid max-w-2xl gap-4">
            {tables.map((table) => (
              <TableNode
                key={table.upload_id || table.name}
                table={table}
                inWorkspace={inWorkspace}
                deleting={deleting}
                onDelete={(t) => handleDelete(t.upload_id, t.filename)}
              />
            ))}
            {tables.length === 0 && <p className="text-sm text-slate-400">No files or columns match “{search}”.</p>}
          </div>
        </>
      )}

      {showUploadModal && (
        <CsvUploadModal
          workspaceId={workspaceId}
          onClose={() => setShowUploadModal(false)}
          onSuccess={() => {
            setShowUploadModal(false);
            load();
          }}
        />
      )}
    </div>
  );
}
