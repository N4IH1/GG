import { ShieldAlert, X } from "lucide-react";
import { useAuth } from "../lib/AuthContext";

export default function ForbiddenToast() {
  const { forbiddenMessage, dismissForbidden } = useAuth();
  if (!forbiddenMessage) return null;

  return (
    <div className="fixed inset-x-0 top-4 z-50 flex justify-center px-4">
      <div className="flex max-w-lg items-start gap-3 rounded-xl border border-fb-red/40 bg-red-950/95 px-5 py-4 shadow-2xl">
        <ShieldAlert size={22} className="mt-0.5 shrink-0 text-fb-red" />
        <div className="flex-1">
          <p className="font-bold text-red-200">تم رفض الوصول</p>
          <p className="mt-1 text-sm text-red-300">{forbiddenMessage}</p>
        </div>
        <button onClick={dismissForbidden} className="cursor-pointer text-red-400 transition hover:text-red-200">
          <X size={18} />
        </button>
      </div>
    </div>
  );
}
