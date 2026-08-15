import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, ExternalLink, Loader2, Send } from "lucide-react";
import { apiRequest, ApiError } from "../lib/api";
import type { ProcessingTask, TelegramSendResponse, TelegramStatus } from "../lib/types";

/**
 * Sends the processed video straight to a user's own Telegram chat via our
 * bot, as a real file (sendDocument — no re-compression on Telegram's end).
 *
 * Telegram platform limitation (not fixable from our side): a bot can only
 * message someone who has already opened a chat with it at least once
 * (pressed Start / sent /start). So we show that instruction up front and
 * surface a clear error if the typed username hasn't done that yet.
 */
export default function TelegramSendPanel({ task }: { task: ProcessingTask }) {
  const [status, setStatus] = useState<TelegramStatus | null>(null);
  const [username, setUsername] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiRequest<TelegramStatus>("/telegram/status")
      .then(setStatus)
      .catch(() => setStatus({ configured: false, bot_username: null }));
  }, []);

  async function handleSend() {
    if (!username.trim()) return;
    setError(null);
    setSending(true);
    try {
      await apiRequest<TelegramSendResponse>(`/telegram/send/${task.id}`, {
        method: "POST",
        body: { telegram_username: username.trim() },
      });
      setSent(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "فشل الإرسال عبر Telegram.");
    } finally {
      setSending(false);
    }
  }

  if (!status) return null;

  if (!status.configured) {
    return (
      <div className="mt-4 rounded-xl border border-fb-border bg-fb-surface-2 p-4 text-sm text-slate-400">
        <div className="mb-1 flex items-center gap-2 font-semibold text-slate-300">
          <Send size={16} /> إرسال عبر بوت Telegram
        </div>
        الإرسال عبر Telegram غير مفعّل من طرف الخادم حاليًا.
      </div>
    );
  }

  return (
    <div className="mt-4 rounded-xl border border-fb-border bg-fb-surface-2 p-4">
      <div className="mb-2 flex items-center gap-2 font-semibold text-slate-200">
        <Send size={16} /> إرسال الفيديو كملف عبر بوت Telegram
      </div>

      <div className="mb-3 flex items-start gap-2 rounded-lg border border-fb-orange/40 bg-fb-orange/10 px-3 py-2.5 text-xs leading-relaxed text-orange-200">
        <AlertCircle size={16} className="mt-0.5 shrink-0 text-fb-orange" />
        <span>
          <span className="font-bold">تنبيه مهم:</span> لن يستطيع البوت إرسال الملف إلا إذا راسلته أنت أولًا. افتح{" "}
          {status.bot_username ? (
            <a
              href={`https://t.me/${status.bot_username}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-semibold text-fb-indigo underline"
            >
              @{status.bot_username} <ExternalLink size={11} />
            </a>
          ) : (
            "بوت التطبيق على Telegram"
          )}{" "}
          واضغط Start (أو أرسل <span dir="ltr">/start</span>) — مرة واحدة فقط، وإلا سيفشل الإرسال.
        </span>
      </div>

      <p className="mb-3 text-xs leading-relaxed text-slate-400">
        بعد مراسلة البوت، اكتب يوزرك في Telegram بالأسفل واضغط إرسال، وسيرسل لك البوت الفيديو كملف مباشرة.
      </p>

      {sent ? (
        <div className="flex items-center gap-2 rounded-lg border border-fb-emerald/30 bg-fb-emerald/10 px-3 py-2 text-sm text-fb-emerald">
          <CheckCircle2 size={16} />
          تم إرسال الفيديو إلى حسابك على Telegram بنجاح.
        </div>
      ) : (
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="يوزرك في تيليجرام (مثال: username)"
            dir="ltr"
            className="flex-1 rounded-lg border border-fb-border bg-fb-black px-3 py-2 text-sm text-white outline-none transition focus:border-fb-indigo"
          />
          <button
            onClick={handleSend}
            disabled={sending || !username.trim()}
            className="flex cursor-pointer items-center justify-center gap-2 rounded-lg bg-fb-indigo px-4 py-2 text-sm font-semibold text-white transition hover:bg-fb-indigo-dark disabled:cursor-not-allowed disabled:opacity-60"
          >
            {sending ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
            {sending ? "جارٍ الإرسال..." : "إرسال"}
          </button>
        </div>
      )}

      {error && (
        <div className="mt-3 flex items-center gap-2 rounded-lg border border-fb-red/30 bg-fb-red/10 px-3 py-2 text-sm text-red-300">
          <AlertCircle size={14} className="shrink-0" />
          {error}
        </div>
      )}
    </div>
  );
}
