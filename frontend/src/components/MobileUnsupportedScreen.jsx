import { Monitor, Laptop, Smartphone } from "lucide-react";

const PHONE_UA_RE = /Android.*Mobile|iPhone|iPod|BlackBerry|IEMobile|Opera Mini|Windows Phone/i;

export function isMobilePhoneDevice() {
  if (typeof window === "undefined") return false;
  const ua = typeof navigator !== "undefined" ? navigator.userAgent || "" : "";
  return window.innerWidth < 768 || PHONE_UA_RE.test(ua);
}

export default function MobileUnsupportedScreen() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-6 py-10">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-surface p-8 text-center shadow-lg">
        <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-500 to-indigo-500 text-white shadow-md">
          <Laptop size={30} />
        </div>

        <h1 className="text-xl font-bold text-slate-800">
          Use a Laptop or Desktop
        </h1>

        <p className="mt-3 text-sm leading-relaxed text-slate-500">
          AI SQL Assistant does not work on mobile phones. Please open this app on your laptop or desktop computer to run queries, view schemas, and manage workspaces.
        </p>

        <div className="mt-6 flex items-center justify-center gap-4 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
          <span className="flex items-center gap-1.5 font-medium text-red-600">
            <Smartphone size={15} />
            Phone unsupported
          </span>
          <span className="text-slate-300">|</span>
          <span className="flex items-center gap-1.5 font-medium text-emerald-600">
            <Monitor size={15} />
            Laptop / Desktop ready
          </span>
        </div>
      </div>
    </div>
  );
}

