import { Sparkles, Database, ArrowRight, Zap, Shield, BarChart3 } from "lucide-react";
import { useNavigate } from "react-router-dom";

const features = [
  {
    icon: Zap,
    title: "Natural Language",
    desc: "Ask questions in plain English — no SQL knowledge needed.",
    gradient: "from-amber-500 to-orange-500",
  },
  {
    icon: Shield,
    title: "Safe & Validated",
    desc: "Every query is checked for harmful operations before execution.",
    gradient: "from-emerald-500 to-teal-500",
  },
  {
    icon: BarChart3,
    title: "Smart Visualization",
    desc: "Auto-detects the best chart type for your results.",
    gradient: "from-brand-500 to-indigo-500",
  },
];

export default function HomePage() {
  const navigate = useNavigate();

  return (
    <div className="flex min-h-full flex-col items-center justify-center px-4 py-12">
      {/* Hero */}
      <div className="relative mb-12 text-center">
        <div className="mx-auto mb-6 flex h-20 w-20 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-500 to-indigo-500 shadow-lg shadow-brand-500/30">
          <Database size={36} className="text-white" />
        </div>
        <h1 className="text-3xl font-bold text-slate-800 sm:text-4xl">
          Welcome to <span className="bg-gradient-to-r from-brand-600 to-indigo-500 bg-clip-text text-transparent">AI SQL Assistant</span>
        </h1>
        <p className="mx-auto mt-4 max-w-lg text-base leading-relaxed text-slate-500">
          Turn your natural-language questions into SQL queries, validated results, and beautiful visualizations — all in seconds.
        </p>

        <button
          onClick={() => navigate("/new-query")}
          className="mt-8 inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-brand-600 to-indigo-500 px-6 py-3.5 text-sm font-semibold text-white shadow-lg shadow-brand-600/25 transition-all hover:shadow-xl hover:shadow-brand-600/30"
        >
          <Sparkles size={18} />
          Start a New Query
          <ArrowRight size={16} />
        </button>
      </div>

      {/* Feature cards */}
      <div className="grid w-full max-w-3xl gap-4 sm:grid-cols-3">
        {features.map((f) => (
          <div
            key={f.title}
            className="group rounded-2xl border border-slate-200 bg-surface p-6 shadow-card transition-all hover:-translate-y-1 hover:shadow-lg"
          >
            <div
              className={`mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br ${f.gradient} text-white shadow-md`}
            >
              <f.icon size={20} />
            </div>
            <h3 className="text-sm font-semibold text-slate-800">{f.title}</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-500">{f.desc}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
