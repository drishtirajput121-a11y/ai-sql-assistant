import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { fetchSettings, updateSettings } from "../services/api";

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
  const [loaded, setLoaded] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const latest = useRef(settings);
  latest.current = settings;

  useEffect(() => {
    applyTheme(settings.theme);
  }, [settings.theme]);

  useEffect(() => {
    fetchSettings()
      .then((data) => setSettings({ ...DEFAULT_SETTINGS, ...data }))
      .catch(() => setLoadFailed(true)) // backend down: keep defaults + locally stored theme
      .finally(() => setLoaded(true));
  }, []);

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
