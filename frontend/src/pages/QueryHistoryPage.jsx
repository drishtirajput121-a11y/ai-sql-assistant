import { useEffect, useState } from "react";
import { History, MessageSquare, ChevronRight, Search, Loader2, Trash2, Clock, BarChart3, XCircle } from "lucide-react";
import { fetchHistory } from "../services/api";

function formatTime(isoString) {
  return new Date(isoString).toLocaleString([], {
    hour: "numeric",
    minute: "2-digit",
    month: "short",
    day: "numeric",
  });
}

/**
 * Query History page — shows all past queries for this session.
 * Includes a search bar, loading state, and empty state.
 */
export default function QueryHistoryPage({ sessionId, refreshKey }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [selectedItem, setSelectedItem] = useState(null);

  useEffect(() => {
    setLoading(true);
    fetchHistory(sessionId, 100)
      .then((data) => setItems(data.items || []))
      .catch(() => setItems([]))
      .finally(() => setLoading(false));
  }, [sessionId, refreshKey]);

  const filtered = items.filter((item) =>
    item.question.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="flex min-h-0 flex-1 overflow-hidden">
      {/* Left list */}
      <div className="flex w-full flex-col border-r border-slate-200 lg:w-96">
        {/* Header */}
        <div className="border-b border-slate-200 bg-white px-6 py-5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-indigo-500 text-white shadow-md">
              <History size={20} />
            </div>
            <div>
              <h1 className="text-lg font-bold text-slate-800">Query History</h1>
              <p className="text-xs text-slate-400">{items.length} queries in this session</p>
            </div>
          </div>

          {/* Search */}
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
            <Search size={16} className="text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search queries..."
              className="flex-1 bg-transparent text-sm text-slate-700 placeholder:text-slate-400 focus:outline-none"
            />
          </div>
        </div>

        {/* List */}
        <div className="scrollbar-thin flex-1 overflow-y-auto p-3">
          {loading && (
            <div className="flex items-center justify-center py-20">
              <Loader2 size={24} className="animate-spin text-brand-500" />
            </div>
          )}

          {!loading && filtered.length === 0 && (
            <div className="flex flex-col items-center py-20 text-center">
              <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100">
                <MessageSquare size={24} className="text-slate-400" />
              </div>
              <p className="text-sm font-medium text-slate-600">No queries found</p>
              <p className="mt-1 text-xs text-slate-400">
                {search ? "Try a different search term" : "Start asking questions!"}
              </p>
            </div>
          )}

          <ul className="space-y-1">
            {filtered.map((item) => (
              <li key={item.id}>
                <button
                  onClick={() => setSelectedItem(item)}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left transition-all ${
                    selectedItem?.id === item.id
                      ? "bg-brand-50 border border-brand-200"
                      : "hover:bg-slate-50"
                  }`}
                >
                  <span
                    className={`flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg ${
                      item.is_blocked
                        ? "bg-red-100 text-red-500"
                        : item.chart_type && item.chart_type !== "table"
                          ? "bg-indigo-100 text-indigo-500"
                          : "bg-slate-100 text-slate-500"
                    }`}
                  >
                    {item.is_blocked ? (
                      <XCircle size={16} />
                    ) : item.chart_type && item.chart_type !== "table" ? (
                      <BarChart3 size={16} />
                    ) : (
                      <MessageSquare size={16} />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-slate-700">
                      {item.question}
                    </span>
                    <span className="flex items-center gap-2 text-xs text-slate-400">
                      <Clock size={12} />
                      {formatTime(item.created_at)}
                      {item.rows_returned != null && (
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
                          {item.rows_returned} rows
                        </span>
                      )}
                    </span>
                  </span>
                  <ChevronRight size={15} className="flex-shrink-0 text-slate-300" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Right detail pane */}
      <div className="hidden flex-1 overflow-y-auto bg-white p-8 lg:block">
        {selectedItem ? (
          <div className="mx-auto max-w-2xl space-y-6">
            <div>
              <h2 className="text-xl font-bold text-slate-800">{selectedItem.question}</h2>
              <p className="mt-1 text-sm text-slate-400">{formatTime(selectedItem.created_at)}</p>
            </div>

            {selectedItem.is_blocked && (
              <div className="flex items-start gap-2 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
                <XCircle size={16} className="mt-0.5 flex-shrink-0" />
                <p>This query was blocked by the validator.</p>
              </div>
            )}

            {selectedItem.generated_sql && (
              <div className="overflow-hidden rounded-xl border border-slate-200">
                <div className="bg-slate-50 px-4 py-2.5 text-sm font-medium text-slate-700">
                  Generated SQL
                </div>
                <pre className="overflow-x-auto bg-slate-900 px-4 py-4 text-sm leading-relaxed text-slate-100">
                  <code className="font-mono">{selectedItem.generated_sql}</code>
                </pre>
              </div>
            )}

            <div className="grid grid-cols-3 gap-3">
              {selectedItem.rows_returned != null && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-center">
                  <p className="text-2xl font-bold text-slate-800">{selectedItem.rows_returned}</p>
                  <p className="text-xs text-slate-500">Rows Returned</p>
                </div>
              )}
              {selectedItem.execution_time_ms != null && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-center">
                  <p className="text-2xl font-bold text-slate-800">{Math.round(selectedItem.execution_time_ms)}</p>
                  <p className="text-xs text-slate-500">Execution (ms)</p>
                </div>
              )}
              {selectedItem.chart_type && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-center">
                  <p className="text-2xl font-bold capitalize text-slate-800">{selectedItem.chart_type}</p>
                  <p className="text-xs text-slate-500">Chart Type</p>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="flex h-full flex-col items-center justify-center text-center">
            <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-slate-100">
              <History size={28} className="text-slate-400" />
            </div>
            <p className="text-sm font-medium text-slate-600">Select a query to view details</p>
            <p className="mt-1 text-xs text-slate-400">Click on any item in the list</p>
          </div>
        )}
      </div>
    </div>
  );
}
