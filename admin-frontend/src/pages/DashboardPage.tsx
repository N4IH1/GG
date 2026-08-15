import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import {
  AlertTriangle,
  BadgeCheck,
  Ban,
  Clock,
  Coins,
  LogOut,
  RefreshCw,
  ShieldOff,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "../lib/AuthContext";
import { apiRequest, ApiError } from "../lib/api";
import type {
  AdminStats,
  AdminUser,
  CreateClientRequest,
  CreateClientResponse,
  RenewSubscriptionRequest,
} from "../lib/types";

const numberFormatter = new Intl.NumberFormat("ar-IQ");

function StatCard({
  label,
  value,
  accent,
  icon,
}: {
  label: string;
  value: string;
  accent: "emerald" | "orange";
  icon: React.ReactNode;
}) {
  const accentClass = accent === "emerald" ? "text-fb-emerald" : "text-fb-orange";
  const bgClass = accent === "emerald" ? "bg-fb-emerald/10" : "bg-fb-orange/10";
  return (
    <div className="rounded-2xl border border-fb-border bg-fb-surface p-6 transition duration-200 hover:border-white/15">
      <div className={`mb-3 flex h-10 w-10 items-center justify-center rounded-xl ${bgClass} ${accentClass}`}>
        {icon}
      </div>
      <p className="text-sm text-slate-400">{label}</p>
      <p className={`mt-1 text-3xl font-bold ${accentClass}`}>{value}</p>
    </div>
  );
}

function subscriptionBadge(endsAt: string | null) {
  if (!endsAt) return <span className="text-slate-500">—</span>;
  const remainingMs = new Date(endsAt).getTime() - Date.now();
  const label = new Date(endsAt).toLocaleDateString("ar-IQ");
  if (remainingMs <= 0) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-fb-red/10 px-2 py-0.5 text-xs text-fb-red">
        <AlertTriangle size={12} /> منتهي ({label})
      </span>
    );
  }
  const days = Math.ceil(remainingMs / (1000 * 60 * 60 * 24));
  const urgent = days <= 3;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs ${
        urgent ? "bg-fb-orange/10 text-fb-orange" : "bg-fb-emerald/10 text-fb-emerald"
      }`}
    >
      <Clock size={12} /> {days} يوم متبقي
    </span>
  );
}

interface RenewDialogState {
  userId: string;
}

function RenewDialog({
  state,
  onClose,
  onConfirm,
}: {
  state: RenewDialogState;
  onClose: () => void;
  onConfirm: (payload: RenewSubscriptionRequest) => Promise<void>;
}) {
  const [days, setDays] = useState(30);
  const [price, setPrice] = useState(25000);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await onConfirm({ subscription_days: days, price_iqd: price, extend_from_now: true });
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "تعذر تجديد الاشتراك.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4 backdrop-blur-sm" onClick={onClose}>
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-sm rounded-2xl border border-fb-border bg-fb-surface p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-lg font-bold text-white">
            <RefreshCw size={18} className="text-fb-emerald" />
            تجديد اشتراك {state.userId}
          </h3>
          <button type="button" onClick={onClose} className="cursor-pointer text-slate-400 hover:text-white">
            <X size={18} />
          </button>
        </div>
        <div className="space-y-4">
          <div>
            <label className="mb-1.5 block text-sm text-slate-300">مدة التجديد (أيام)</label>
            <input
              type="number"
              min={1}
              value={days}
              onChange={(e) => setDays(Number(e.target.value))}
              className="w-full rounded-lg border border-fb-border bg-fb-surface-2 px-3 py-2 text-white outline-none focus:border-fb-emerald"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-sm text-slate-300">السعر (IQD)</label>
            <input
              type="number"
              min={0}
              value={price}
              onChange={(e) => setPrice(Number(e.target.value))}
              className="w-full rounded-lg border border-fb-border bg-fb-surface-2 px-3 py-2 text-white outline-none focus:border-fb-emerald"
            />
          </div>
          {error && <p className="text-sm text-red-400">{error}</p>}
          <button
            type="submit"
            disabled={submitting}
            className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-fb-emerald px-4 py-2.5 font-semibold text-black transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? "جارٍ التجديد..." : "تأكيد التجديد"}
          </button>
        </div>
      </form>
    </div>
  );
}

function DeleteConfirmDialog({
  userId,
  onClose,
  onConfirm,
}: {
  userId: string;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleConfirm() {
    setSubmitting(true);
    setError(null);
    try {
      await onConfirm();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "تعذر حذف المستخدم.");
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4 backdrop-blur-sm" onClick={onClose}>
      <div
        className="w-full max-w-sm rounded-2xl border border-fb-red/30 bg-fb-surface p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center gap-2 text-lg font-bold text-white">
          <Trash2 size={18} className="text-fb-red" />
          حذف المستخدم نهائيًا
        </div>
        <p className="mb-4 text-sm text-slate-400">
          سيتم حذف الحساب <span className="font-mono text-white">{userId}</span> وكل بياناته (الأجهزة،
          مهام المعالجة، الاشتراكات) بشكل نهائي. هذا الإجراء لا يمكن التراجع عنه.
        </p>
        {error && <p className="mb-3 text-sm text-red-400">{error}</p>}
        <div className="flex gap-2">
          <button
            onClick={onClose}
            className="flex-1 cursor-pointer rounded-lg border border-fb-border px-4 py-2.5 text-sm font-semibold text-slate-300 transition hover:bg-fb-surface-2"
          >
            إلغاء
          </button>
          <button
            onClick={handleConfirm}
            disabled={submitting}
            className="flex-1 cursor-pointer rounded-lg bg-fb-red px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-red-600 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? "جارٍ الحذف..." : "حذف نهائيًا"}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function DashboardPage() {
  const { user, logout } = useAuth();

  const [stats, setStats] = useState<AdminStats | null>(null);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [form, setForm] = useState<CreateClientRequest>({
    user_id: "",
    display_name: "",
    password: "",
    activate_pro: true,
    subscription_days: 30,
    price_iqd: 25000,
  });
  const [createResult, setCreateResult] = useState<CreateClientResponse | null>(null);
  const [createError, setCreateError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const [renewTarget, setRenewTarget] = useState<RenewDialogState | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [statsRes, usersRes] = await Promise.all([
        apiRequest<AdminStats>("/admin-portal/stats"),
        apiRequest<AdminUser[]>("/admin-portal/users"),
      ]);
      setStats(statsRes);
      setUsers(usersRes);
    } catch (err) {
      setLoadError(err instanceof ApiError ? err.message : "تعذر تحميل بيانات لوحة التحكم.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleCreateClient(e: FormEvent) {
    e.preventDefault();
    setCreating(true);
    setCreateError(null);
    setCreateResult(null);
    try {
      const payload: CreateClientRequest = {
        ...form,
        display_name: form.display_name?.trim() ? form.display_name.trim() : undefined,
        password: form.password?.trim() ? form.password.trim() : undefined,
      };
      const res = await apiRequest<CreateClientResponse>("/admin-portal/users", {
        method: "POST",
        body: payload,
      });
      setCreateResult(res);
      setForm({
        user_id: "",
        display_name: "",
        password: "",
        activate_pro: true,
        subscription_days: 30,
        price_iqd: 25000,
      });
      await loadData();
    } catch (err) {
      setCreateError(err instanceof ApiError ? err.message : "تعذر إنشاء العميل.");
    } finally {
      setCreating(false);
    }
  }

  async function handleUnban(userId: string) {
    try {
      await apiRequest<AdminUser>(`/admin-portal/users/${userId}/unban`, { method: "POST" });
      await loadData();
    } catch (err) {
      setLoadError(err instanceof ApiError ? err.message : "تعذر رفع الحظر عن المستخدم.");
    }
  }

  async function handleRenew(userId: string, payload: RenewSubscriptionRequest) {
    await apiRequest<AdminUser>(`/admin-portal/users/${userId}/renew`, { method: "POST", body: payload });
    await loadData();
  }

  async function handleDelete(userId: string) {
    await apiRequest(`/admin-portal/users/${userId}`, { method: "DELETE" });
    await loadData();
  }

  return (
    <div className="min-h-screen">
      <header className="border-b border-fb-border bg-fb-surface/60 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <h1 className="text-xl font-bold text-white">
            FrameBoost <span className="text-fb-orange">Control</span>
          </h1>
          <div className="flex items-center gap-4">
            <span className="text-sm text-slate-400">{user?.user_id}</span>
            <button
              onClick={logout}
              className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-fb-border px-3 py-1.5 text-sm text-slate-300 transition duration-200 hover:border-fb-orange hover:text-fb-orange"
            >
              <LogOut size={14} />
              تسجيل الخروج
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-8 px-6 py-8">
        {loadError && (
          <div className="rounded-xl border border-fb-red/30 bg-fb-red/10 px-4 py-3 text-sm text-red-300">
            {loadError}
          </div>
        )}

        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            label="إجمالي المستخدمين"
            value={loading ? "..." : numberFormatter.format(stats?.total_users ?? 0)}
            accent="emerald"
            icon={<Users size={20} />}
          />
          <StatCard
            label="مشتركو Pro النشطون"
            value={loading ? "..." : numberFormatter.format(stats?.active_pro_users ?? 0)}
            accent="emerald"
            icon={<BadgeCheck size={20} />}
          />
          <StatCard
            label="الأجهزة المحظورة"
            value={loading ? "..." : numberFormatter.format(stats?.banned_devices_count ?? 0)}
            accent="orange"
            icon={<ShieldOff size={20} />}
          />
          <StatCard
            label="الإيرادات التقديرية (IQD)"
            value={loading ? "..." : `${numberFormatter.format(stats?.estimated_revenue_iqd ?? 0)} د.ع`}
            accent="orange"
            icon={<Coins size={20} />}
          />
        </section>

        <section className="grid grid-cols-1 gap-8 lg:grid-cols-5">
          <div className="lg:col-span-2 rounded-2xl border border-fb-border bg-fb-surface p-6">
            <h2 className="mb-4 flex items-center gap-2 text-lg font-bold text-white">
              <UserPlus size={18} className="text-fb-orange" />
              إنشاء عميل جديد
            </h2>
            <form onSubmit={handleCreateClient} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-sm text-slate-300">معرّف المستخدم *</label>
                <input
                  required
                  minLength={3}
                  value={form.user_id}
                  onChange={(e) => setForm({ ...form, user_id: e.target.value })}
                  className="w-full rounded-lg border border-fb-border bg-fb-surface-2 px-3 py-2 text-white outline-none transition focus:border-fb-orange"
                  placeholder="مثال: client_0142 (3 أحرف على الأقل)"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-sm text-slate-300">الاسم المعروض</label>
                <input
                  value={form.display_name ?? ""}
                  onChange={(e) => setForm({ ...form, display_name: e.target.value })}
                  className="w-full rounded-lg border border-fb-border bg-fb-surface-2 px-3 py-2 text-white outline-none transition focus:border-fb-orange"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-sm text-slate-300">
                  كلمة المرور (8 أحرف على الأقل، أو اتركها فارغة للتوليد التلقائي)
                </label>
                <input
                  value={form.password ?? ""}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  className="w-full rounded-lg border border-fb-border bg-fb-surface-2 px-3 py-2 text-white outline-none transition focus:border-fb-orange"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="mb-1.5 block text-sm text-slate-300">مدة الاشتراك (أيام)</label>
                  <input
                    type="number"
                    min={1}
                    value={form.subscription_days}
                    onChange={(e) => setForm({ ...form, subscription_days: Number(e.target.value) })}
                    className="w-full rounded-lg border border-fb-border bg-fb-surface-2 px-3 py-2 text-white outline-none transition focus:border-fb-orange"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-sm text-slate-300">السعر (IQD)</label>
                  <input
                    type="number"
                    min={0}
                    value={form.price_iqd}
                    onChange={(e) => setForm({ ...form, price_iqd: Number(e.target.value) })}
                    className="w-full rounded-lg border border-fb-border bg-fb-surface-2 px-3 py-2 text-white outline-none transition focus:border-fb-orange"
                  />
                </div>
              </div>
              <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-300">
                <input
                  type="checkbox"
                  checked={form.activate_pro}
                  onChange={(e) => setForm({ ...form, activate_pro: e.target.checked })}
                  className="h-4 w-4 cursor-pointer accent-orange-500"
                />
                تفعيل اشتراك Pro فورًا
              </label>

              {createError && (
                <div className="rounded-lg border border-fb-red/30 bg-fb-red/10 px-3 py-2 text-sm text-red-300">
                  {createError}
                </div>
              )}

              <button
                type="submit"
                disabled={creating}
                className="w-full cursor-pointer rounded-lg bg-fb-orange px-4 py-2.5 font-semibold text-black transition duration-200 hover:bg-orange-400 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {creating ? "جارٍ الإنشاء..." : "إنشاء العميل"}
              </button>
            </form>

            {createResult && (
              <div className="mt-4 flex items-start gap-2 rounded-lg border border-fb-emerald/40 bg-fb-emerald/10 px-4 py-3 text-sm text-emerald-200">
                <Sparkles size={16} className="mt-0.5 shrink-0" />
                <div>
                  <p className="font-semibold">تم إنشاء الحساب بنجاح</p>
                  <p className="mt-1">
                    User ID: <span className="font-mono">{createResult.user_id}</span>
                  </p>
                  <p>
                    Password: <span className="font-mono">{createResult.password}</span>
                  </p>
                </div>
              </div>
            )}
          </div>

          <div className="lg:col-span-3 rounded-2xl border border-fb-border bg-fb-surface p-6">
            <h2 className="mb-4 text-lg font-bold text-white">المستخدمون</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-right text-sm">
                <thead>
                  <tr className="border-b border-fb-border text-slate-400">
                    <th className="px-3 py-2 font-medium">User ID</th>
                    <th className="px-3 py-2 font-medium">Pro</th>
                    <th className="px-3 py-2 font-medium">الاشتراك</th>
                    <th className="px-3 py-2 font-medium">محظور</th>
                    <th className="px-3 py-2 font-medium">آخر دخول</th>
                    <th className="px-3 py-2 font-medium"></th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((u) => (
                    <tr key={u.id} className="border-b border-fb-border/60">
                      <td className="px-3 py-2 text-slate-200">{u.user_id}</td>
                      <td className="px-3 py-2">
                        {u.is_pro ? (
                          <span className="text-fb-emerald">نعم</span>
                        ) : (
                          <span className="text-slate-500">لا</span>
                        )}
                      </td>
                      <td className="px-3 py-2">{subscriptionBadge(u.subscription_ends_at)}</td>
                      <td className="px-3 py-2">
                        {u.is_banned ? (
                          <span className="inline-flex items-center gap-1 text-fb-orange">
                            <Ban size={12} /> محظور
                          </span>
                        ) : (
                          <span className="text-slate-500">—</span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-slate-400">
                        {u.last_login_at ? new Date(u.last_login_at).toLocaleString("ar-IQ") : "—"}
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex items-center justify-end gap-1.5">
                          {u.is_banned && (
                            <button
                              onClick={() => handleUnban(u.user_id)}
                              className="cursor-pointer rounded-md border border-fb-emerald/50 px-2 py-1 text-xs text-fb-emerald transition hover:bg-fb-emerald/10"
                            >
                              رفع الحظر
                            </button>
                          )}
                          {!u.is_admin && (
                            <>
                              <button
                                onClick={() => setRenewTarget({ userId: u.user_id })}
                                title="تجديد/تفعيل الاشتراك"
                                className="flex cursor-pointer items-center gap-1 rounded-md border border-fb-border px-2 py-1 text-xs text-slate-300 transition hover:border-fb-emerald/50 hover:text-fb-emerald"
                              >
                                <RefreshCw size={12} />
                                تجديد
                              </button>
                              <button
                                onClick={() => setDeleteTarget(u.user_id)}
                                title="حذف المستخدم نهائيًا"
                                className="flex cursor-pointer items-center gap-1 rounded-md border border-fb-border px-2 py-1 text-xs text-slate-300 transition hover:border-fb-red/50 hover:text-fb-red"
                              >
                                <Trash2 size={12} />
                                حذف
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {!loading && users.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-3 py-6 text-center text-slate-500">
                        لا يوجد مستخدمون بعد.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </main>

      {renewTarget && (
        <RenewDialog
          state={renewTarget}
          onClose={() => setRenewTarget(null)}
          onConfirm={(payload) => handleRenew(renewTarget.userId, payload)}
        />
      )}
      {deleteTarget && (
        <DeleteConfirmDialog
          userId={deleteTarget}
          onClose={() => setDeleteTarget(null)}
          onConfirm={() => handleDelete(deleteTarget)}
        />
      )}
    </div>
  );
}
