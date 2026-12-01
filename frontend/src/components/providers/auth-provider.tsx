"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { apiFetch } from "@/lib/api-client";
import {
  authFetch,
  refreshAccessToken,
  setAccessToken,
  subscribeSession,
} from "@/lib/auth-client";
import type { AuthResponse, UserPublic } from "@/types/auth";

export interface RegisterInput {
  email: string;
  full_name: string;
  phone?: string | null;
  password: string;
}

export interface LoginInput {
  email: string;
  password: string;
}

interface AuthContextValue {
  user: UserPublic | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  isAdmin: boolean;
  isSuperAdmin: boolean;
  hasPermission: (permission: string) => boolean;
  login: (input: LoginInput) => Promise<UserPublic>;
  register: (input: RegisterInput) => Promise<UserPublic>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<UserPublic | null>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserPublic | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const unsubscribe = subscribeSession((auth) => {
      setUser(auth ? auth.user : null);
    });

    let active = true;
    void (async () => {
      const auth = await refreshAccessToken();
      if (active) {
        setUser(auth ? auth.user : null);
        setIsLoading(false);
      }
    })();

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const login = useCallback(async (input: LoginInput): Promise<UserPublic> => {
    const auth = await apiFetch<AuthResponse>("/api/v1/auth/login", {
      method: "POST",
      body: input,
    });
    setAccessToken(auth.access_token);
    setUser(auth.user);
    return auth.user;
  }, []);

  const register = useCallback(
    async (input: RegisterInput): Promise<UserPublic> => {
      return apiFetch<UserPublic>("/api/v1/auth/register", {
        method: "POST",
        body: input,
      });
    },
    []
  );

  const logout = useCallback(async (): Promise<void> => {
    try {
      await apiFetch("/api/v1/auth/logout", { method: "POST" });
    } finally {
      setAccessToken(null);
      setUser(null);
    }
  }, []);

  const refreshUser = useCallback(async (): Promise<UserPublic | null> => {
    try {
      const me = await authFetch<UserPublic>("/api/v1/auth/me");
      setUser(me);
      return me;
    } catch {
      return null;
    }
  }, []);

  const hasPermission = useCallback(
    (permission: string): boolean => {
      if (!user) return false;
      if (user.role === "SUPER_ADMIN") return true;
      if (user.role !== "ADMIN") return false;
      return user.permissions.includes(permission);
    },
    [user]
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isLoading,
      isAuthenticated: user !== null,
      isAdmin: user?.role === "ADMIN" || user?.role === "SUPER_ADMIN",
      isSuperAdmin: user?.role === "SUPER_ADMIN",
      hasPermission,
      login,
      register,
      logout,
      refreshUser,
    }),
    [user, isLoading, hasPermission, login, register, logout, refreshUser]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside an AuthProvider");
  }
  return ctx;
}
