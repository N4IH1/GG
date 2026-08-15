import { useState } from "react";
import type { FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { Lock, LogIn, ShieldCheck, User, Zap } from "lucide-react";
import { useAuth } from "../lib/AuthContext";
import { ApiError } from "../lib/api";
import SubscriptionPlansModal from "../components/SubscriptionPlansModal";

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [userId, setUserId] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [showPlans, setShowPlans] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(userId.trim(), password);
      navigate("/dashboard");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "تعذر الاتصال بالخادم. حاول مرة أخرى.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-10">
      {/* Ambient glow blobs — subtle, decorative, respects prefers-reduced-motion via global CSS */}
      <div className="pointer-events-none absolute -top-40 left-1/2 h-96 w-96 -translate-x-1/2 rounded-full bg-fb-indigo/20 blur-3xl" />
      <div className="pointer-events-none absolute bottom-0 right-1/4 h-72 w-72 rounded-full bg-fb-emerald/10 blur-3xl" />

      <div className="relative w-full max-w-md">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-fb-indigo to-fb-indigo-dark shadow-lg shadow-fb-indigo/30">
            <Zap size={26} className="text-white" strokeWidth={2.25} />
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight text-white">
            Frame<span className="text-fb-indigo">Boost</span>
          </h1>
          <p className="mt-2 text-sm text-slate-400">
            معالجة فيديو حقيقية بـ 60 FPS ونشر مباشر إلى TikTok و Telegram
          </p>
        </div>

        <div className="rounded-2xl border border-fb-border bg-fb-surface/80 p-8 shadow-2xl shadow-black/50 backdrop-blur-xl">
          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label htmlFor="userId" className="mb-1.5 block text-sm font-medium text-slate-300">
                معرّف المستخدم
              </label>
              <div className="relative">
                <User size={18} className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
                <input
                  id="userId"
                  type="text"
                  required
                  value={userId}
                  onChange={(e) => setUserId(e.target.value)}
                  className="w-full rounded-xl border border-fb-border bg-fb-surface-2 py-2.5 pr-11 pl-4 text-white outline-none transition focus:border-fb-indigo focus:ring-2 focus:ring-fb-indigo/30"
                  placeholder="أدخل معرّف المستخدم"
                  autoComplete="username"
                />
              </div>
            </div>

            <div>
              <label htmlFor="password" className="mb-1.5 block text-sm font-medium text-slate-300">
                كلمة المرور
              </label>
              <div className="relative">
                <Lock size={18} className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
                <input
                  id="password"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-xl border border-fb-border bg-fb-surface-2 py-2.5 pr-11 pl-4 text-white outline-none transition focus:border-fb-indigo focus:ring-2 focus:ring-fb-indigo/30"
                  placeholder="••••••••"
                  autoComplete="current-password"
                />
              </div>
            </div>

            {error && (
              <div className="rounded-xl border border-fb-red/30 bg-fb-red/10 px-4 py-3 text-sm text-red-300">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-fb-indigo px-4 py-3 font-semibold text-white shadow-lg shadow-fb-indigo/25 transition duration-200 hover:bg-fb-indigo-dark hover:shadow-fb-indigo/40 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <LogIn size={18} />
              {submitting ? "جارٍ تسجيل الدخول..." : "تسجيل الدخول"}
            </button>
          </form>

          <div className="mt-6 border-t border-fb-border pt-6 text-center">
            <p className="mb-3 text-sm text-slate-400">ليس لديك حساب بعد؟</p>
            <button
              type="button"
              onClick={() => setShowPlans(true)}
              className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-fb-orange/40 bg-fb-orange/10 px-4 py-2.5 font-semibold text-fb-orange transition duration-200 hover:bg-fb-orange/20"
            >
              عرض خطط الاشتراك
            </button>
          </div>
        </div>

        <p className="mt-6 flex items-center justify-center gap-1.5 text-center text-xs text-slate-500">
          <ShieldCheck size={14} className="shrink-0" />
          كل جهاز مربوط بحساب واحد فقط. محاولة الدخول من جهاز آخر ستؤدي إلى حظر الحساب فورًا.
        </p>
      </div>

      {showPlans && <SubscriptionPlansModal onClose={() => setShowPlans(false)} />}
    </div>
  );
}
