import { useEffect, useState } from "react";
import { Settings, Moon, Sun, BarChart3, Table2, LineChart, Eye, EyeOff, Save, Loader2, Check, Database, Hash, Monitor } from "lucide-react";
import { fetchSettings, updateSettings } from "../services/api";

/**
 * Settings page — read / update user preferences.
 */
export default function SettingsPage() {
  const [settings, setSettings] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    fetchSettings()
      .then((data) => setSettings(data))
      .catch(() => setSettings(null))
      .finally(() => setLoading(false));
  }, []);

  const handleSave = async () => {
    if (!settings) return;
    setSaving(true);
    setSaved(false);
    try {
      await updateSettings(settings);
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch {
      // ignore
    } finally {
      setSaving(false);
    }
  };

  const set = (key, value) => setSettings((prev) => ({ ...prev, [key]: value }));

  if (loading) {
    return (
      <div className="flex flex-1 items-center justify-center">
        <Loader2 size={28} className="animate-spin text-brand-500" />
      </div>
    );
  }

  if (!settings) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center text-center">
        <Settings size={40} className="mb-3 text-slate-300" />
        <p className="text-sm text-slate-600">Could not load settings</p>
      </div>
    );
  }

  const chartOptions = [
    { value: "bar", label: "Bar Chart", icon: BarChart3 },
    { value: "line", label: "Line Chart", icon: LineChart },
    { value: "table", label: "Table Only", icon: Table2 },
  ];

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

        <div className="space-y-6">
          {/* Appearance */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card">
            <h2 className="mb-4 flex items-center gap-2 text-sm font-semibold text-slate-800">
              <Monitor size={16} className="text-brand-500" />
              Appearance
            </h2>
            <div className="flex gap-3">
              {["light", "dark"].map((t) => (
                <button
                  key={t}
                  onClick={() => set("theme", t)}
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

          {/* Query Settings */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card">
            <h2 className="mb-4 flex items-center gap-2 text-sm font-semibold text-slate-800">
              <Database size={16} className="text-brand-500" />
              Query Settings
            </h2>

            <div className="space-y-4">
              {/* Max rows */}
              <div>
                <label className="mb-1.5 flex items-center gap-2 text-sm font-medium text-slate-700">
                  <Hash size={14} className="text-slate-400" />
                  Maximum Rows Returned
                </label>
                <input
                  type="number"
                  min={1}
                  max={10000}
                  value={settings.max_rows}
                  onChange={(e) => set("max_rows", Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-700 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
                />
              </div>

              {/* Default chart */}
              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">
                  Default Chart Type
                </label>
                <div className="flex gap-2">
                  {chartOptions.map((opt) => (
                    <button
                      key={opt.value}
                      onClick={() => set("default_chart_type", opt.value)}
                      className={`flex flex-1 items-center justify-center gap-2 rounded-xl border-2 px-3 py-2.5 text-xs font-medium transition-all ${
                        settings.default_chart_type === opt.value
                          ? "border-brand-500 bg-brand-50 text-brand-700"
                          : "border-slate-200 text-slate-600 hover:border-slate-300"
                      }`}
                    >
                      <opt.icon size={14} />
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* DB display name */}
              <div>
                <label className="mb-1.5 flex items-center gap-2 text-sm font-medium text-slate-700">
                  <Database size={14} className="text-slate-400" />
                  Database Display Name
                </label>
                <input
                  type="text"
                  value={settings.database_display_name}
                  onChange={(e) => set("database_display_name", e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-700 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
                />
              </div>
            </div>
          </section>

          {/* Display Toggles */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card">
            <h2 className="mb-4 flex items-center gap-2 text-sm font-semibold text-slate-800">
              <Eye size={16} className="text-brand-500" />
              Display
            </h2>

            <div className="space-y-3">
              {[
                { key: "show_sql_by_default", label: "Show generated SQL by default" },
                { key: "show_explanation_by_default", label: "Show query explanation by default" },
              ].map(({ key, label }) => (
                <button
                  key={key}
                  onClick={() => set(key, !settings[key])}
                  className="flex w-full items-center justify-between rounded-xl px-4 py-3 text-sm transition-colors hover:bg-slate-50"
                >
                  <span className="flex items-center gap-2 text-slate-700">
                    {settings[key] ? (
                      <Eye size={16} className="text-emerald-500" />
                    ) : (
                      <EyeOff size={16} className="text-slate-400" />
                    )}
                    {label}
                  </span>
                  <div
                    className={`h-6 w-10 rounded-full p-0.5 transition-colors ${
                      settings[key] ? "bg-brand-500" : "bg-slate-300"
                    }`}
                  >
                    <div
                      className={`h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${
                        settings[key] ? "translate-x-4" : "translate-x-0"
                      }`}
                    />
                  </div>
                </button>
              ))}
            </div>
          </section>

          {/* Save */}
          <button
            onClick={handleSave}
            disabled={saving}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-brand-600 to-indigo-500 px-6 py-3.5 text-sm font-semibold text-white shadow-lg shadow-brand-600/25 transition-all hover:shadow-xl disabled:opacity-60"
          >
            {saving ? (
              <Loader2 size={16} className="animate-spin" />
            ) : saved ? (
              <Check size={16} />
            ) : (
              <Save size={16} />
            )}
            {saving ? "Saving..." : saved ? "Saved!" : "Save Settings"}
          </button>
        </div>
      </div>
    </div>
  );
}
