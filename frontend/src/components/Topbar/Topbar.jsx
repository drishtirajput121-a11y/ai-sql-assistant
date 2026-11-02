import { Bell, ChevronDown, Moon, Sun } from "lucide-react";
import { currentUser } from "../../data/mockData";
import { useSettings } from "../../context/SettingsContext";

export default function Topbar() {
  const { settings, toggleTheme } = useSettings();
  const isDark = settings.theme === "dark";

  return (
    <header className="flex h-16 flex-shrink-0 items-center justify-end gap-4 border-b border-slate-200 bg-surface px-6">
      {/* Name comes from Settings -> Database Display Name */}
      <div className="flex items-center gap-2 rounded-full bg-emerald-50 px-3 py-1.5 text-sm font-medium text-emerald-700">
        <span className="h-2 w-2 rounded-full bg-emerald-500" />
        Connected to {settings.database_display_name}
      </div>

      <button
        onClick={toggleTheme}
        aria-label={isDark ? "Switch to light theme" : "Switch to dark theme"}
        title={isDark ? "Switch to light theme" : "Switch to dark theme"}
        className="rounded-full p-2 text-slate-500 hover:bg-slate-100"
      >
        {isDark ? <Sun size={18} /> : <Moon size={18} />}
      </button>

      <button className="rounded-full p-2 text-slate-500 hover:bg-slate-100">
        <Bell size={18} />
      </button>

      <button className="flex items-center gap-2 rounded-full py-1 pl-1 pr-2 hover:bg-slate-100">
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-600 text-sm font-semibold text-white">
          {currentUser.initials}
        </span>
        <span className="text-sm font-medium text-slate-700">{currentUser.name}</span>
        <ChevronDown size={16} className="text-slate-400" />
      </button>
    </header>
  );
}
