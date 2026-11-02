import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  History,
  MessageSquare,
  ChevronRight,
  ChevronLeft,
  Search,
  Loader2,
  Trash2,
  Clock,
  BarChart3,
  XCircle,
  CheckCircle2,
  Copy,
  Check,
  Play,
  Table2,
  AlertTriangle,
  X,
} from "lucide-react";
import {
  fetchHistory,
  fetchHistoryStats,
  fetchHistoryItem,
  deleteHistoryItem,
  clearHistory,
} from "../services/api";

const PAGE_SIZE = 20;

const STATUS_FILTERS = [
  { value: "all", label: "All" },
  { value: "success", label: "Successful" },
  { value: "blocked", label: "Blocked" },
];

/* ---------- helpers ---------- */

function formatDateTime(iso) {
  return new Date(iso).toLocaleString([], {
    hour: "numeric",
    minute: "2-digit",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function formatTimeOnly(iso) {
  return new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

function dayLabel(iso) {
  const d = new Date(iso);
  const today = new Date();
  const startOf = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diffDays = Math.round((startOf(today) - startOf(d)) / 86400000);
  if (diffDays === 0) return "Today";
  if (diffDays === 1) return "Yesterday";
  return d.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
}

// Items arrive newest-first, so grouping preserves order.
function groupByDay(items) {
  const groups = [];
  for (const item of items) {
    const label = dayLabel(item.created_at);
    const last = groups[groups.length - 1];
    if (last && last.label === label) last.items.push(item);
    else groups.push({ label, items: [item] });
  }
  return groups;
}

function useDebounced(value, delay = 300) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return debounced;
}

/* ---------- small pieces ---------- */

function StatPill({ label, value }) {
  return (
    <div className="flex-1 rounded-xl bg-slate-50 px-3 py-2 text-center">
      <p className="text-base font-bold text-slate-800">{value ?? "–"}</p>
      <p className="text-[10px] font-medium uppercase tracking-wide text-slate-400">{label}</p>
    </div>
  );
}

function ItemIcon({ item }) {
  if (item.is_blocked) {
    return (
      <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-red-100 text-red-500">
        <XCircle size={16} />
      </span>
    );
  }
  const charted = item.chart_type && item.chart_type !== "table";
  return (
    <span
      className={`flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg ${
        charted ? "bg-indigo-100 text-indigo-500" : "bg-slate-100 text-slate-500"
      }`}
    >
      {charted ? <BarChart3 size={16} /> : <MessageSquare size={16} />}
    </span>
  );
}

function SqlBlock({ sql }) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(sql);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard unavailable (http / permissions) — nothing useful to do */
    }
  };

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200">
      <div className="flex items-center justify-between bg-slate-50 px-4 py-2.5">
        <span className="text-sm font-medium text-slate-700">Generated SQL</span>
        <button
          onClick={copy}
          className="flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-slate-500 hover:bg-slate-200/60 hover:text-slate-700"
        >
          {copied ? <Check size={13} className="text-emerald-500" /> : <Copy size={13} />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <pre className="keep-light scrollbar-thin overflow-x-auto bg-slate-900 px-4 py-4 text-sm leading-relaxed text-slate-100">
        <code className="font-mono">{sql}</code>
      </pre>
    </div>
  );
}

function Metric({ value, label, capitalize = false }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-center">
      <p className={`text-2xl font-bold text-slate-800 ${capitalize ? "capitalize" : ""}`}>{value}</p>
      <p className="text-xs text-slate-500">{label}</p>
    </div>
  );
}

/* ---------- page ---------- */

/**
 * Query History page.
 *
 * - Search, status filter and pagination all happen on the server, so they stay
 *   correct no matter how long the history gets.
 * - "Run again" sends the question back to the chat input (onRerun).
 * - Deep link: /query-history?item=<id> opens that entry (used by the right-panel card).
 */
export default function QueryHistoryPage({ sessionId, refreshKey, onRerun }) {
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");

  const [searchInput, setSearchInput] = useState("");
  const search = useDebounced(searchInput);
  const [status, setStatus] = useState("all");

  const [selected, setSelected] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [busy, setBusy] = useState(false);

  const [searchParams, setSearchParams] = useSearchParams();

  // Ignore responses from stale requests (fast typing / quick filter switching).
  const requestId = useRef(0);

  const loadStats = () =>
    fetchHistoryStats(sessionId)
      .then(setStats)
      .catch(() => setStats(null));

  // (Re)load the first page whenever the filters change.
  useEffect(() => {
    const myId = ++requestId.current;
    setLoading(true);
    setError("");
    fetchHistory(sessionId, { limit: PAGE_SIZE, offset: 0, q: search, status })
      .then((data) => {
        if (myId !== requestId.current) return;
        setItems(data.items || []);
        setTotal(data.total ?? (data.items || []).length);
      })
      .catch((err) => {
        if (myId !== requestId.current) return;
        setItems([]);
        setTotal(0);
        setError(err.message || "Could not load history.");
      })
      .finally(() => {
        if (myId === requestId.current) setLoading(false);
      });
  }, [sessionId, refreshKey, search, status]);

  useEffect(() => {
    loadStats();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId, refreshKey]);

  // Deep link from the right-panel history card.
  useEffect(() => {
    const id = searchParams.get("item");
    if (!id) return;
    fetchHistoryItem(id, sessionId)
      .then(setSelected)
      .catch(() => {})
      .finally(() => setSearchParams({}, { replace: true }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadMore = async () => {
    setLoadingMore(true);
    try {
      const data = await fetchHistory(sessionId, {
        limit: PAGE_SIZE,
        offset: items.length,
        q: search,
        status,
      });
      setItems((prev) => {
        const seen = new Set(prev.map((i) => i.id));
        return [...prev, ...(data.items || []).filter((i) => !seen.has(i.id))];
      });
      setTotal(data.total ?? total);
    } catch (err) {
      setError(err.message || "Could not load more.");
    } finally {
      setLoadingMore(false);
    }
  };

  const select = (item) => {
    setSelected(item);
    setConfirmDelete(false);
  };

  const handleDelete = async () => {
    if (!selected) return;
    setBusy(true);
    try {
      await deleteHistoryItem(selected.id, sessionId);
      setItems((prev) => prev.filter((i) => i.id !== selected.id));
      setTotal((t) => Math.max(0, t - 1));
      setSelected(null);
      loadStats();
    } catch (err) {
      setError(err.message || "Could not delete that entry.");
    } finally {
      setBusy(false);
      setConfirmDelete(false);
    }
  };

  const handleClearAll = async () => {
    setBusy(true);
    try {
      await clearHistory(sessionId);
      setItems([]);
      setTotal(0);
      setSelected(null);
      loadStats();
    } catch (err) {
      setError(err.message || "Could not clear history.");
    } finally {
      setBusy(false);
      setConfirmClear(false);
    }
  };

  const groups = useMemo(() => groupByDay(items), [items]);
  const hasMore = items.length < total;
  const filtering = search.trim() !== "" || status !== "all";
  const historyIsEmpty = stats ? stats.total === 0 : false;

  return (
    <div className="flex min-h-0 flex-1 overflow-hidden">
      {/* ───────── Left: list ───────── */}
      <div
        className={`${
          selected ? "hidden lg:flex" : "flex"
        } w-full flex-col border-r border-slate-200 bg-surface lg:w-96 lg:flex-shrink-0`}
      >
        {/* Header */}
        <div className="border-b border-slate-200 px-5 py-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-indigo-500 text-white shadow-md">
                <History size={20} />
              </div>
              <div>
                <h1 className="text-lg font-bold text-slate-800">Query History</h1>
                <p className="text-xs text-slate-400">Everything you've asked on this device</p>
              </div>
            </div>

            {stats && stats.total > 0 && (
              <button
                onClick={() => (confirmClear ? handleClearAll() : setConfirmClear(true))}
                onBlur={() => setConfirmClear(false)}
                disabled={busy}
                className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors disabled:opacity-50 ${
                  confirmClear
                    ? "bg-red-600 text-white hover:bg-red-700"
                    : "text-slate-500 hover:bg-slate-100 hover:text-red-600"
                }`}
              >
                <Trash2 size={13} />
                {confirmClear ? "Confirm clear" : "Clear all"}
              </button>
            )}
          </div>

          {/* Stats */}
          {stats && stats.total > 0 && (
            <div className="mt-4 flex gap-2">
              <StatPill label="Total" value={stats.total} />
              <StatPill label="Successful" value={stats.successful} />
              <StatPill label="Blocked" value={stats.blocked} />
              <StatPill
                label="Avg ms"
                value={stats.avg_execution_ms != null ? Math.round(stats.avg_execution_ms) : null}
              />
            </div>
          )}

          {/* Search */}
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 focus-within:border-brand-500 focus-within:ring-2 focus-within:ring-brand-500/20">
            <Search size={16} className="text-slate-400" />
            <input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search your questions..."
              className="flex-1 bg-transparent text-sm text-slate-700 placeholder:text-slate-400 focus:outline-none"
            />
            {searchInput && (
              <button
                onClick={() => setSearchInput("")}
                aria-label="Clear search"
                className="text-slate-400 hover:text-slate-600"
              >
                <X size={14} />
              </button>
            )}
          </div>

          {/* Status filter */}
          <div className="mt-3 flex gap-1.5">
            {STATUS_FILTERS.map((f) => (
              <button
                key={f.value}
                onClick={() => setStatus(f.value)}
                className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                  status === f.value
                    ? "bg-brand-600 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {/* List */}
        <div className="scrollbar-thin flex-1 overflow-y-auto p-3">
          {error && (
            <div className="mb-3 flex items-start gap-2 rounded-xl bg-red-50 px-3 py-2.5 text-xs text-red-700">
              <AlertTriangle size={14} className="mt-0.5 flex-shrink-0" />
              <p>{error}</p>
            </div>
          )}

          {loading && (
            <div className="flex items-center justify-center py-20">
              <Loader2 size={24} className="animate-spin text-brand-500" />
            </div>
          )}

          {!loading && items.length === 0 && !error && (
            <div className="flex flex-col items-center px-4 py-20 text-center">
              <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100">
                <MessageSquare size={24} className="text-slate-400" />
              </div>
              <p className="text-sm font-medium text-slate-600">
                {filtering ? "No matching queries" : historyIsEmpty ? "No queries yet" : "Nothing here"}
              </p>
              <p className="mt-1 text-xs text-slate-400">
                {filtering
                  ? "Try a different search or filter"
                  : "Questions you ask in New Query will show up here"}
              </p>
            </div>
          )}

          {!loading &&
            groups.map((group) => (
              <div key={group.label} className="mb-3">
                <p className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                  {group.label}
                </p>
                <ul className="space-y-1">
                  {group.items.map((item) => (
                    <li key={item.id}>
                      <button
                        onClick={() => select(item)}
                        className={`flex w-full items-center gap-3 rounded-xl border px-3 py-3 text-left transition-all ${
                          selected?.id === item.id
                            ? "border-brand-500/40 bg-brand-50"
                            : "border-transparent hover:bg-slate-50"
                        }`}
                      >
                        <ItemIcon item={item} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-slate-700">
                            {item.question}
                          </span>
                          <span className="mt-0.5 flex items-center gap-2 text-xs text-slate-400">
                            <Clock size={12} />
                            {formatTimeOnly(item.created_at)}
                            {item.is_blocked ? (
                              <span className="rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-medium text-red-600">
                                Not run
                              </span>
                            ) : (
                              item.rows_returned != null && (
                                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
                                  {item.rows_returned} rows
                                </span>
                              )
                            )}
                          </span>
                        </span>
                        <ChevronRight size={15} className="flex-shrink-0 text-slate-300" />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}

          {!loading && hasMore && (
            <button
              onClick={loadMore}
              disabled={loadingMore}
              className="mt-1 flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 py-2.5 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-60"
            >
              {loadingMore && <Loader2 size={14} className="animate-spin" />}
              {loadingMore ? "Loading..." : `Load more (${total - items.length} remaining)`}
            </button>
          )}
        </div>
      </div>

      {/* ───────── Right: detail (full screen on mobile, side pane on desktop) ───────── */}
      <div
        className={`${
          selected ? "flex" : "hidden lg:flex"
        } scrollbar-thin min-w-0 flex-1 flex-col overflow-y-auto bg-surface`}
      >
        {selected ? (
          <div className="mx-auto w-full max-w-2xl space-y-6 p-5 sm:p-8">
            {/* Back (mobile only) */}
            <button
              onClick={() => setSelected(null)}
              className="flex items-center gap-1 text-sm font-medium text-slate-500 hover:text-slate-700 lg:hidden"
            >
              <ChevronLeft size={16} /> Back to history
            </button>

            <div>
              <div className="mb-2 flex items-center gap-2">
                {selected.is_blocked ? (
                  <span className="flex items-center gap-1 rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-semibold text-red-600">
                    <XCircle size={12} /> Not run
                  </span>
                ) : (
                  <span className="flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                    <CheckCircle2 size={12} /> Executed
                  </span>
                )}
                <span className="text-xs text-slate-400">{formatDateTime(selected.created_at)}</span>
              </div>
              <h2 className="text-xl font-bold leading-snug text-slate-800">{selected.question}</h2>
            </div>

            {selected.is_blocked && (
              <div className="flex items-start gap-2 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
                <XCircle size={16} className="mt-0.5 flex-shrink-0" />
                <div>
                  <p className="font-medium">This query did not run.</p>
                  {selected.block_reason && (
                    <p className="mt-1 text-xs text-red-600/90">{selected.block_reason}</p>
                  )}
                </div>
              </div>
            )}

            {selected.generated_sql && <SqlBlock sql={selected.generated_sql} />}

            {selected.explanation && (
              <div className="rounded-xl border border-slate-200 p-4">
                <p className="mb-1.5 text-sm font-medium text-slate-700">Explanation</p>
                <p className="whitespace-pre-line text-sm leading-relaxed text-slate-600">
                  {selected.explanation}
                </p>
              </div>
            )}

            {selected.tables_used?.length > 0 && (
              <div>
                <p className="mb-2 text-sm font-medium text-slate-700">Tables used</p>
                <div className="flex flex-wrap gap-2">
                  {selected.tables_used.map((t) => (
                    <span
                      key={t}
                      className="flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700"
                    >
                      <Table2 size={12} /> {t}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {!selected.is_blocked && (
              <div className="grid grid-cols-3 gap-3">
                {selected.rows_returned != null && (
                  <Metric value={selected.rows_returned} label="Rows Returned" />
                )}
                {selected.execution_time_ms != null && (
                  <Metric value={Math.round(selected.execution_time_ms)} label="Execution (ms)" />
                )}
                {selected.chart_type && (
                  <Metric value={selected.chart_type} label="Chart Type" capitalize />
                )}
              </div>
            )}

            {/* Actions */}
            <div className="flex flex-wrap gap-3 border-t border-slate-100 pt-5">
              <button
                onClick={() => onRerun?.(selected.question)}
                className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-brand-600 to-indigo-500 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-brand-600/25 transition-all hover:shadow-xl"
              >
                <Play size={15} /> Run again
              </button>
              <button
                onClick={() => (confirmDelete ? handleDelete() : setConfirmDelete(true))}
                onBlur={() => setConfirmDelete(false)}
                disabled={busy}
                className={`flex items-center gap-2 rounded-xl border px-5 py-2.5 text-sm font-medium transition-colors disabled:opacity-60 ${
                  confirmDelete
                    ? "border-red-600 bg-red-600 text-white hover:bg-red-700"
                    : "border-slate-200 text-slate-600 hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                }`}
              >
                {busy ? <Loader2 size={15} className="animate-spin" /> : <Trash2 size={15} />}
                {confirmDelete ? "Confirm delete" : "Delete"}
              </button>
            </div>
          </div>
        ) : (
          <div className="flex h-full flex-col items-center justify-center p-8 text-center">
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
