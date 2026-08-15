import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { apiRequest, getToken, setForbiddenHandler, setToken } from "./api";
import type { AdminLoginChallengeResponse, AdminLoginResponse } from "./types";

interface AdminUserSession {
  user_id: string;
}

interface AuthContextValue {
  user: AdminUserSession | null;
  loading: boolean;
  forbiddenMessage: string | null;
  dismissForbidden: () => void;
  /** Step 1: user_id + password only. Never issues a token. */
  loginStart: (userId: string, password: string) => Promise<AdminLoginChallengeResponse>;
  /** Step 2: user_id + password + the 6-digit authenticator code. */
  loginVerifyOtp: (userId: string, password: string, otpCode: string) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AdminUserSession | null>(null);
  const [loading, setLoading] = useState(true);
  const [forbiddenMessage, setForbiddenMessage] = useState<string | null>(null);

  const logout = useCallback(() => {
    setToken(null);
    setUser(null);
  }, []);

  useEffect(() => {
    setForbiddenHandler((detail) => {
      logout();
      setForbiddenMessage(detail);
    });
  }, [logout]);

  useEffect(() => {
    const token = getToken();
    const userId = localStorage.getItem("fb_admin_user_id");
    // The admin-portal token is short-lived (20 min) and there is no /me
    // endpoint by design — every admin API call re-validates the token,
    // portal secret, and IP allowlist independently.
    if (token && userId) {
      setUser({ user_id: userId });
    }
    setLoading(false);
  }, []);

  const loginStart = useCallback(async (userId: string, password: string) => {
    return apiRequest<AdminLoginChallengeResponse>("/admin-portal/login", {
      method: "POST",
      body: { user_id: userId, password },
      auth: false,
    });
  }, []);

  const loginVerifyOtp = useCallback(async (userId: string, password: string, otpCode: string) => {
    const res = await apiRequest<AdminLoginResponse>("/admin-portal/login/verify-otp", {
      method: "POST",
      body: { user_id: userId, password, otp_code: otpCode },
      auth: false,
    });
    setToken(res.access_token);
    localStorage.setItem("fb_admin_user_id", res.user_id);
    setUser({ user_id: res.user_id });
  }, []);

  const dismissForbidden = useCallback(() => setForbiddenMessage(null), []);

  const value = useMemo(
    () => ({ user, loading, forbiddenMessage, dismissForbidden, loginStart, loginVerifyOtp, logout }),
    [user, loading, forbiddenMessage, dismissForbidden, loginStart, loginVerifyOtp, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within an AuthProvider");
  return ctx;
}
