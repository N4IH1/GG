import { useEffect, useState } from "react";
import { Clock, AlertTriangle } from "lucide-react";

interface TimeLeft {
  totalMs: number;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
}

function computeTimeLeft(target: Date): TimeLeft {
  const totalMs = target.getTime() - Date.now();
  const clamped = Math.max(0, totalMs);
  const days = Math.floor(clamped / (1000 * 60 * 60 * 24));
  const hours = Math.floor((clamped / (1000 * 60 * 60)) % 24);
  const minutes = Math.floor((clamped / (1000 * 60)) % 60);
  const seconds = Math.floor((clamped / 1000) % 60);
  return { totalMs, days, hours, minutes, seconds };
}

function pad(n: number) {
  return String(n).padStart(2, "0");
}

/**
 * Live, second-by-second countdown to a subscription's expiry. Ticks purely
 * client-side (setInterval) so it stays smooth between API polls; the
 * source-of-truth date always comes from the backend.
 */
export default function CountdownTimer({ endsAt }: { endsAt: string }) {
  const target = new Date(endsAt);
  const [timeLeft, setTimeLeft] = useState<TimeLeft>(() => computeTimeLeft(target));

  useEffect(() => {
    const id = setInterval(() => setTimeLeft(computeTimeLeft(target)), 1000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [endsAt]);

  const expired = timeLeft.totalMs <= 0;
  const urgent = !expired && timeLeft.days < 1;

  if (expired) {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-fb-red/30 bg-fb-red/10 px-4 py-3 text-sm text-red-300">
        <AlertTriangle size={18} className="shrink-0" />
        <span>انتهى اشتراكك. جدد الآن لمتابعة استخدام المعالجة والنشر.</span>
      </div>
    );
  }

  const units: { label: string; value: number }[] = [
    { label: "يوم", value: timeLeft.days },
    { label: "ساعة", value: timeLeft.hours },
    { label: "دقيقة", value: timeLeft.minutes },
    { label: "ثانية", value: timeLeft.seconds },
  ];

  return (
    <div
      className={`rounded-xl border px-4 py-3 ${
        urgent ? "border-fb-orange/40 bg-fb-orange/10" : "border-fb-border bg-fb-surface-2"
      }`}
    >
      <div className="mb-2 flex items-center gap-1.5 text-xs text-slate-400">
        <Clock size={14} />
        <span>الوقت المتبقي على انتهاء الاشتراك</span>
      </div>
      <div className="flex items-center gap-2 font-mono" dir="ltr">
        {units.map((u, i) => (
          <div key={u.label} className="flex items-center gap-2">
            <div className="flex flex-col items-center">
              <span
                className={`text-xl font-bold tabular-nums sm:text-2xl ${
                  urgent ? "text-fb-orange" : "text-white"
                }`}
              >
                {pad(u.value)}
              </span>
              <span className="text-[10px] text-slate-500">{u.label}</span>
            </div>
            {i < units.length - 1 && <span className="pb-4 text-slate-600">:</span>}
          </div>
        ))}
      </div>
    </div>
  );
}
