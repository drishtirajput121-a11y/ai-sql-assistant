import { useEffect, useState } from "react";
import { Database, ChevronRight, ChevronDown, Table2, Columns3, RefreshCw, Search, Loader2, Key, Link2 } from "lucide-react";
import { fetchSchema, refreshSchema } from "../services/api";

function TableNode({ table }) {
  const [open, setOpen] = useState(false);
  const pkCount = table.columns.filter((c) => c.tag === "PK").length;
  const fkCount = table.columns.filter((c) => c.tag === "FK").length;

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-surface transition-all hover:shadow-md">
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors hover:bg-slate-50"
      >
        <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-indigo-100">
          <Table2 size={16} className="text-indigo-600" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-slate-800">{table.name}</p>
          <p className="text-xs text-slate-400">{table.columns.length} columns</p>
        </div>
        <div className="flex items-center gap-2">
          {pkCount > 0 && (
            <span className="flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
              <Key size={10} /> {pkCount}
            </span>
          )}
          {fkCount > 0 && (
            <span className="flex items-center gap-1 rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-semibold text-blue-700">
              <Link2 size={10} /> {fkCount}
            </span>
          )}
        </div>
        {open ? <ChevronDown size={16} className="text-slate-400" /> : <ChevronRight size={16} className="text-slate-400" />}
      </button>

      {open && (
        <div className="border-t border-slate-100 bg-slate-50/50 px-4 py-3">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs text-slate-400">
                <th className="pb-2 text-left font-medium">Column</th>
                <th className="pb-2 text-right font-medium">Type</th>
              </tr>
            </thead>
            <tbody>
              {table.columns.map((col) => (
                <tr key={col.name} className="border-t border-slate-100">
                  <td className="flex items-center gap-2 py-2 text-slate-700">
                    <Columns3 size={13} className="text-slate-400" />
                    {col.name}
                  </td>
                  <td className="py-2 text-right">
                    {col.tag && (
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          col.tag === "PK"
                            ? "bg-amber-100 text-amber-700"
                            : "bg-blue-100 text-blue-700"
                        }`}
                      >
                        {col.tag}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/**
 * Full Database Schema page — shows all tables, expandable columns, PK/FK tags.
 */
export default function DatabaseSchemaPage() {
  const [schema, setSchema] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState("");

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

  const tables = schema?.tables?.filter((t) =>
    t.name.toLowerCase().includes(search.toLowerCase())
  ) || [];

  return (
    <div className="scrollbar-thin flex-1 overflow-y-auto p-4 sm:p-6">
      {/* Header */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-indigo-500 text-white shadow-md">
            <Database size={22} />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-800">Database Schema</h1>
            <p className="text-sm text-slate-400">{schema?.schema || "public"} · {tables.length} tables</p>
          </div>
        </div>

        <button
          onClick={handleRefresh}
          disabled={refreshing}
          className="flex items-center gap-2 rounded-xl border border-slate-200 bg-surface px-4 py-2.5 text-sm font-medium text-slate-700 shadow-sm transition-all hover:bg-slate-50 disabled:opacity-50"
        >
          <RefreshCw size={16} className={refreshing ? "animate-spin" : ""} />
          Refresh
        </button>
      </div>

      {/* Search */}
      <div className="mb-6 flex items-center gap-2 rounded-xl border border-slate-200 bg-surface px-4 py-2.5 shadow-sm">
        <Search size={16} className="text-slate-400" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search tables..."
          className="flex-1 bg-transparent text-sm text-slate-700 placeholder:text-slate-400 focus:outline-none"
        />
      </div>

      {/* Content */}
      {loading && (
        <div className="flex items-center justify-center py-20">
          <Loader2 size={28} className="animate-spin text-brand-500" />
        </div>
      )}

      {!loading && !schema && (
        <div className="flex flex-col items-center py-20 text-center">
          <Database size={40} className="mb-3 text-slate-300" />
          <p className="text-sm font-medium text-slate-600">Could not load schema</p>
          <p className="text-xs text-slate-400">Make sure the backend is running</p>
        </div>
      )}

      {!loading && schema && (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {tables.map((table) => (
            <TableNode key={table.name} table={table} />
          ))}
        </div>
      )}
    </div>
  );
}
