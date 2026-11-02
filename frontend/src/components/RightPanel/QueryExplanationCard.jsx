import { useEffect, useState } from "react";
import { Lightbulb, Copy, Loader2, Eye } from "lucide-react";
import { useSettings } from "../../context/SettingsContext";
import PanelCard from "./PanelCard";

import { API_BASE, authFetch } from "../../services/api";

// explanation + sql = fields from the latest /api/query response.
// /api/query no longer waits for the explanation (that was a second, blocking LLM call), so it
// usually arrives empty and this card fetches it from /api/explain while you read the results.
export default function QueryExplanationCard({ explanation: explanationFromQuery, sql, historyId, canExplain }) {
  const { settings } = useSettings();
  const [auto, setAuto] = useState({ key: null, text: "" });
  const [autoLoading, setAutoLoading] = useState(false);

  const wantKey = canExplain && sql && !explanationFromQuery ? `${historyId || ""}|${sql}` : null;

  useEffect(() => {
    if (!wantKey) return;
    const controller = new AbortController();
    setAutoLoading(true);
    authFetch(`${API_BASE}/api/explain`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sql, history_id: historyId || null }),
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then((data) => {
        setAuto({ key: wantKey, text: data.explanation || "" });
        setAutoLoading(false);
      })
      .catch((err) => {
        if (err.name === "AbortError") return; // a newer result replaced this one
        setAuto({ key: wantKey, text: "" });
        setAutoLoading(false);
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantKey]);

  const explanation = explanationFromQuery || (auto.key === wantKey ? auto.text : "");
  const generating = Boolean(wantKey) && !explanation && (autoLoading || auto.key !== wantKey);
  const [extra, setExtra] = useState(null);
  const [loadingAction, setLoadingAction] = useState(null);

  // Settings -> "Show query explanation by default": expanded or collapsed for each new result.
  const [open, setOpen] = useState(settings.show_explanation_by_default);
  useEffect(() => {
    setOpen(settings.show_explanation_by_default);
  }, [explanation, settings.show_explanation_by_default]);

  const runAction = async (action, label) => {
    if (!sql) return;
    setLoadingAction(action);
    setExtra(null);
    try {
      const res = await authFetch(`${API_BASE}/api/${action}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sql }),
      });
      const data = await res.json();
      setExtra({ label, text: data.suggestion || data.explanation || "No response." });
    } catch (err) {
      setExtra({ label, text: `Request failed: ${err.message}` });
    } finally {
      setLoadingAction(null);
    }
  };

  if (generating) {
    return (
      <PanelCard icon={Lightbulb} title="Query Explanation">
        <p className="flex items-center gap-2 text-sm text-slate-400">
          <Loader2 size={14} className="animate-spin" /> Writing the explanation…
        </p>
      </PanelCard>
    );
  }

  if (!explanation) {
    return (
      <PanelCard icon={Lightbulb} title="Query Explanation">
        <p className="text-sm text-slate-400">Ask a question to see its explanation here.</p>
      </PanelCard>
    );
  }

  return (
    <PanelCard
      icon={Lightbulb}
      title="Query Explanation"
      action={
        <button
          onClick={() => navigator.clipboard.writeText(explanation)}
          className="flex items-center gap-1.5 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
        >
          <Copy size={14} />
          Copy
        </button>
      }
    >
      {open ? (
        <p className="text-sm leading-relaxed text-slate-600">{explanation}</p>
      ) : (
        <button
          onClick={() => setOpen(true)}
          className="flex items-center gap-1.5 text-sm font-medium text-brand-600 hover:underline"
        >
          <Eye size={14} /> Show explanation
        </button>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        <button
          onClick={() => runAction("optimize", "Optimization suggestion")}
          disabled={loadingAction === "optimize"}
          className="flex items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-2 text-xs font-medium text-white hover:bg-brand-700 disabled:opacity-60"
        >
          {loadingAction === "optimize" && <Loader2 size={12} className="animate-spin" />}
          Optimize Query
        </button>
        <button
          onClick={() => runAction("explain-simple", "Explained simply")}
          disabled={loadingAction === "explain-simple"}
          className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
        >
          {loadingAction === "explain-simple" && <Loader2 size={12} className="animate-spin" />}
          Explain in Simple Terms
        </button>
      </div>

      {extra && (
        <div className="mt-4 rounded-lg bg-slate-50 p-3 text-sm text-slate-600">
          <p className="mb-1 font-medium text-slate-700">{extra.label}</p>
          <p className="whitespace-pre-line leading-relaxed">{extra.text}</p>
        </div>
      )}
    </PanelCard>
  );
}
