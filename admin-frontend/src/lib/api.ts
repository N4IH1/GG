const TOKEN_KEY = "fb_admin_access_token";
const PORTAL_KEY = import.meta.env.VITE_ADMIN_PORTAL_KEY as string | undefined;

// In dev, Vite proxies "/api" to the local backend (see vite.config.ts). In
// production this admin app is deployed completely separately from both the
// backend and the customer frontend (its own Vercel project/domain) — set
// VITE_API_BASE_URL to the deployed backend's full URL (e.g.
// https://api.yourdomain.com) so requests reach it directly.
const API_BASE = (
  (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim().replace(/\/$/, "") || "/api"
);

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** FastAPI returns either `detail: string` or, for 422 validation errors,
 * `detail: { loc, msg, type }[]`. Normalize both shapes into readable text
 * so the UI never renders "[object Object]".
 */
function extractErrorDetail(data: unknown, fallback: string): string {
  const detail = (data as { detail?: unknown } | null)?.detail;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    return detail
      .map((item) => {
        if (typeof item === "string") return item;
        const loc = Array.isArray(item?.loc) ? item.loc.filter((p: unknown) => p !== "body").join(".") : "";
        const msg = item?.msg ?? JSON.stringify(item);
        return loc ? `${loc}: ${msg}` : msg;
      })
      .join(" | ");
  }
  return fallback;
}

let onForbidden: ((detail: string) => void) | null = null;

export function setForbiddenHandler(handler: (detail: string) => void) {
  onForbidden = handler;
}

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string | null) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  auth?: boolean;
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = "GET", body, auth = true } = options;

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (PORTAL_KEY) headers["X-Admin-Portal-Key"] = PORTAL_KEY;

  if (auth) {
    const token = getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  if (response.status === 403) {
    let detail = "تم رفض الوصول (Forbidden).";
    try {
      const data = await response.json();
      detail = extractErrorDetail(data, detail);
    } catch {
      /* ignore */
    }
    onForbidden?.(detail);
    throw new ApiError(403, detail);
  }

  if (!response.ok) {
    let detail = `Request failed with status ${response.status}`;
    try {
      const data = await response.json();
      detail = extractErrorDetail(data, detail);
    } catch {
      /* ignore */
    }
    throw new ApiError(response.status, detail);
  }

  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}
