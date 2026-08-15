/**
 * Device fingerprinting for the Device Lock security feature.
 *
 * We derive a stable identifier from real, hard-to-spoof browser/device
 * signals (canvas rendering, GPU renderer string, screen/timezone/hardware
 * info) and hash them with SubtleCrypto (SHA-256). The result is cached in
 * localStorage so the same browser profile always reports the same
 * fingerprint, which the backend uses to lock a user account to one device.
 */

const STORAGE_KEY = "fb_device_fingerprint";

function getCanvasSignature(): string {
  try {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) return "no-canvas";
    canvas.width = 220;
    canvas.height = 30;
    ctx.textBaseline = "top";
    ctx.font = "16px 'Arial'";
    ctx.fillStyle = "#f97316";
    ctx.fillRect(0, 0, 220, 30);
    ctx.fillStyle = "#10b981";
    ctx.fillText("FrameBoost-Device-Check-™", 2, 2);
    return canvas.toDataURL();
  } catch {
    return "canvas-error";
  }
}

function getWebGLSignature(): string {
  try {
    const canvas = document.createElement("canvas");
    const gl = (canvas.getContext("webgl") ||
      canvas.getContext("experimental-webgl")) as WebGLRenderingContext | null;
    if (!gl) return "no-webgl";
    const debugInfo = gl.getExtension("WEBGL_debug_renderer_info");
    if (!debugInfo) return "no-debug-info";
    const vendor = gl.getParameter(debugInfo.UNMASKED_VENDOR_WEBGL);
    const renderer = gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL);
    return `${vendor}::${renderer}`;
  } catch {
    return "webgl-error";
  }
}

async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function computeFingerprint(): Promise<string> {
  const signals = [
    navigator.userAgent,
    navigator.language,
    String(navigator.hardwareConcurrency ?? "unknown"),
    String((navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? "unknown"),
    `${screen.width}x${screen.height}x${screen.colorDepth}`,
    Intl.DateTimeFormat().resolvedOptions().timeZone,
    getCanvasSignature(),
    getWebGLSignature(),
  ].join("|");

  return sha256Hex(signals);
}

/** Returns a stable device fingerprint, computing and caching it on first use. */
export async function getDeviceFingerprint(): Promise<string> {
  const cached = localStorage.getItem(STORAGE_KEY);
  if (cached) return cached;

  const fingerprint = await computeFingerprint();
  localStorage.setItem(STORAGE_KEY, fingerprint);
  return fingerprint;
}
