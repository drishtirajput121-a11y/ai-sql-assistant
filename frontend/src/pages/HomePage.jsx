import { Sparkles, Database, ArrowRight, Zap, ShieldCheck, BarChart3 } from "lucide-react";
import { useNavigate } from "react-router-dom";

const features = [
  {
    icon: Zap,
    title: "Natural Language",
    desc: "Ask questions in plain English — no SQL knowledge needed.",
  },
  {
    icon: ShieldCheck,
    title: "Safe & Validated",
    desc: "Every query is checked for harmful operations before execution.",
  },
  {
    icon: BarChart3,
    title: "Smart Visualization",
    desc: "Auto-detects the best chart type for your results.",
  },
];

/**
 * Landing / home page. Light theme = soft lavender + white; dark theme = deep navy-violet.
 * Uses Tailwind `dark:` variants (the <html class="dark"> switch from SettingsContext).
 */
export default function HomePage() {
  const navigate = useNavigate();

  return (
    <div className="relative isolate flex min-h-full flex-col items-center justify-center overflow-hidden bg-gradient-to-b from-violet-50 via-[#f7f5ff] to-white px-4 py-14 dark:from-[#0b0a1c] dark:via-[#0d0b22] dark:to-[#0a0918]">
      {/* Soft violet shapes in the corners */}
      <div className="pointer-events-none absolute -left-40 -top-32 -z-10 h-[24rem] w-[36rem] rounded-[40%_60%_70%_30%/40%_40%_60%_60%] bg-violet-300/50 blur-3xl dark:bg-violet-700/25" />
      <div className="pointer-events-none absolute -bottom-40 -right-32 -z-10 h-[26rem] w-[38rem] rounded-[60%_40%_30%_70%/50%_60%_40%_50%] bg-indigo-300/50 blur-3xl dark:bg-indigo-700/25" />

      {/* Hero */}
      <div className="relative mb-14 text-center">
        <div className="mx-auto mb-7 flex h-24 w-24 items-center justify-center rounded-3xl border border-violet-200 bg-white shadow-lg shadow-violet-500/10 dark:border-white/10 dark:bg-white/[0.04] dark:shadow-none">
          <Database size={42} strokeWidth={1.6} className="text-violet-600 dark:text-violet-400" />
        </div>

        <h1 className="text-4xl font-extrabold leading-[1.1] tracking-tight text-slate-900 dark:text-white sm:text-6xl">
          Welcome to
          <br />
          <span className="bg-gradient-to-r from-violet-600 to-indigo-500 bg-clip-text text-transparent dark:from-violet-400 dark:to-indigo-400">
            AI SQL
          </span>{" "}
          Assistant
        </h1>

        <p className="mx-auto mt-6 max-w-xl text-base leading-relaxed text-slate-600 dark:text-[#a9a5d6] sm:text-lg">
          Turn your natural-language questions into SQL queries, validated results, and beautiful
          visualizations — all in seconds.
        </p>

        <button
          onClick={() => navigate("/new-query")}
          className="mt-9 inline-flex items-center gap-2.5 rounded-full bg-gradient-to-r from-violet-600 to-indigo-500 px-8 py-4 text-sm font-semibold text-white shadow-lg shadow-violet-500/30 transition-all hover:-translate-y-0.5 hover:shadow-xl hover:shadow-violet-500/40 dark:from-violet-500 dark:to-indigo-500 dark:shadow-violet-500/25"
        >
          <Sparkles size={18} />
          Start a New Query
          <ArrowRight size={16} />
        </button>
      </div>

      {/* Feature cards */}
      <div className="grid w-full max-w-4xl gap-5 sm:grid-cols-3">
        {features.map((f) => (
          <div
            key={f.title}
            className="rounded-3xl border border-violet-100 bg-white/80 p-6 shadow-sm backdrop-blur transition-all hover:-translate-y-1 hover:shadow-lg hover:shadow-violet-500/10 dark:border-white/10 dark:bg-white/[0.03] dark:shadow-none dark:hover:border-violet-400/30 dark:hover:shadow-none"
          >
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-600 to-indigo-600 text-white shadow-md shadow-violet-500/25 dark:from-violet-600 dark:to-indigo-700 dark:shadow-none">
              <f.icon size={22} />
            </div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">{f.title}</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-500 dark:text-[#9a96c8]">{f.desc}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
