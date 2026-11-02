import { useState } from "react";
import { AlertCircle, Database, Eye, EyeOff, Moon, Sparkles, Sun } from "lucide-react";
import { useSettings } from "../../context/SettingsContext";

/** Shared shell for the login / sign-up pages: brand panel on the left, form card on the right. */
export default function AuthLayout({ title, subtitle, children, footer }) {
  const { settings, toggleTheme } = useSettings();
  const isDark = settings.theme === "dark";

  return (
    <div className="flex min-h-screen bg-slate-50">
      {/* Brand panel (hidden on small screens) */}
      <div className="keep-light relative hidden w-[44%] flex-col justify-between overflow-hidden bg-navy-950 p-12 lg:flex">
        <div className="absolute -right-24 -top-24 h-72 w-72 rounded-full bg-brand-600/30 blur-3xl" />
        <div className="absolute -bottom-24 -left-16 h-72 w-72 rounded-full bg-indigo-500/20 blur-3xl" />

        <div className="relative flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-600">
            <Database size={20} className="text-white" />
          </div>
          <p className="text-lg font-semibold text-white">AI SQL Assistant</p>
        </div>

        <div className="relative">
          <Sparkles size={28} className="text-brand-500" />
          <h2 className="mt-4 text-3xl font-bold leading-tight text-white">
            Ask your database anything, in plain English.
          </h2>
          <p className="mt-3 max-w-md text-sm leading-relaxed text-slate-300">
            Natural language becomes validated, read-only SQL with instant tables and charts.
          </p>
        </div>

        <p className="relative text-xs text-slate-400">Natural Language → SQL → Insights</p>
      </div>

      {/* Form side */}
      <div className="relative flex flex-1 items-center justify-center px-6 py-12">
        <button
          onClick={toggleTheme}
          aria-label={isDark ? "Switch to light theme" : "Switch to dark theme"}
          className="absolute right-6 top-6 rounded-full p-2 text-slate-500 hover:bg-slate-100"
        >
          {isDark ? <Sun size={18} /> : <Moon size={18} />}
        </button>

        <div className="w-full max-w-md">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-600">
              <Database size={20} className="text-white" />
            </div>
            <p className="text-lg font-semibold text-slate-800">AI SQL Assistant</p>
          </div>

          <h1 className="text-2xl font-bold text-slate-900">{title}</h1>
          <p className="mt-1.5 text-sm text-slate-500">{subtitle}</p>

          <div className="mt-8">{children}</div>
          <div className="mt-6 text-center text-sm text-slate-500">{footer}</div>
        </div>
      </div>
    </div>
  );
}

export function AuthError({ message }) {
  if (!message) return null;
  return (
    <div
      role="alert"
      className="mb-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-700"
    >
      <AlertCircle size={16} className="mt-0.5 flex-shrink-0" />
      <span>{message}</span>
    </div>
  );
}

/** Labelled input; type="password" gets a show/hide button. */
export function AuthField({ label, id, type = "text", hint, ...props }) {
  const [shown, setShown] = useState(false);
  const isPassword = type === "password";

  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-slate-700">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          type={isPassword && shown ? "text" : type}
          className={`w-full rounded-xl border border-slate-200 bg-surface px-3.5 py-2.5 text-sm text-slate-800 placeholder:text-slate-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20 ${
            isPassword ? "pr-11" : ""
          }`}
          {...props}
        />
        {isPassword && (
          <button
            type="button"
            onClick={() => setShown((s) => !s)}
            aria-label={shown ? "Hide password" : "Show password"}
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-400 hover:text-slate-600"
          >
            {shown ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        )}
      </div>
      {hint && <p className="mt-1.5 text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

export const submitButtonClass =
  "flex w-full items-center justify-center gap-2 rounded-xl bg-brand-600 px-5 py-3 text-sm font-semibold text-white shadow-sm hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-60";
