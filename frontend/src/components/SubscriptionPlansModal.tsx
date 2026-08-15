import { Check, Send, Sparkles, X } from "lucide-react";

const TELEGRAM_SUBSCRIBE_URL = "https://t.me/frameboost_support";

interface Plan {
  id: "weekly" | "monthly";
  title: string;
  price: string;
  period: string;
  highlight?: boolean;
  features: string[];
}

// Prices are placeholders — to be finalized/edited by the admin later.
const PLANS: Plan[] = [
  {
    id: "weekly",
    title: "الاشتراك الأسبوعي",
    price: "10,000",
    period: "/ أسبوع",
    features: ["معالجة فيديو 60 FPS", "نشر مباشر إلى TikTok و Telegram", "دعم فني عبر Telegram"],
  },
  {
    id: "monthly",
    title: "الاشتراك الشهري",
    price: "15,000",
    period: "/ شهر",
    highlight: true,
    features: [
      "كل مزايا الاشتراك الأسبوعي",
      "أولوية في معالجة الفيديو",
      "توفير مقارنة بالاشتراك الأسبوعي",
    ],
  },
];

export default function SubscriptionPlansModal({ onClose }: { onClose: () => void }) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-2xl border border-fb-border bg-fb-surface p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-6 flex items-center justify-between">
          <h2 className="text-xl font-bold text-white">خطط الاشتراك</h2>
          <button
            onClick={onClose}
            className="cursor-pointer rounded-lg p-1.5 text-slate-400 transition hover:bg-fb-surface-2 hover:text-white"
            aria-label="إغلاق"
          >
            <X size={20} />
          </button>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {PLANS.map((plan) => (
            <div
              key={plan.id}
              className={`relative flex flex-col rounded-2xl border p-5 transition ${
                plan.highlight
                  ? "border-fb-indigo bg-fb-indigo/5 shadow-lg shadow-fb-indigo/10"
                  : "border-fb-border bg-fb-surface-2"
              }`}
            >
              {plan.highlight && (
                <span className="mb-3 inline-flex w-fit items-center gap-1 rounded-full bg-fb-indigo px-2.5 py-0.5 text-xs font-semibold text-white">
                  <Sparkles size={12} />
                  الأكثر توفيرًا
                </span>
              )}
              <h3 className="text-lg font-bold text-white">{plan.title}</h3>
              <p className="mt-1 mb-4">
                <span className={`text-2xl font-bold ${plan.highlight ? "text-fb-indigo" : "text-fb-emerald"}`}>
                  {plan.price}
                </span>
                <span className="text-sm text-slate-400"> د.ع {plan.period}</span>
              </p>
              <ul className="mb-5 flex-1 space-y-2 text-sm text-slate-300">
                {plan.features.map((f) => (
                  <li key={f} className="flex items-start gap-2">
                    <Check size={16} className={`mt-0.5 shrink-0 ${plan.highlight ? "text-fb-indigo" : "text-fb-emerald"}`} />
                    <span>{f}</span>
                  </li>
                ))}
              </ul>
              <a
                href={TELEGRAM_SUBSCRIBE_URL}
                target="_blank"
                rel="noreferrer"
                className={`inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl px-4 py-2.5 font-semibold transition duration-200 ${
                  plan.highlight
                    ? "bg-fb-indigo text-white hover:bg-fb-indigo-dark"
                    : "border border-fb-orange/40 bg-fb-orange/10 text-fb-orange hover:bg-fb-orange/20"
                }`}
              >
                <Send size={16} />
                اشترك عبر Telegram
              </a>
            </div>
          ))}
        </div>

        <p className="mt-5 text-center text-xs text-slate-500">
          الأسعار قابلة للتعديل من قبل الإدارة. سيتم التواصل معك عبر Telegram لإتمام الاشتراك.
        </p>
      </div>
    </div>
  );
}
