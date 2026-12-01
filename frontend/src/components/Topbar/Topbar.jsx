import { useEffect, useRef, useState } from "react";
import { Bell, ChevronDown, LogOut, Moon, Sun } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { getInitials, useAuth } from "../../context/AuthContext";
import { useSettings } from "../../context/SettingsContext";

export default function Topbar() {
  const { settings, toggleTheme } = useSettings();
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const isDark = settings.theme === "dark";

  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);

  // Close the account menu on outside click / Escape.
  useEffect(() => {
    if (!menuOpen) return;
    const onClick = (e) => menuRef.current && !menuRef.current.contains(e.target) && setMenuOpen(false);
    const onKey = (e) => e.key === "Escape" && setMenuOpen(false);
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  const handleLogout = () => {
    setMenuOpen(false);
    logout();
    navigate("/login", { replace: true });
  };

  return (
    <header className="flex h-16 flex-shrink-0 items-center justify-end gap-4 border-b border-slate-200 bg-surface px-6">
      {/* Auto-detected by the backend from the connected database engine */}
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

      {/* Logged-in user: name + avatar come from the account, with a log-out menu */}
      <div className="relative" ref={menuRef}>
        <button
          onClick={() => setMenuOpen((o) => !o)}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          className="flex items-center gap-2 rounded-full py-1 pl-1 pr-2 hover:bg-slate-100"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-600 text-sm font-semibold text-white">
            {getInitials(user.name)}
          </span>
          <span className="max-w-[160px] truncate text-sm font-medium text-slate-700">{user.name}</span>
          <ChevronDown size={16} className="text-slate-400" />
        </button>

        {menuOpen && (
          <div
            role="menu"
            className="absolute right-0 top-full z-40 mt-2 w-60 overflow-hidden rounded-xl border border-slate-200 bg-surface shadow-lg"
          >
            <div className="border-b border-slate-200 px-4 py-3">
              <p className="truncate text-sm font-semibold text-slate-800">{user.name}</p>
              <p className="truncate text-xs text-slate-500">{user.email}</p>
            </div>
            <button
              role="menuitem"
              onClick={handleLogout}
              className="flex w-full items-center gap-2 px-4 py-2.5 text-left text-sm text-slate-700 hover:bg-slate-100"
            >
              <LogOut size={16} />
              Log out
            </button>
          </div>
        )}
      </div>

      {/* Always-visible logout, so it never has to be hunted for inside the menu */}
      <button
        onClick={handleLogout}
        aria-label="Log out"
        title="Log out"
        className="rounded-full p-2 text-slate-500 hover:bg-red-50 hover:text-red-600"
      >
        <LogOut size={18} />
      </button>
    </header>
  );
}
