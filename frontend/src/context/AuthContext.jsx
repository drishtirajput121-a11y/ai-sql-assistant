import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { fetchMe, getToken, login as apiLogin, setToken, signup as apiSignup } from "../services/api";

const AuthContext = createContext(null);

/** "Drishti Rajput" -> "DR", "aanya" -> "A" */
export function getInitials(name = "") {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  const letters = parts.length === 1 ? parts[0][0] : parts[0][0] + parts[parts.length - 1][0];
  return letters.toUpperCase();
}

/**
 * Who is logged in. The JWT lives in localStorage so a refresh keeps you signed in;
 * on startup it is checked against the server (GET /api/auth/me) before any page shows.
 */
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [checking, setChecking] = useState(() => Boolean(getToken()));

  // Restore the session after a refresh.
  useEffect(() => {
    if (!getToken()) return;
    let cancelled = false;
    fetchMe()
      .then((u) => !cancelled && setUser(u))
      .catch((err) => {
        // Only a rejected token logs you out; a backend that's merely down shouldn't.
        if (err.status === 401) setToken(null);
      })
      .finally(() => !cancelled && setChecking(false));
    return () => {
      cancelled = true;
    };
  }, []);

  const logout = useCallback(() => {
    setToken(null);
    setUser(null);
    localStorage.removeItem("activeWorkspaceId");
    localStorage.removeItem("workspaceScopeExplicit");
  }, []);

  // api.js fires this when any request comes back 401 (expired / revoked token).
  useEffect(() => {
    window.addEventListener("auth:unauthorized", logout);
    return () => window.removeEventListener("auth:unauthorized", logout);
  }, [logout]);

  const finishAuth = useCallback((data) => {
    setToken(data.access_token);
    setUser(data.user);
    return data.user;
  }, []);

  const login = useCallback(async (email, password) => finishAuth(await apiLogin(email, password)), [finishAuth]);
  const signup = useCallback(
    async (name, email, password) => finishAuth(await apiSignup(name, email, password)),
    [finishAuth]
  );

  const value = useMemo(
    () => ({ user, checking, isAuthenticated: Boolean(user), login, signup, logout }),
    [user, checking, login, signup, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}
