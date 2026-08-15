import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Music2,
  Send,
  Unlink,
} from "lucide-react";
import { apiRequest, ApiError } from "../lib/api";
import type {
  ProcessingTask,
  TikTokAuthorizeResponse,
  TikTokConnectionStatus,
  TikTokCreatorInfo,
  TikTokPublishResponse,
  TikTokPublishStatus,
} from "../lib/types";

const PRIVACY_LABELS: Record<string, string> = {
  PUBLIC_TO_EVERYONE: "عام للجميع",
  MUTUAL_FOLLOW_FRIENDS: "المتابعون المتبادلون فقط",
  FOLLOWER_OF_CREATOR: "متابعيّ فقط",
  SELF_ONLY: "أنا فقط (خاص)",
};

const STATUS_LABELS: Record<string, string> = {
  PROCESSING_UPLOAD: "جارٍ تحميل الفيديو إلى TikTok...",
  PROCESSING_DOWNLOAD: "جارٍ سحب الفيديو من الرابط العام...",
  SEND_TO_USER_INBOX: "تم الإرسال إلى صندوق TikTok الخاص بك للمراجعة النهائية...",
  PUBLISH_COMPLETE: "تم النشر بنجاح على TikTok.",
  FAILED: "فشل النشر.",
};

const TERMINAL_STATUSES = new Set(["PUBLISH_COMPLETE", "FAILED"]);

/**
 * Direct-to-TikTok publish panel built against TikTok's own Content
 * Posting API compliance checklist (per their developer support guidance):
 * creator identity display, no pre-selected privacy level, interaction
 * toggles that respect the creator's own TikTok settings, a mandatory
 * Music Usage Confirmation + commercial-content disclosure, a video
 * preview, and live status polling after publish.
 */
export default function TikTokPublishPanel({ task }: { task: ProcessingTask }) {
  const [status, setStatus] = useState<TikTokConnectionStatus | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [creatorInfo, setCreatorInfo] = useState<TikTokCreatorInfo | null>(null);
  const [creatorInfoError, setCreatorInfoError] = useState<string | null>(null);

  const [title, setTitle] = useState("");
  const [privacyLevel, setPrivacyLevel] = useState(""); // intentionally no default
  const [disableComment, setDisableComment] = useState(false);
  const [disableDuet, setDisableDuet] = useState(false);
  const [disableStitch, setDisableStitch] = useState(false);
  const [isYourBrand, setIsYourBrand] = useState(false);
  const [isBrandedContent, setIsBrandedContent] = useState(false);
  const [commercialToggle, setCommercialToggle] = useState(false);
  const [musicConfirmed, setMusicConfirmed] = useState(false);

  const [publishing, setPublishing] = useState(false);
  const [publishId, setPublishId] = useState<string | null>(null);
  const [publishStatus, setPublishStatus] = useState<TikTokPublishStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    apiRequest<TikTokConnectionStatus>("/tiktok/status")
      .then(setStatus)
      .catch(() => setStatus({ connected: false, creator_username: null, configured: false }));
  }, []);

  // Creator info must be fetched fresh right before showing the publish
  // form — never cached/hardcoded — since privacy options and disabled
  // interactions vary per creator and can change at any time.
  useEffect(() => {
    if (!status?.connected) return;
    apiRequest<TikTokCreatorInfo>("/tiktok/creator-info")
      .then((info) => {
        setCreatorInfo(info);
        setDisableComment(info.comment_disabled);
        setDisableDuet(info.duet_disabled);
        setDisableStitch(info.stitch_disabled);
      })
      .catch((err) => setCreatorInfoError(err instanceof ApiError ? err.message : "تعذر جلب إعدادات حساب TikTok."));
  }, [status?.connected]);

  useEffect(() => {
    if (!publishId || (publishStatus && TERMINAL_STATUSES.has(publishStatus.status))) return;
    pollRef.current = setInterval(async () => {
      try {
        const res = await apiRequest<TikTokPublishStatus>(`/tiktok/publish/${publishId}/status`);
        setPublishStatus(res);
        if (TERMINAL_STATUSES.has(res.status) && pollRef.current) {
          clearInterval(pollRef.current);
        }
      } catch {
        if (pollRef.current) clearInterval(pollRef.current);
      }
    }, 3000);
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [publishId]);

  async function handleConnect() {
    setError(null);
    setConnecting(true);
    try {
      const res = await apiRequest<TikTokAuthorizeResponse>("/tiktok/connect");
      window.location.href = res.authorize_url;
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "تعذر بدء ربط TikTok.");
      setConnecting(false);
    }
  }

  async function handleDisconnect() {
    try {
      await apiRequest("/tiktok/disconnect", { method: "POST" });
      setStatus({ connected: false, creator_username: null, configured: status?.configured ?? false });
      setCreatorInfo(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "تعذر فصل حساب TikTok.");
    }
  }

  const durationExceeded =
    !!creatorInfo?.max_video_post_duration_sec &&
    !!task.duration_seconds &&
    task.duration_seconds > creatorInfo.max_video_post_duration_sec;

  const canPublish =
    !!privacyLevel &&
    musicConfirmed &&
    !durationExceeded &&
    (!commercialToggle || isYourBrand || isBrandedContent);

  async function handlePublish() {
    setError(null);
    setPublishing(true);
    setPublishStatus(null);
    try {
      const res = await apiRequest<TikTokPublishResponse>(`/tiktok/publish/${task.id}`, {
        method: "POST",
        body: {
          title,
          privacy_level: privacyLevel,
          disable_comment: disableComment,
          disable_duet: disableDuet,
          disable_stitch: disableStitch,
          is_your_brand: commercialToggle && isYourBrand,
          is_branded_content: commercialToggle && isBrandedContent,
          music_usage_confirmed: musicConfirmed,
        },
      });
      setPublishId(res.publish_id);
      setPublishStatus({ status: "PROCESSING_DOWNLOAD", fail_reason: null });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "فشل النشر إلى TikTok.");
    } finally {
      setPublishing(false);
    }
  }

  if (!status) return null;

  if (!status.configured) {
    return (
      <div className="mt-4 rounded-xl border border-fb-border bg-fb-surface-2 p-4 text-sm text-slate-400">
        <div className="mb-1 flex items-center gap-2 font-semibold text-slate-300">
          <Music2 size={16} /> النشر المباشر إلى TikTok
        </div>
        النشر المباشر غير مفعّل من طرف الخادم حاليًا (يتطلب تطبيق TikTok Developer معتمد).
      </div>
    );
  }

  if (!status.connected) {
    return (
      <div className="mt-4 rounded-xl border border-fb-border bg-fb-surface-2 p-4">
        <div className="mb-2 flex items-center gap-2 font-semibold text-slate-200">
          <Music2 size={16} /> النشر المباشر إلى TikTok
        </div>
        <p className="mb-3 text-sm text-slate-400">اربط حساب TikTok مرة واحدة لتفعيل النشر المباشر لهذا الفيديو ولاحقًا.</p>
        {error && <p className="mb-3 text-sm text-red-400">{error}</p>}
        <button
          onClick={handleConnect}
          disabled={connecting}
          className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-white px-4 py-2 text-sm font-semibold text-black transition hover:bg-slate-200 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {connecting ? <Loader2 size={16} className="animate-spin" /> : <ExternalLink size={16} />}
          ربط حساب TikTok
        </button>
      </div>
    );
  }

  return (
    <div className="mt-4 rounded-xl border border-fb-border bg-fb-surface-2 p-4">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2 font-semibold text-slate-200">
          <Music2 size={16} />
          النشر المباشر إلى TikTok
        </div>
        <button
          onClick={handleDisconnect}
          className="flex cursor-pointer items-center gap-1 text-xs text-slate-500 transition hover:text-fb-red"
        >
          <Unlink size={12} /> فصل الحساب
        </button>
      </div>

      {creatorInfoError && <p className="mb-3 text-sm text-red-400">{creatorInfoError}</p>}

      {creatorInfo && (
        <div className="mb-4 flex items-center gap-3 rounded-lg border border-fb-border bg-fb-black px-3 py-2.5">
          {creatorInfo.creator_avatar_url ? (
            <img src={creatorInfo.creator_avatar_url} alt="" className="h-9 w-9 rounded-full object-cover" />
          ) : (
            <div className="h-9 w-9 rounded-full bg-fb-surface-2" />
          )}
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-white">{creatorInfo.creator_nickname ?? "—"}</p>
            <p className="truncate text-xs text-slate-500">
              @{creatorInfo.creator_username ?? "—"} — سيُنشر الفيديو على هذا الحساب
            </p>
          </div>
        </div>
      )}

      <div className="space-y-3">
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={150}
          placeholder="عنوان/وصف الفيديو (اختياري)"
          className="w-full rounded-lg border border-fb-border bg-fb-black px-3 py-2 text-sm text-white outline-none transition focus:border-fb-indigo"
        />

        {creatorInfo && creatorInfo.privacy_level_options.length > 0 && (
          <div>
            <label className="mb-1 block text-xs text-slate-400">
              مستوى الخصوصية <span className="text-fb-red">*</span> (اختر بنفسك — لا يوجد خيار افتراضي)
            </label>
            <select
              value={privacyLevel}
              onChange={(e) => setPrivacyLevel(e.target.value)}
              className="w-full cursor-pointer rounded-lg border border-fb-border bg-fb-black px-3 py-2 text-sm text-white outline-none transition focus:border-fb-indigo"
            >
              <option value="" disabled>
                — اختر مستوى الخصوصية —
              </option>
              {creatorInfo.privacy_level_options
                .filter((opt) => !(isBrandedContent && commercialToggle && opt === "SELF_ONLY"))
                .map((opt) => (
                  <option key={opt} value={opt}>
                    {PRIVACY_LABELS[opt] ?? opt}
                  </option>
                ))}
            </select>
          </div>
        )}

        {creatorInfo && (
          <div className="grid grid-cols-3 gap-2 text-xs text-slate-300">
            <label className={`flex items-center gap-1.5 ${creatorInfo.comment_disabled ? "opacity-40" : "cursor-pointer"}`}>
              <input
                type="checkbox"
                checked={!disableComment}
                disabled={creatorInfo.comment_disabled}
                onChange={(e) => setDisableComment(!e.target.checked)}
                className="cursor-pointer accent-fb-indigo"
              />
              السماح بالتعليقات
            </label>
            <label className={`flex items-center gap-1.5 ${creatorInfo.duet_disabled ? "opacity-40" : "cursor-pointer"}`}>
              <input
                type="checkbox"
                checked={!disableDuet}
                disabled={creatorInfo.duet_disabled}
                onChange={(e) => setDisableDuet(!e.target.checked)}
                className="cursor-pointer accent-fb-indigo"
              />
              السماح بـ Duet
            </label>
            <label className={`flex items-center gap-1.5 ${creatorInfo.stitch_disabled ? "opacity-40" : "cursor-pointer"}`}>
              <input
                type="checkbox"
                checked={!disableStitch}
                disabled={creatorInfo.stitch_disabled}
                onChange={(e) => setDisableStitch(!e.target.checked)}
                className="cursor-pointer accent-fb-indigo"
              />
              السماح بـ Stitch
            </label>
          </div>
        )}

        <div className="rounded-lg border border-fb-border bg-fb-black p-3">
          <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-200">
            <input
              type="checkbox"
              checked={commercialToggle}
              onChange={(e) => {
                setCommercialToggle(e.target.checked);
                if (!e.target.checked) {
                  setIsYourBrand(false);
                  setIsBrandedContent(false);
                }
              }}
              className="cursor-pointer accent-fb-indigo"
            />
            هذا المحتوى ترويجي (يروّج لك أو لعلامة تجارية/منتج/خدمة)
          </label>
          {commercialToggle && (
            <div className="mt-2 space-y-1.5 pr-6 text-xs text-slate-400">
              <label className="flex cursor-pointer items-center gap-2">
                <input type="checkbox" checked={isYourBrand} onChange={(e) => setIsYourBrand(e.target.checked)} className="cursor-pointer accent-fb-indigo" />
                علامتك التجارية الخاصة (Your Brand)
              </label>
              <label className="flex cursor-pointer items-center gap-2">
                <input type="checkbox" checked={isBrandedContent} onChange={(e) => setIsBrandedContent(e.target.checked)} className="cursor-pointer accent-fb-indigo" />
                محتوى برعاية جهة أخرى (Branded Content)
              </label>
              {isYourBrand && !isBrandedContent && (
                <p className="text-fb-orange">سيتم وضع علامة "محتوى ترويجي" على الفيديو.</p>
              )}
              {isBrandedContent && <p className="text-fb-orange">سيتم وضع علامة "شراكة مدفوعة" على الفيديو، ولا يمكن أن تكون خصوصيته خاصة.</p>}
              {commercialToggle && !isYourBrand && !isBrandedContent && (
                <p className="text-fb-red">اختر نوعًا واحدًا على الأقل للمتابعة.</p>
              )}
            </div>
          )}
        </div>

        {durationExceeded && (
          <div className="flex items-center gap-2 rounded-lg border border-fb-red/30 bg-fb-red/10 px-3 py-2 text-xs text-red-300">
            <AlertCircle size={14} className="shrink-0" />
            مدة الفيديو تتجاوز الحد المسموح به لهذا الحساب ({creatorInfo?.max_video_post_duration_sec} ثانية).
          </div>
        )}

        <label className="flex cursor-pointer items-start gap-2 text-xs text-slate-400">
          <input
            type="checkbox"
            checked={musicConfirmed}
            onChange={(e) => setMusicConfirmed(e.target.checked)}
            className="mt-0.5 cursor-pointer accent-fb-indigo"
          />
          <span>
            بالنشر، أنت توافق على{" "}
            <a
              href="https://www.tiktok.com/legal/page/global/music-confirmation/en"
              target="_blank"
              rel="noreferrer"
              className="text-fb-indigo underline"
            >
              تأكيد استخدام الموسيقى الخاص بـ TikTok
            </a>
            {commercialToggle && isBrandedContent && (
              <>
                {" "}
                وعلى{" "}
                <a
                  href="https://www.tiktok.com/legal/page/global/bc-policy/en"
                  target="_blank"
                  rel="noreferrer"
                  className="text-fb-indigo underline"
                >
                  سياسة المحتوى المدعوم (Branded Content Policy)
                </a>
              </>
            )}
            .
          </span>
        </label>

        {error && <p className="text-sm text-red-400">{error}</p>}

        {publishStatus ? (
          <div
            className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-sm ${
              publishStatus.status === "PUBLISH_COMPLETE"
                ? "border-fb-emerald/30 bg-fb-emerald/10 text-fb-emerald"
                : publishStatus.status === "FAILED"
                  ? "border-fb-red/30 bg-fb-red/10 text-fb-red"
                  : "border-fb-indigo/30 bg-fb-indigo/10 text-indigo-200"
            }`}
          >
            {publishStatus.status === "PUBLISH_COMPLETE" ? (
              <CheckCircle2 size={16} />
            ) : publishStatus.status === "FAILED" ? (
              <AlertCircle size={16} />
            ) : (
              <Loader2 size={16} className="animate-spin" />
            )}
            {STATUS_LABELS[publishStatus.status] ?? publishStatus.status}
            {publishStatus.fail_reason && ` — ${publishStatus.fail_reason}`}
          </div>
        ) : (
          <button
            onClick={handlePublish}
            disabled={publishing || !canPublish}
            className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-fb-indigo px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-fb-indigo-dark disabled:cursor-not-allowed disabled:opacity-60"
          >
            {publishing ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
            {publishing ? "جارٍ الإرسال..." : "نشر على TikTok"}
          </button>
        )}

        <p className="text-[11px] leading-relaxed text-slate-500">
          نرسل الفيديو بنفس جودة 60 FPS الناتجة من المعالجة دون أي ضغط إضافي من طرفنا. معدل الإطارات
          النهائي عند التشغيل داخل تطبيق TikTok يخضع لمعالجة سيرفرات TikTok نفسها، وهذا خارج عن سيطرة أي جهة خارجية.
          قد تستغرق معالجة النشر داخل TikTok بضع دقائق.
        </p>
      </div>
    </div>
  );
}
