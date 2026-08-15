import { getDeviceFingerprint } from "./fingerprint";

const TOKEN_KEY = "fb_access_token";

// In dev, Vite proxies "/api" to the local backend (see vite.config.ts). In
// production the frontend and backend are deployed separately (e.g. this
// app on Vercel, the backend on its own server) — set VITE_API_BASE_URL to
// the deployed backend's full URL (e.g. https://api.yourdomain.com) so
// requests reach it directly instead of a non-existent "/api" on Vercel.
export const API_BASE = (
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

/** Callback invoked whenever the server returns 403 (device mismatch / ban / not-admin). */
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

/**
 * Thin fetch wrapper for the FastAPI backend.
 * - Always attaches X-Device-Fingerprint.
 * - Attaches Bearer token when `auth` is true (default).
 * - On any 403 response, fires the global "Security Ban" handler so the app
 *   can force a logout, matching the backend's device-lock enforcement.
 */
export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = "GET", body, auth = true } = options;

  const fingerprint = await getDeviceFingerprint();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "X-Device-Fingerprint": fingerprint,
  };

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
    let detail = "Security Ban: تم حظر الجهاز أو الحساب.";
    try {
      const data = await response.json();
      detail = extractErrorDetail(data, detail);
    } catch {
      /* ignore parse errors */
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
      /* ignore parse errors */
    }
    throw new ApiError(response.status, detail);
  }

  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

/** Multipart upload wrapper (used for the real FFmpeg video upload endpoint). */
export async function apiUpload<T>(path: string, file: File): Promise<T> {
  const fingerprint = await getDeviceFingerprint();
  const headers: Record<string, string> = { "X-Device-Fingerprint": fingerprint };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  const formData = new FormData();
  formData.append("file", file);

  const response = await fetch(`${API_BASE}${path}`, {
    method: "POST",
    headers,
    body: formData,
  });

  if (response.status === 403) {
    let detail = "Security Ban: تم حظر الجهاز أو الحساب.";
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

  return (await response.json()) as T;
}
