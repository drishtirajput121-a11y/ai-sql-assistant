import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { fetchSettings, updateSettings } from "../services/api";
import { useAuth } from "./AuthContext";

export const DEFAULT_SETTINGS = {
  theme: "light",
  max_rows: 1000,
  default_chart_type: "bar", // "bar" | "line" | "table"
  show_sql_by_default: true,
  show_explanation_by_default: true,
  database_display_name: "PostgreSQL",
};

// A copy of the theme in localStorage lets index.html apply it before the first paint.
const THEME_KEY = "ai-sql-assistant:theme";

function readStoredTheme() {
  try {
    const t = localStorage.getItem(THEME_KEY);
    return t === "dark" || t === "light" ? t : null;
  } catch {
    return null;
  }
}

function applyTheme(theme) {
  document.documentElement.classList.toggle("dark", theme === "dark");
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    /* storage blocked — the theme still applies for this tab */
  }
}

const SettingsContext = createContext(null);

/**
 * Holds the user's Settings for the whole app. The backend is the source of truth;
 * everything that reads a preference (theme, top bar name, SQL/explanation toggles,
 * chart switcher) goes through useSettings() so a change shows up everywhere at once.
 */
export function SettingsProvider({ children }) {
  const [settings, setSettings] = useState(() => ({
    ...DEFAULT_SETTINGS,
    theme: readStoredTheme() || DEFAULT_SETTINGS.theme,
  }));
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const userIdRef = useRef(userId);
  userIdRef.current = userId;
  const [loaded, setLoaded] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const latest = useRef(settings);
  latest.current = settings;

  useEffect(() => {
    applyTheme(settings.theme);
  }, [settings.theme]);

  // Settings belong to the logged-in user: load them on login, drop them on logout.
  useEffect(() => {
    if (!userId) {
      setSettings({ ...DEFAULT_SETTINGS, theme: readStoredTheme() || DEFAULT_SETTINGS.theme });
      setLoaded(false);
      setLoadFailed(false);
      return;
    }
    setLoaded(false);
    setLoadFailed(false);
    fetchSettings()
      .then((data) => {
        // The theme picked on this device (localStorage) always wins over the server copy.
        // Otherwise a failed/slow save, or toggling while this request is in flight, would
        // snap the page back to the old server theme. If they differ, push ours to the server.
        const localTheme = readStoredTheme();
        const theme = localTheme || (data.theme === "dark" ? "dark" : "light");
        const merged = { ...DEFAULT_SETTINGS, ...data, theme };
        setSettings(merged);
        if (data.theme !== theme) updateSettings(merged).catch(() => {});
      })
      .catch(() => setLoadFailed(true)) // backend down: keep defaults + locally stored theme
      .finally(() => setLoaded(true));
  }, [userId]);

  /** Save a partial update. Throws if the server rejects it, so callers can show the error. */
  const save = useCallback(async (partial) => {
    const next = { ...latest.current, ...partial };
    await updateSettings(next);
    setSettings(next);
    return next;
  }, []);

  /** Theme switches instantly; saving to the server happens in the background. */
  const setTheme = useCallback((theme) => {
    const next = { ...latest.current, theme };
    setSettings(next);
    if (!userIdRef.current) return; // logged out (login page): remember it locally only
    updateSettings(next).catch(() => {
      /* offline: the theme still applies and is remembered in localStorage */
    });
  }, []);

  const toggleTheme = useCallback(
    () => setTheme(latest.current.theme === "dark" ? "light" : "dark"),
    [setTheme]
  );

  const value = useMemo(
    () => ({ settings, loaded, loadFailed, save, setTheme, toggleTheme }),
    [settings, loaded, loadFailed, save, setTheme, toggleTheme]
  );

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings() {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error("useSettings must be used inside <SettingsProvider>");
  return ctx;
}
