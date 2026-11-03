import { useEffect, useState } from "react";
import { Database, ChevronRight, ChevronDown, Columns3, RefreshCw, Search, Loader2, FileSpreadsheet, ArrowRight, Upload, Trash2, Key, Link2, Sparkles } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { fetchSchema, refreshSchema, deleteCsvUpload } from "../services/api";
import CsvUploadModal from "../components/Csv/CsvUploadModal";

function TableNode({ table }) {
  const [open, setOpen] = useState(true);

  const pkCol = table.columns?.find((c) => c.tag === "PK" || c.is_primary_key);
  const uqCount = table.columns?.filter((c) => c.tag === "UNIQUE" || (c.is_unique && !c.is_primary_key)).length || 0;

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
              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                Active CSV
              </span>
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
            </div>
              <p className="text-xs text-slate-400 mt-0.5">
                {table.columns.length} columns {table.row_count != null && `· ${table.row_count} rows`}
                {table.display_name && table.display_name !== table.name && ` (table: ${table.name})`}
              </p>
          </div>
          {open ? <ChevronDown size={16} className="text-slate-400" /> : <ChevronRight size={16} className="text-slate-400" />}
      </button>

      {open && (
          <div className="border-t border-slate-100 bg-slate-50/50 px-4 py-3 space-y-3">
            {table.ai_constraint_reasoning && (
              <div className="flex items-start gap-2 rounded-lg bg-amber-50/90 border border-amber-200 p-2.5 text-xs text-amber-900">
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
                      <td className="flex items-center gap-2 py-2 text-slate-700 font-mono text-xs">
                        <Columns3 size={13} className="text-slate-400 shrink-0" />
                        <span className={isPk ? "font-bold text-slate-900" : ""}>{col.name}</span>
                      </td>
                      <td className="py-2">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {isPk && (
                            <span className="inline-flex items-center gap-0.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                              <Key size={10} /> PK
                            </span>
                          )}
                          {isUq && (
                            <span className="rounded bg-purple-100 px-1.5 py-0.5 text-[10px] font-bold text-purple-700">
                              UNIQUE
                            </span>
                          )}
                          {isFk && (
                            <span className="inline-flex items-center gap-0.5 rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-bold text-blue-700">
                              <Link2 size={10} /> FK
                            </span>
                          )}
                          {isNn && !isPk && (
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
                              NOT NULL
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-2 text-right">
                        {col.type && (
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600">
                            {col.type}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
      )}
        </div>
      );
}

      /**
       * View Schema page — shows the schema of the currently uploaded CSV file only.
       * When no file is uploaded, shows an Upload File option.
       * Hides the Upload File option once a file has been uploaded.
       * Judges constraints (Primary Key, Unique, Not Null) by records through AI.
       * Never shows default database tables.
       */
      export default function DatabaseSchemaPage() {
  const navigate = useNavigate();
      const [schema, setSchema] = useState(null);
      const [loading, setLoading] = useState(true);
      const [refreshing, setRefreshing] = useState(false);
      const [deleting, setDeleting] = useState(false);
      const [search, setSearch] = useState("");
      const [showUploadModal, setShowUploadModal] = useState(false);

  const load = () => {
        setLoading(true);
      fetchSchema()
      .then(setSchema)
      .catch(() => setSchema(null))
      .finally(() => setLoading(false));
  };

      useEffect(load, []);

  const handleRefresh = async () => {
        setRefreshing(true);
      try {
        await refreshSchema();
      load();
    } finally {
        setRefreshing(false);
    }
  };

  const handleDelete = async () => {
    if (!schema?.id) return;
      if (!confirm(`Are you sure you want to delete "${schema.filename}" and remove its table from the system database?`)) return;
      setDeleting(true);
      try {
        await deleteCsvUpload(schema.id);
      load();
    } catch (e) {
        alert(e.message || "Failed to delete file.");
    } finally {
        setDeleting(false);
    }
  };

  const tables = schema?.tables?.filter((t) => {
    const term = search.toLowerCase();
      return (
      t.name.toLowerCase().includes(term) ||
      (t.display_name && t.display_name.toLowerCase().includes(term))
      );
  }) || [];

      const hasUploadedFile = schema?.is_uploaded_file === true;

      return (
      <div className="scrollbar-thin flex-1 overflow-y-auto p-4 sm:p-6">
        {/* Header */}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-indigo-500 text-white shadow-md">
              {hasUploadedFile ? <FileSpreadsheet size={22} /> : <Database size={22} />}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-bold text-slate-800">View Schema</h1>
                {hasUploadedFile && (
                  <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                    File Active
                  </span>
                )}
              </div>
              <p className="text-sm text-slate-400">
                {hasUploadedFile
                  ? `${schema.filename} · ${tables.length} table · ${schema.row_count || 0} rows`
                  : "Upload a CSV file to see its schema here"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Upload File option is ONLY shown when no file is uploaded; hidden once a file exists */}
            {!hasUploadedFile && (
              <button
                onClick={() => setShowUploadModal(true)}
                className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-brand-600 to-indigo-500 px-4 py-2.5 text-sm font-semibold text-white shadow-md transition-all hover:opacity-90"
              >
                <Upload size={15} />
                Upload CSV
              </button>
            )}

            {hasUploadedFile && (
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

        {/* Empty state — no file uploaded (Show Upload File option) */}
        {!loading && !hasUploadedFile && (
          <div className="flex flex-col items-center justify-center py-24 text-center">
            <div className="mb-5 flex h-20 w-20 items-center justify-center rounded-2xl bg-slate-100">
              <FileSpreadsheet size={38} className="text-slate-300" />
            </div>
            <h2 className="mb-2 text-base font-semibold text-slate-700">No file uploaded yet</h2>
            <p className="mb-6 max-w-xs text-sm text-slate-400">
              Upload a CSV file from the Home page or click below. Once processed, its schema and judged constraints will appear here automatically.
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => setShowUploadModal(true)}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-brand-600 to-indigo-500 px-5 py-2.5 text-sm font-semibold text-white shadow-md hover:opacity-90"
              >
                <Upload size={16} />
                Upload CSV File
              </button>
              <button
                onClick={() => navigate("/")}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-50"
              >
                Go to Home
              </button>
            </div>
          </div>
        )}

        {/* Uploaded file schema (Upload option is completely hidden) */}
        {!loading && hasUploadedFile && (
          <>
            {/* Info banner */}
            <div className="mb-6 flex flex-col sm:flex-row items-center justify-between gap-4 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-emerald-600 text-white">
                  <FileSpreadsheet size={20} />
                </div>
                <div>
                  <p className="text-sm font-bold text-emerald-900">
                    Schema for: <span className="font-mono">{schema.filename}</span>
                  </p>
                  <p className="text-xs text-emerald-700">
                    {schema.row_count} rows · uploaded {schema.uploaded_at ? new Date(schema.uploaded_at).toLocaleString() : ""}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  onClick={() => navigate("/new-query")}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow hover:bg-emerald-700"
                >
                  Query this file in Chat
                  <ArrowRight size={14} />
                </button>
                <button
                  onClick={handleDelete}
                  disabled={deleting}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-2 text-xs font-semibold text-red-600 shadow-sm hover:bg-red-50 hover:border-red-300 disabled:opacity-50"
                >
                  <Trash2 size={13} />
                  {deleting ? "Deleting…" : "Delete File"}
                </button>
              </div>
            </div>

            {/* Search */}
            <div className="mb-4 flex items-center gap-2 rounded-xl border border-slate-200 bg-surface px-4 py-2.5 shadow-sm">
              <Search size={16} className="text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search columns..."
                className="flex-1 bg-transparent text-sm text-slate-700 placeholder:text-slate-400 focus:outline-none"
              />
            </div>

            {/* Table list */}
            <div className="grid gap-4 max-w-2xl">
              {tables.map((table) => (
                <TableNode key={table.name} table={table} />
              ))}
            </div>
          </>
        )}

        {showUploadModal && (
          <CsvUploadModal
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
