import { useCallback, useEffect, useRef, useState } from "react";
import type { ChangeEvent, ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Film,
  LogOut,
  Share2,
  UploadCloud,
  XCircle,
  Zap,
} from "lucide-react";
import { useAuth } from "../lib/AuthContext";
import { apiRequest, apiUpload, getToken, ApiError, API_BASE } from "../lib/api";
import { getDeviceFingerprint } from "../lib/fingerprint";
import type { ProcessingTask, UploadResponse } from "../lib/types";
import CountdownTimer from "../components/CountdownTimer";
import TikTokPublishPanel from "../components/TikTokPublishPanel";
import TelegramSendPanel from "../components/TelegramSendPanel";

const POLL_INTERVAL_MS = 1500;

const STATUS_LABELS: Record<string, string> = {
  pending: "بانتظار المعالجة",
  processing: "جارٍ المعالجة الفعلية (60 FPS)...",
  completed: "اكتملت المعالجة",
  failed: "فشلت المعالجة",
};

const STATUS_ICON: Record<string, ReactNode> = {
  completed: <CheckCircle2 size={16} className="text-fb-emerald" />,
  failed: <XCircle size={16} className="text-fb-red" />,
};

export default function DashboardPage() {
  const { user, logout } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [file, setFile] = useState<File | null>(null);
  const [task, setTask] = useState<ProcessingTask | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tiktokNotice, setTiktokNotice] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    const tiktokParam = searchParams.get("tiktok");
    if (tiktokParam === "connected") setTiktokNotice("تم ربط حساب TikTok بنجاح.");
    else if (tiktokParam === "error") setTiktokNotice("فشل ربط حساب TikTok. حاول مرة أخرى.");
    else if (tiktokParam === "invalid_state") setTiktokNotice("انتهت صلاحية طلب الربط. حاول مرة أخرى.");
    if (tiktokParam) {
      const next = new URLSearchParams(searchParams);
      next.delete("tiktok");
      setSearchParams(next, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const stopPolling = useCallback(() => {
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  // Real polling against /videos/status/{task_id} — no fake/simulated progress.
  useEffect(() => {
    if (!task || task.status === "completed" || task.status === "failed") {
      stopPolling();
      return;
    }
    pollRef.current = setInterval(async () => {
      try {
        const updated = await apiRequest<ProcessingTask>(`/videos/status/${task.id}`);
        setTask(updated);
      } catch (err) {
        if (err instanceof ApiError) setError(err.message);
        stopPolling();
      }
    }, POLL_INTERVAL_MS);
    return stopPolling;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [task?.id, task?.status]);

  // Loads the processed video into an in-page <video> preview once it's
  // ready, so the user can see exactly what will be published before
  // sending it anywhere (download, share, or TikTok).
  useEffect(() => {
    if (!task || task.status !== "completed") {
      setPreviewUrl(null);
      return;
    }
    let objectUrl: string | null = null;
    let cancelled = false;
    fetchDownloadBlob(task.id).then((blob) => {
      if (cancelled) return;
      objectUrl = URL.createObjectURL(blob);
      setPreviewUrl(objectUrl);
    });
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [task?.id, task?.status]);

  function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    setFile(e.target.files?.[0] ?? null);
    setError(null);
  }

  async function handleUpload() {
    if (!file) return;
    setUploading(true);
    setError(null);
    setTask(null);
    try {
      const res = await apiUpload<UploadResponse>("/videos/upload", file);
      const initial = await apiRequest<ProcessingTask>(`/videos/status/${res.task_id}`);
      setTask(initial);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "فشل رفع الملف.");
    } finally {
      setUploading(false);
    }
  }

  async function fetchDownloadBlob(taskId: string): Promise<Blob> {
    const fingerprint = await getDeviceFingerprint();
    const token = getToken();
    const response = await fetch(`${API_BASE}/videos/${taskId}/download`, {
      headers: {
        "X-Device-Fingerprint": fingerprint,
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    });
    if (!response.ok) throw new Error("Download failed");
    return response.blob();
  }

  async function handleDownload(taskId: string, filename: string) {
    try {
      const blob = await fetchDownloadBlob(taskId);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `frameboost_60fps_${filename}`;
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      setError("تعذر تحميل الفيديو.");
    }
  }

  // On mobile, uses the native share sheet (WhatsApp/Telegram/Files/etc.)
  // so the user can send the 60 FPS file straight to their phone's gallery
  // or any app, instead of only a browser "Save As" download.
  async function handleShare(taskId: string, filename: string) {
    try {
      const blob = await fetchDownloadBlob(taskId);
      const fileObj = new File([blob], `frameboost_60fps_${filename}`, { type: "video/mp4" });
      if (navigator.share && navigator.canShare?.({ files: [fileObj] })) {
        await navigator.share({ files: [fileObj], title: "FrameBoost 60 FPS" });
      } else {
        await handleDownload(taskId, filename);
      }
    } catch {
      /* user cancelled the share sheet — not an error */
    }
  }

  return (
    <div className="min-h-screen">
      <header className="border-b border-fb-border bg-fb-surface/60 backdrop-blur-xl">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-6 py-4">
          <h1 className="flex items-center gap-2 text-xl font-extrabold text-white">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-fb-indigo to-fb-indigo-dark">
              <Zap size={16} className="text-white" />
            </span>
            Frame<span className="text-fb-indigo">Boost</span>
          </h1>
          <div className="flex items-center gap-4">
            <span className="text-sm text-slate-400">{user?.user_id}</span>
            <button
              onClick={logout}
              className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-fb-border px-3 py-1.5 text-sm text-slate-300 transition duration-200 hover:border-fb-red/50 hover:text-fb-red"
            >
              <LogOut size={14} />
              تسجيل الخروج
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-6 px-6 py-10">
        {tiktokNotice && (
          <div className="rounded-xl border border-fb-indigo/30 bg-fb-indigo/10 px-4 py-3 text-sm text-indigo-200">
            {tiktokNotice}
          </div>
        )}

        {user?.subscription_ends_at && <CountdownTimer endsAt={user.subscription_ends_at} />}

        {!user?.is_pro && (
          <div className="flex items-center gap-2 rounded-xl border border-fb-orange/40 bg-fb-orange/10 px-4 py-3 text-sm text-orange-200">
            <AlertCircle size={18} className="shrink-0" />
            حسابك ليس لديه اشتراك Pro نشط. تواصل معنا عبر Telegram لتفعيل الاشتراك.
          </div>
        )}

        <div className="rounded-2xl border border-fb-border bg-fb-surface/80 p-8 shadow-xl shadow-black/20 backdrop-blur-xl">
          <h2 className="mb-1 flex items-center gap-2 text-lg font-bold text-white">
            <Film size={20} className="text-fb-indigo" />
            معالجة فيديو حقيقية 60 FPS
          </h2>
          <p className="mb-6 text-sm text-slate-400">
            استكمال إطارات حركي حقيقي (Motion Interpolation) — يدعم الفيديوهات العمودية (Reels/TikTok)
            والأفقية (ألعاب مثل PUBG) على حد سواء، كل واحد يبقى بنفس اتجاهه الأصلي.
          </p>

          <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
            <label className="group flex-1 cursor-pointer rounded-xl border border-dashed border-fb-border bg-fb-surface-2 px-4 py-8 text-center text-sm text-slate-400 transition duration-200 hover:border-fb-indigo hover:bg-fb-indigo/5">
              <input type="file" accept="video/*" className="hidden" onChange={handleFileChange} />
              <UploadCloud size={28} className="mx-auto mb-2 text-slate-500 transition group-hover:text-fb-indigo" />
              {file ? file.name : "اضغط لاختيار ملف فيديو"}
            </label>
            <button
              onClick={handleUpload}
              disabled={!file || uploading || (task !== null && task.status === "processing")}
              className="flex cursor-pointer items-center justify-center gap-2 rounded-xl bg-fb-indigo px-6 py-3 font-semibold text-white shadow-lg shadow-fb-indigo/25 transition duration-200 hover:bg-fb-indigo-dark disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Zap size={18} />
              {uploading ? "جارٍ الرفع..." : "معالجة الفيديو"}
            </button>
          </div>

          {error && (
            <div className="mt-4 flex items-center gap-2 rounded-xl border border-fb-red/30 bg-fb-red/10 px-4 py-3 text-sm text-red-300">
              <AlertCircle size={16} className="shrink-0" />
              {error}
            </div>
          )}

          {task && (
            <div className="mt-6 rounded-xl border border-fb-border bg-fb-surface-2 p-5">
              <div className="mb-2 flex items-center justify-between text-sm">
                <span className="flex items-center gap-1.5 text-slate-300">
                  {STATUS_ICON[task.status]}
                  {STATUS_LABELS[task.status] ?? task.status}
                </span>
                <span className="font-mono text-fb-indigo">{task.progress_percent}%</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-fb-black">
                <div
                  className="h-full rounded-full bg-gradient-to-l from-fb-indigo to-indigo-400 transition-all duration-500"
                  style={{ width: `${task.progress_percent}%` }}
                />
              </div>

              {task.status === "completed" && (
                <p className="mt-2 text-xs text-slate-500">
                  الناتج: {task.target_width > task.target_height ? "أفقي (Landscape)" : "عمودي (Portrait)"} —{" "}
                  <span dir="ltr" className="inline-block">
                    {task.target_width}×{task.target_height} @ {task.target_fps} FPS
                  </span>
                </p>
              )}

              {task.status === "failed" && task.error_message && (
                <p className="mt-3 whitespace-pre-wrap text-xs text-red-400">{task.error_message}</p>
              )}

              {task.status === "completed" && (
                <>
                  {previewUrl && (
                    <video
                      src={previewUrl}
                      controls
                      playsInline
                      className="mt-4 max-h-96 w-full rounded-lg border border-fb-border bg-black"
                    />
                  )}

                  <div className="mt-4 flex flex-col gap-3 sm:flex-row">
                    <button
                      onClick={() => handleDownload(task.id, task.original_filename)}
                      className="relative flex flex-1 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl bg-fb-emerald px-4 py-3 text-sm font-bold text-black transition duration-200 hover:bg-emerald-400 border-2 border-emerald-300"
                    >
                      <div className="flex items-center gap-2">
                        <Download size={18} />
                        تنزيل مباشر لجهازك (أفضل خيار 🌟)
                      </div>
                      <span className="text-[11px] font-normal opacity-80">يضمن 100% عدم انخفاض الفريمات أو الجودة</span>
                    </button>
                    <button
                      onClick={() => handleShare(task.id, task.original_filename)}
                      className="flex flex-1 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border border-fb-border bg-fb-black px-4 py-3 text-sm font-semibold text-slate-200 transition duration-200 hover:border-fb-emerald/50 hover:text-fb-emerald"
                    >
                      <div className="flex items-center gap-2">
                        <Share2 size={18} />
                        مشاركة إلى التطبيقات
                      </div>
                      <span className="text-[11px] font-normal text-slate-400 text-center">استخدم AirDrop أو أي تطبيق آخر.<br/>لإرسال مباشر عبر بوت Telegram استخدم الخيار أدناه.</span>
                    </button>
                  </div>

                  <TelegramSendPanel task={task} />
                  <TikTokPublishPanel task={task} />
                </>
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
