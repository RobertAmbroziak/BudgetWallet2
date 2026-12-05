import { API_BASE } from "./config";
import { getLang, tr } from "../i18n";
import type { AuthResponse } from "./types";

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  /** Every validation message the server sent (400); empty when there were none. */
  readonly errors: string[];

  constructor(status: number, code: string, message: string, errors: string[] = []) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.errors = errors;
  }
}

/**
 * The access token lives only in memory. It is never written to localStorage, so XSS cannot
 * read it after a page reload; the session is restored from the httpOnly refresh cookie instead.
 */
let accessToken: string | null = null;
let refreshing: Promise<AuthResponse | null> | null = null;
let onSessionExpired: (() => void) | null = null;

export function setSessionExpiredHandler(handler: (() => void) | null) {
  onSessionExpired = handler;
}

export function setAccessToken(token: string | null) {
  accessToken = token;
}

/** Exchanges the refresh cookie for a new access token (the cookie is rotated by the server). */
export function refreshSession(): Promise<AuthResponse | null> {
  if (!refreshing) {
    refreshing = (async () => {
      try {
        const res = await fetch(`${API_BASE}/api/auth/refresh`, {
          method: "POST",
          credentials: "include",
          headers: { "X-BW-Client": "web", "Accept-Language": getLang() },
        });
        if (!res.ok) {
          accessToken = null;
          return null;
        }
        const data = (await res.json()) as AuthResponse;
        accessToken = data.accessToken;
        return data;
      } catch {
        accessToken = null;
        return null;
      } finally {
        refreshing = null;
      }
    })();
  }
  return refreshing;
}

interface RequestOptions {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: unknown;
  /** Send the access token and try to refresh once on 401. Set false for public endpoints. */
  auth?: boolean;
}

export async function request<T>(path: string, options: RequestOptions = {}, retried = false): Promise<T> {
  const { method = "GET", body, auth = false } = options;

  const headers: Record<string, string> = {
    "X-BW-Client": "web",
    Accept: "application/json",
    "Accept-Language": getLang(),
  };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (auth && accessToken) headers["Authorization"] = `Bearer ${accessToken}`;

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      credentials: "include",
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, "network", tr("Brak połączenia z serwerem. Sprawdź internet i spróbuj ponownie.", "Cannot reach the server. Check your connection and try again."));
  }

  if (res.status === 401 && auth && !retried) {
    const session = await refreshSession();
    if (session) {
      return request<T>(path, options, true);
    }
    onSessionExpired?.();
  }

  if (!res.ok) {
    let payload: { code?: string; message?: string; errors?: unknown } = {};
    try {
      payload = (await res.json()) as typeof payload;
    } catch {
      // response body was not JSON
    }
    const errors = Array.isArray(payload.errors)
      ? payload.errors.filter((item): item is string => typeof item === "string")
      : [];
    throw new ApiError(
      res.status,
      payload.code ?? "error",
      payload.message ?? tr(`Wystąpił błąd serwera (${res.status}).`, `Server error (${res.status}).`),
      errors,
    );
  }

  if (res.status === 204) return undefined as T;
  // An endpoint answering "nothing" (e.g. no current budget yet) sends 200 with an empty body.
  const text = await res.text();
  return (text ? JSON.parse(text) : null) as T;
}
