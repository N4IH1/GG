import { useState } from "react";
import type { FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../lib/AuthContext";
import { ApiError } from "../lib/api";

type Step = "credentials" | "totp-setup" | "totp-code";

export default function LoginPage() {
  const { loginStart, loginVerifyOtp } = useAuth();
  const navigate = useNavigate();

  const [step, setStep] = useState<Step>("credentials");
  const [userId, setUserId] = useState("");
  const [password, setPassword] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [qrDataUri, setQrDataUri] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleCredentialsSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const challenge = await loginStart(userId.trim(), password);
      if (challenge.status === "totp_setup_required") {
        setQrDataUri(challenge.qr_code_data_uri ?? null);
        setSecret(challenge.secret ?? null);
        setStep("totp-setup");
      } else {
        setStep("totp-code");
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "تعذر الاتصال بالخادم.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleOtpSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await loginVerifyOtp(userId.trim(), password, otpCode.trim());
      navigate("/dashboard");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "تعذر الاتصال بالخادم.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-fb-black px-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <h1 className="text-2xl font-bold tracking-tight text-white">
            FrameBoost <span className="text-fb-orange">Control</span>
          </h1>
          <p className="mt-2 text-xs text-slate-500">وصول مقيّد — للإدارة فقط</p>
        </div>

        <div className="rounded-2xl border border-fb-border bg-fb-surface p-8 shadow-2xl shadow-black/50">
          {step === "credentials" && (
            <form onSubmit={handleCredentialsSubmit} className="space-y-5">
              <div>
                <label htmlFor="userId" className="mb-1.5 block text-sm font-medium text-slate-300">
                  User ID
                </label>
                <input
                  id="userId"
                  type="text"
                  required
                  value={userId}
                  onChange={(e) => setUserId(e.target.value)}
                  className="w-full rounded-lg border border-fb-border bg-fb-surface-2 px-4 py-2.5 text-white outline-none transition focus:border-fb-orange focus:ring-1 focus:ring-fb-orange"
                  autoComplete="username"
                />
              </div>

              <div>
                <label htmlFor="password" className="mb-1.5 block text-sm font-medium text-slate-300">
                  كلمة المرور
                </label>
                <input
                  id="password"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-lg border border-fb-border bg-fb-surface-2 px-4 py-2.5 text-white outline-none transition focus:border-fb-orange focus:ring-1 focus:ring-fb-orange"
                  autoComplete="current-password"
                />
              </div>

              {error && (
                <div className="rounded-lg border border-red-900/50 bg-red-950/40 px-4 py-3 text-sm text-red-300">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-lg bg-fb-orange px-4 py-2.5 font-semibold text-black transition hover:bg-orange-400 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting ? "جارٍ التحقق..." : "متابعة"}
              </button>
            </form>
          )}

          {step === "totp-setup" && (
            <form onSubmit={handleOtpSubmit} className="space-y-5">
              <div className="text-center">
                <p className="mb-3 text-sm text-slate-300">
                  فعّل التحقق بخطوتين: افتح تطبيق Google Authenticator وامسح الرمز التالي
                </p>
                {qrDataUri && (
                  <img
                    src={qrDataUri}
                    alt="QR code للتحقق بخطوتين"
                    className="mx-auto mb-3 h-48 w-48 rounded-lg border border-fb-border bg-white p-2"
                  />
                )}
                {secret && (
                  <p className="mb-3 break-all rounded-lg bg-fb-surface-2 px-3 py-2 text-xs text-slate-400">
                    أو أدخل المفتاح يدويًا: <span className="text-fb-orange">{secret}</span>
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="otp" className="mb-1.5 block text-sm font-medium text-slate-300">
                  أدخل الرمز المكوّن من 6 أرقام بعد المسح
                </label>
                <input
                  id="otp"
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  required
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value)}
                  className="w-full rounded-lg border border-fb-border bg-fb-surface-2 px-4 py-2.5 text-center text-lg tracking-[0.5em] text-white outline-none transition focus:border-fb-orange focus:ring-1 focus:ring-fb-orange"
                  autoComplete="one-time-code"
                />
              </div>

              {error && (
                <div className="rounded-lg border border-red-900/50 bg-red-950/40 px-4 py-3 text-sm text-red-300">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting || otpCode.length !== 6}
                className="w-full rounded-lg bg-fb-orange px-4 py-2.5 font-semibold text-black transition hover:bg-orange-400 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting ? "جارٍ التحقق..." : "تفعيل والدخول"}
              </button>
            </form>
          )}

          {step === "totp-code" && (
            <form onSubmit={handleOtpSubmit} className="space-y-5">
              <p className="text-center text-sm text-slate-300">
                أدخل الرمز الحالي من تطبيق Google Authenticator
              </p>
              <div>
                <input
                  id="otp"
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  required
                  autoFocus
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value)}
                  className="w-full rounded-lg border border-fb-border bg-fb-surface-2 px-4 py-2.5 text-center text-lg tracking-[0.5em] text-white outline-none transition focus:border-fb-orange focus:ring-1 focus:ring-fb-orange"
                  autoComplete="one-time-code"
                />
              </div>

              {error && (
                <div className="rounded-lg border border-red-900/50 bg-red-950/40 px-4 py-3 text-sm text-red-300">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting || otpCode.length !== 6}
                className="w-full rounded-lg bg-fb-orange px-4 py-2.5 font-semibold text-black transition hover:bg-orange-400 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting ? "جارٍ التحقق..." : "دخول"}
              </button>
            </form>
          )}
        </div>

        <p className="mt-6 text-center text-xs text-slate-600">
          محمي بكلمة مرور + تحقق بخطوتين (Google Authenticator). يمكن الدخول من أي جهاز بدون حظر.
        </p>
      </div>
    </div>
  );
}
