import { ApiError, apiFetch, type ApiFetchOptions } from "@/lib/api-client";
import type { AuthResponse } from "@/types/auth";

let inMemoryAccessToken: string | null = null;
let refreshPromise: Promise<AuthResponse | null> | null = null;

type SessionListener = (auth: AuthResponse | null) => void;
const listeners = new Set<SessionListener>();

export function getAccessToken(): string | null {
  return inMemoryAccessToken;
}

export function setAccessToken(token: string | null): void {
  inMemoryAccessToken = token;
}

export function subscribeSession(listener: SessionListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function notifySession(auth: AuthResponse | null): void {
  for (const listener of listeners) {
    listener(auth);
  }
}

/**
 * Perform a single-flight refresh against `/api/v1/auth/refresh`.
 * Concurrent callers share the same in-flight promise.
 */
export async function refreshAccessToken(): Promise<AuthResponse | null> {
  if (refreshPromise) {
    return refreshPromise;
  }

  refreshPromise = (async () => {
    try {
      const auth = await apiFetch<AuthResponse>("/api/v1/auth/refresh", {
        method: "POST",
      });
      setAccessToken(auth.access_token);
      notifySession(auth);
      return auth;
    } catch {
      setAccessToken(null);
      notifySession(null);
      return null;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

export interface AuthFetchOptions extends Omit<ApiFetchOptions, "accessToken"> {
  skipAuthRefresh?: boolean;
}

/**
 * Authenticated fetch wrapper that attaches the in-memory Bearer token and
 * transparently retries once after a single-flight refresh on 401 responses.
 */
export async function authFetch<T>(
  path: string,
  options: AuthFetchOptions = {}
): Promise<T> {
  const { skipAuthRefresh = false, ...rest } = options;

  try {
    return await apiFetch<T>(path, {
      ...rest,
      accessToken: inMemoryAccessToken,
    });
  } catch (error) {
    if (
      !skipAuthRefresh &&
      error instanceof ApiError &&
      error.status === 401
    ) {
      const refreshed = await refreshAccessToken();
      if (refreshed) {
        return apiFetch<T>(path, {
          ...rest,
          accessToken: refreshed.access_token,
        });
      }
    }
    throw error;
  }
}
