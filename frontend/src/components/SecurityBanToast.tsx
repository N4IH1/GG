import { ShieldAlert, X } from "lucide-react";
import { useAuth } from "../lib/AuthContext";

/** Global toast shown whenever the backend returns 403 (device-lock violation or ban). */
export default function SecurityBanToast() {
  const { securityBanMessage, dismissSecurityBan } = useAuth();

  if (!securityBanMessage) return null;

  return (
    <div className="fixed inset-x-0 top-4 z-50 flex justify-center px-4">
      <div className="flex max-w-lg items-start gap-3 rounded-xl border border-fb-red/40 bg-red-950/95 px-5 py-4 shadow-2xl shadow-black/50">
        <ShieldAlert size={22} className="mt-0.5 shrink-0 text-fb-red" />
        <div className="flex-1">
          <p className="font-bold text-red-200">تم حظر الحساب (Security Ban)</p>
          <p className="mt-1 text-sm text-red-300">{securityBanMessage}</p>
        </div>
        <button
          onClick={dismissSecurityBan}
          className="cursor-pointer text-red-400 transition hover:text-red-200"
          aria-label="إغلاق"
        >
          <X size={18} />
        </button>
      </div>
    </div>
  );
}
