import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { authApi } from "./authApi";
import { refreshSession, setAccessToken, setSessionExpiredHandler } from "../lib/api";
import type { AuthResponse, ProvidersResponse, UserDto } from "../lib/types";

type Status = "loading" | "anonymous" | "authenticated";

interface AuthContextValue {
  status: Status;
  user: UserDto | null;
  providers: ProvidersResponse;
  /** Stores a session returned by login / change-password / refresh. */
  applySession: (session: AuthResponse) => void;
  /** Replaces the cached profile after an edit. */
  setUser: (user: UserDto) => void;
  logout: () => Promise<void>;
}

const NO_PROVIDERS: ProvidersResponse = { google: false, facebook: false };

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>("loading");
  const [user, setUserState] = useState<UserDto | null>(null);
  const [providers, setProviders] = useState<ProvidersResponse>(NO_PROVIDERS);

  const applySession = useCallback((session: AuthResponse) => {
    setAccessToken(session.accessToken);
    setUserState(session.user);
    setStatus("authenticated");
  }, []);

  const clearSession = useCallback(() => {
    setAccessToken(null);
    setUserState(null);
    setStatus("anonymous");
  }, []);

  useEffect(() => {
    setSessionExpiredHandler(clearSession);
    return () => setSessionExpiredHandler(null);
  }, [clearSession]);

  // On first load: restore the session from the refresh cookie, if there is one.
  useEffect(() => {
    let cancelled = false;
    refreshSession().then((session) => {
      if (cancelled) return;
      if (session) applySession(session);
      else clearSession();
    });
    authApi.providers().then(setProviders).catch(() => setProviders(NO_PROVIDERS));
    return () => {
      cancelled = true;
    };
  }, [applySession, clearSession]);

  const logout = useCallback(async () => {
    try {
      await authApi.logout();
    } catch {
      // Even if the server is unreachable, drop the local session.
    }
    clearSession();
  }, [clearSession]);

  const value = useMemo<AuthContextValue>(() => ({
    status,
    user,
    providers,
    applySession,
    setUser: setUserState,
    logout,
  }), [status, user, providers, applySession, logout]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider.");
  return ctx;
}
