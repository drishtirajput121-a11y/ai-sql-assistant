import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { History, MessageSquare, ChevronRight } from "lucide-react";
import PanelCard from "./PanelCard";

import { API_BASE, authFetch } from "../../services/api";

function formatTime(isoString) {
  return new Date(isoString).toLocaleString([], {
    hour: "numeric", minute: "2-digit", month: "short", day: "numeric",
  });
}

// sessionId ties history to this browser tab's conversation.
// refreshKey: bump this number after each new query to trigger a refetch.
export default function QueryHistoryCard({ sessionId, refreshKey }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    authFetch(`${API_BASE}/api/history?session_id=${encodeURIComponent(sessionId)}&limit=10`)
      .then((res) => res.json())
      .then((data) => {
        if (!cancelled) setItems(data.items || []);
      })
      .catch(() => {
        if (!cancelled) setItems([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [sessionId, refreshKey]);

  return (
    <PanelCard icon={History} title="Query History">
      {loading && <p className="text-sm text-slate-400">Loading...</p>}
      {!loading && items.length === 0 && (
        <p className="text-sm text-slate-400">No queries yet in this session.</p>
      )}
      <ul className="scrollbar-thin max-h-72 space-y-1 overflow-y-auto">
        {items.map((item) => (
          <li key={item.id}>
            <button
              onClick={() => navigate(`/query-history?item=${encodeURIComponent(item.id)}`)}
              className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-slate-50"
            >
              <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
                <MessageSquare size={15} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-slate-700">
                  {item.question}
                </span>
                <span className="block text-xs text-slate-400">
                  {item.is_blocked ? "Blocked" : formatTime(item.created_at)}
                </span>
              </span>
              <ChevronRight size={15} className="flex-shrink-0 text-slate-300" />
            </button>
          </li>
        ))}
      </ul>
    </PanelCard>
  );
}
