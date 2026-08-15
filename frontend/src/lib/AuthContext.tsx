import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { apiRequest, getToken, setForbiddenHandler, setToken } from "./api";
import { getDeviceFingerprint } from "./fingerprint";
import type { CurrentUser, LoginResponse } from "./types";

interface AuthContextValue {
  user: CurrentUser | null;
  loading: boolean;
  securityBanMessage: string | null;
  dismissSecurityBan: () => void;
  login: (userId: string, password: string) => Promise<CurrentUser>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [securityBanMessage, setSecurityBanMessage] = useState<string | null>(null);

  const logout = useCallback(() => {
    setToken(null);
    setUser(null);
  }, []);

  useEffect(() => {
    setForbiddenHandler((detail) => {
      // Any 403 from the API (device mismatch, ban, revoked admin) forces
      // an immediate client-side logout, per the Device Lock security spec.
      logout();
      setSecurityBanMessage(detail);
    });
  }, [logout]);

  useEffect(() => {
    async function bootstrap() {
      // Warm the fingerprint cache early so login doesn't feel slow.
      await getDeviceFingerprint();

      const token = getToken();
      if (!token) {
        setLoading(false);
        return;
      }
      try {
        const me = await apiRequest<CurrentUser>("/auth/me");
        setUser(me);
      } catch {
        setToken(null);
      } finally {
        setLoading(false);
      }
    }
    bootstrap();
  }, []);

  const login = useCallback(async (userId: string, password: string) => {
    const res = await apiRequest<LoginResponse>("/auth/login", {
      method: "POST",
      body: { user_id: userId, password },
      auth: false,
    });
    setToken(res.access_token);
    const me: CurrentUser = {
      id: "",
      user_id: res.user_id,
      is_pro: res.is_pro,
      is_admin: res.is_admin,
      is_banned: false,
      subscription_ends_at: res.subscription_ends_at,
    };
    setUser(me);
    return me;
  }, []);

  const dismissSecurityBan = useCallback(() => setSecurityBanMessage(null), []);

  const value = useMemo(
    () => ({ user, loading, securityBanMessage, dismissSecurityBan, login, logout }),
    [user, loading, securityBanMessage, dismissSecurityBan, login, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within an AuthProvider");
  return ctx;
}
