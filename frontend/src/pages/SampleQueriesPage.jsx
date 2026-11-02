import { useEffect, useState } from "react";
import { MessageSquareText, Loader2, Sparkles, ArrowRight, BarChart3, PieChart, Calendar, Users, TrendingUp, LineChart, Link, Award } from "lucide-react";
import { fetchSamples } from "../services/api";
import { useNavigate } from "react-router-dom";

const iconMap = {
  BarChart3,
  PieChart,
  Calendar,
  Users,
  TrendingUp,
  LineChart,
  Link,
  Award,
};

const difficultyColors = {
  beginner: "bg-emerald-100 text-emerald-700",
  intermediate: "bg-amber-100 text-amber-700",
  advanced: "bg-red-100 text-red-700",
};

/**
 * Sample Queries page — curated example questions users can try.
 * Clicking one navigates to the New Query page with pre-filled text.
 */
export default function SampleQueriesPage({ onSelectSample }) {
  const [samples, setSamples] = useState([]);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    fetchSamples()
      .then((data) => setSamples(data.samples || []))
      .catch(() => setSamples([]))
      .finally(() => setLoading(false));
  }, []);

  const categories = [...new Set(samples.map((s) => s.category))];

  const handleClick = (sample) => {
    onSelectSample?.(sample.question);
    navigate("/new-query");
  };

  return (
    <div className="scrollbar-thin flex-1 overflow-y-auto p-4 sm:p-6">
      {/* Header */}
      <div className="mb-6 flex items-center gap-3">
        <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br from-amber-500 to-orange-500 text-white shadow-md">
          <MessageSquareText size={22} />
        </div>
        <div>
          <h1 className="text-xl font-bold text-slate-800">Sample Queries</h1>
          <p className="text-sm text-slate-400">Try these example questions to explore your data</p>
        </div>
      </div>

      {loading && (
        <div className="flex items-center justify-center py-20">
          <Loader2 size={28} className="animate-spin text-brand-500" />
        </div>
      )}

      {!loading && samples.length === 0 && (
        <div className="flex flex-col items-center py-20 text-center">
          <MessageSquareText size={40} className="mb-3 text-slate-300" />
          <p className="text-sm font-medium text-slate-600">No samples available</p>
        </div>
      )}

      {!loading &&
        categories.map((cat) => (
          <div key={cat} className="mb-8">
            <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-slate-500">
              <Sparkles size={14} className="text-brand-500" />
              {cat}
            </h2>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {samples
                .filter((s) => s.category === cat)
                .map((sample) => {
                  const Icon = iconMap[sample.icon] || MessageSquareText;
                  return (
                    <button
                      key={sample.id}
                      onClick={() => handleClick(sample)}
                      className="group flex items-start gap-4 rounded-2xl border border-slate-200 bg-surface p-5 text-left shadow-card transition-all hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-lg"
                    >
                      <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600 transition-colors group-hover:bg-brand-100">
                        <Icon size={18} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-slate-800">{sample.title}</p>
                        <p className="mt-1 text-xs leading-relaxed text-slate-500">
                          {sample.question}
                        </p>
                        <div className="mt-2 flex items-center gap-2">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              difficultyColors[sample.difficulty] || "bg-slate-100 text-slate-600"
                            }`}
                          >
                            {sample.difficulty}
                          </span>
                          <span className="flex items-center gap-1 text-[10px] font-medium text-brand-500 opacity-0 transition-opacity group-hover:opacity-100">
                            Try it <ArrowRight size={10} />
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })}
            </div>
          </div>
        ))}
    </div>
  );
}
