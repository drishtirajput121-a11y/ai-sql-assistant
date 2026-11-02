import { useEffect, useState } from "react";
import {
  Settings, Moon, Sun, BarChart3, Table2, LineChart, Eye, EyeOff,
  Save, Loader2, Check, Database, Hash, Monitor, AlertTriangle, RotateCcw,
} from "lucide-react";
import { DEFAULT_SETTINGS, useSettings } from "../context/SettingsContext";

const MIN_ROWS = 1;
const MAX_ROWS = 10000;

// Exactly three — these are the only chart choices the backend supports.
const CHART_OPTIONS = [
  { value: "bar", label: "Bar Chart", icon: BarChart3, hint: "Table + a bar chart of the numbers" },
  { value: "line", label: "Line Chart", icon: LineChart, hint: "Table + a line chart (good for dates)" },
  { value: "table", label: "Table Only", icon: Table2, hint: "Just the table, no chart" },
];

const FIELD =
  "w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-700 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20";

const TOGGLES = [
  { key: "show_sql_by_default", label: "Show generated SQL by default", hint: "Off = a “Show generated SQL” button appears instead" },
  { key: "show_explanation_by_default", label: "Show query explanation by default", hint: "Off = the explanation panel starts collapsed" },
];

/**
 * Settings page. Everything here is APPLIED, not just stored:
 *  - Theme switches instantly everywhere (and is saved).
 *  - The rest is edited as a draft and takes effect when you press Save.
 */
export default function SettingsPage() {
  const { settings, loaded, loadFailed, save, setTheme } = useSettings();

  const [draft, setDraft] = useState(settings);
  const [rowsText, setRowsText] = useState(String(settings.max_rows));
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");

  // Pick up the server's values once they've arrived (e.g. opening /settings directly).
  useEffect(() => {
    if (loaded) {
      setDraft(settings);
      setRowsText(String(settings.max_rows));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded]);

  const set = (key, value) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
    setSaved(false);
    setError("");
  };

  // Max rows is edited as text so it can be cleared / retyped; validated before saving.
  const rows = Number(rowsText);
  const rowsValid = rowsText.trim() !== "" && Number.isInteger(rows) && rows >= MIN_ROWS && rows <= MAX_ROWS;
  const nameValid = draft.database_display_name.trim().length > 0;

  const FIELDS = ["default_chart_type", "show_sql_by_default", "show_explanation_by_default"];
  const dirty =
    FIELDS.some((k) => draft[k] !== settings[k]) ||
    draft.database_display_name.trim() !== settings.database_display_name ||
    (rowsValid && rows !== settings.max_rows);

  const handleSave = async () => {
    if (!rowsValid || !nameValid) return;
    setSaving(true);
    setError("");
    try {
      await save({
        max_rows: rows,
        default_chart_type: draft.default_chart_type,
        show_sql_by_default: draft.show_sql_by_default,
        show_explanation_by_default: draft.show_explanation_by_default,
        database_display_name: draft.database_display_name.trim(),
      });
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch (err) {
      setError(err.message || "Could not save settings.");
    } finally {
      setSaving(false);
    }
  };

  const resetDraft = () => {
    const d = DEFAULT_SETTINGS;
    setDraft((prev) => ({ ...prev, default_chart_type: d.default_chart_type, show_sql_by_default: d.show_sql_by_default, show_explanation_by_default: d.show_explanation_by_default, database_display_name: d.database_display_name }));
    setRowsText(String(d.max_rows));
    setSaved(false);
  };

  if (!loaded) {
    return (
      <div className="flex flex-1 items-center justify-center">
        <Loader2 size={28} className="animate-spin text-brand-500" />
      </div>
    );
  }

  return (
    <div className="scrollbar-thin flex-1 overflow-y-auto p-4 sm:p-8">
      <div className="mx-auto max-w-2xl">
        {/* Header */}
        <div className="mb-8 flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-indigo-500 text-white shadow-md">
            <Settings size={22} />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-800">Settings</h1>
            <p className="text-sm text-slate-400">Configure your assistant preferences</p>
          </div>
        </div>

        {loadFailed && (
          <div className="mb-6 flex items-start gap-2 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">
            <AlertTriangle size={16} className="mt-0.5 flex-shrink-0" />
            <p>Couldn't reach the backend, so these are default values. Saving will work once it's running again.</p>
          </div>
        )}

        <div className="space-y-6">
          {/* Appearance — applies immediately */}
          <section className="rounded-2xl border border-slate-200 bg-surface p-6 shadow-card">
            <h2 className="mb-1 flex items-center gap-2 text-sm font-semibold text-slate-800">
              <Monitor size={16} className="text-brand-600" />
              Appearance
            </h2>
            <p className="mb-4 text-xs text-slate-400">Applies to every page right away — no need to press Save.</p>
            <div className="flex gap-3">
              {["light", "dark"].map((t) => (
                <button
                  key={t}
                  onClick={() => setTheme(t)}
                  aria-pressed={settings.theme === t}
                  className={`flex flex-1 items-center justify-center gap-2 rounded-xl border-2 px-4 py-3 text-sm font-medium transition-all ${
                    settings.theme === t
                      ? "border-brand-500 bg-brand-50 text-brand-700"
                      : "border-slate-200 text-slate-600 hover:border-slate-300"
                  }`}
                >
                  {t === "light" ? <Sun size={16} /> : <Moon size={16} />}
                  {t.charAt(0).toUpperCase() + t.slice(1)}
                </button>
              ))}
            </div>
          </section>

          {/* Query settings */}
          <section className="rounded-2xl border border-slate-200 bg-surface p-6 shadow-card">
            <h2 className="mb-4 flex items-center gap-2 text-sm font-semibold text-slate-800">
              <Database size={16} className="text-brand-600" />
              Query Settings
            </h2>

            <div className="space-y-5">
              {/* Max rows */}
              <div>
                <label htmlFor="max-rows" className="mb-1.5 flex items-center gap-2 text-sm font-medium text-slate-700">
                  <Hash size={14} className="text-slate-400" />
                  Maximum Rows Returned
                </label>
                <input
                  id="max-rows"
                  type="number"
                  min={MIN_ROWS}
                  max={MAX_ROWS}
                  value={rowsText}
                  onChange={(e) => { setRowsText(e.target.value); setSaved(false); setError(""); }}
                  className={`${FIELD} ${rowsValid ? "" : "border-red-300 focus:border-red-400 focus:ring-red-400/20"}`}
                />
                <p className={`mt-1.5 text-xs ${rowsValid ? "text-slate-400" : "text-red-600"}`}>
                  {rowsValid
                    ? "Applied to every query — even if the AI writes a bigger LIMIT, results are cut to this."
                    : `Enter a whole number from ${MIN_ROWS} to ${MAX_ROWS.toLocaleString()}.`}
                </p>
              </div>

              {/* Default chart */}
              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">Default Chart Type</label>
                <div className="flex flex-col gap-2 sm:flex-row" role="radiogroup" aria-label="Default chart type">
                  {CHART_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      role="radio"
                      aria-checked={draft.default_chart_type === opt.value}
                      onClick={() => set("default_chart_type", opt.value)}
                      className={`flex flex-1 flex-col items-center justify-center gap-1 rounded-xl border-2 px-3 py-3 text-xs font-medium transition-all ${
                        draft.default_chart_type === opt.value
                          ? "border-brand-500 bg-brand-50 text-brand-700"
                          : "border-slate-200 text-slate-600 hover:border-slate-300"
                      }`}
                    >
                      <span className="flex items-center gap-2 text-sm">
                        <opt.icon size={15} />
                        {opt.label}
                      </span>
                      <span className="text-[11px] font-normal opacity-70">{opt.hint}</span>
                    </button>
                  ))}
                </div>
                <p className="mt-1.5 text-xs text-slate-400">
                  Each result also has a Bar / Line / Table switcher. A result with no numbers to plot (or just one row) is always a table.
                </p>
              </div>

              {/* DB display name */}
              <div>
                <label htmlFor="db-name" className="mb-1.5 flex items-center gap-2 text-sm font-medium text-slate-700">
                  <Database size={14} className="text-slate-400" />
                  Database Display Name
                </label>
                <input
                  id="db-name"
                  type="text"
                  maxLength={40}
                  value={draft.database_display_name}
                  onChange={(e) => set("database_display_name", e.target.value)}
                  className={`${FIELD} ${nameValid ? "" : "border-red-300"}`}
                />
                <p className={`mt-1.5 text-xs ${nameValid ? "text-slate-400" : "text-red-600"}`}>
                  {nameValid ? `Shown in the top bar as “Connected to ${draft.database_display_name.trim()}”.` : "The name can't be empty."}
                </p>
              </div>
            </div>
          </section>

          {/* Display toggles */}
          <section className="rounded-2xl border border-slate-200 bg-surface p-6 shadow-card">
            <h2 className="mb-4 flex items-center gap-2 text-sm font-semibold text-slate-800">
              <Eye size={16} className="text-brand-600" />
              Display
            </h2>

            <div className="space-y-1">
              {TOGGLES.map(({ key, label, hint }) => (
                <button
                  key={key}
                  role="switch"
                  aria-checked={draft[key]}
                  onClick={() => set(key, !draft[key])}
                  className="flex w-full items-center justify-between gap-4 rounded-xl px-4 py-3 text-left text-sm transition-colors hover:bg-slate-50"
                >
                  <span className="flex items-start gap-2">
                    {draft[key] ? (
                      <Eye size={16} className="mt-0.5 flex-shrink-0 text-emerald-500" />
                    ) : (
                      <EyeOff size={16} className="mt-0.5 flex-shrink-0 text-slate-400" />
                    )}
                    <span>
                      <span className="block text-slate-700">{label}</span>
                      <span className="block text-xs text-slate-400">{hint}</span>
                    </span>
                  </span>
                  <div className={`h-6 w-10 flex-shrink-0 rounded-full p-0.5 transition-colors ${draft[key] ? "bg-brand-500" : "bg-slate-300"}`}>
                    <div className={`h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${draft[key] ? "translate-x-4" : "translate-x-0"}`} />
                  </div>
                </button>
              ))}
            </div>
          </section>

          {error && (
            <div className="flex items-start gap-2 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
              <AlertTriangle size={16} className="mt-0.5 flex-shrink-0" />
              <p>{error}</p>
            </div>
          )}

          {/* Save */}
          <div className="flex gap-3">
            <button
              onClick={resetDraft}
              className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 px-5 py-3.5 text-sm font-medium text-slate-600 hover:bg-slate-50"
              title="Put the options above back to their defaults (then press Save)"
            >
              <RotateCcw size={15} /> Reset
            </button>
            <button
              onClick={handleSave}
              disabled={saving || !dirty || !rowsValid || !nameValid}
              className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-brand-600 to-indigo-500 px-6 py-3.5 text-sm font-semibold text-white shadow-lg shadow-brand-600/25 transition-all hover:shadow-xl disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none"
            >
              {saving ? <Loader2 size={16} className="animate-spin" /> : saved ? <Check size={16} /> : <Save size={16} />}
              {saving ? "Saving..." : saved ? "Saved!" : dirty ? "Save Settings" : "No changes to save"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
