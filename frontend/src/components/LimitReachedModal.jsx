import { X, Sparkles, Clock, CreditCard } from "lucide-react";

/**
 * Full-screen modal shown when the user hits the 100 queries/day cap.
 * `resetAt` is an ISO timestamp string (next midnight UTC).
 * `onClose` dismisses the modal (doesn't unblock querying).
 */
export default function LimitReachedModal({ resetAt, onClose }) {
  const resetDate = new Date(resetAt);
  const hours = Math.max(
    0,
    Math.ceil((resetDate - new Date()) / (1000 * 60 * 60))
  );

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-sm">
      <div className="relative mx-4 w-full max-w-md overflow-hidden rounded-2xl bg-surface shadow-2xl">
        {/* Close button */}
        <button
          onClick={onClose}
          className="absolute right-4 top-4 rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
        >
          <X size={18} />
        </button>

        {/* Header gradient */}
        <div className="bg-gradient-to-br from-brand-600 via-indigo-500 to-purple-600 px-6 pb-8 pt-10 text-center text-white">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-surface/20 backdrop-blur-sm">
            <Sparkles size={32} />
          </div>
          <h2 className="text-xl font-bold">Daily Limit Reached</h2>
          <p className="mt-2 text-sm text-white/80">
            You've used all 100 free queries for today.
          </p>
        </div>

        {/* Body */}
        <div className="space-y-4 px-6 py-6">
          {/* Timer */}
          <div className="flex items-center gap-3 rounded-xl bg-amber-50 px-4 py-3 text-sm">
            <Clock size={18} className="flex-shrink-0 text-amber-500" />
            <p className="text-amber-800">
              Your free quota resets in{" "}
              <span className="font-semibold">~{hours} hour{hours !== 1 ? "s" : ""}</span>.
            </p>
          </div>

          {/* Subscription CTA */}
          <button className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-brand-600 to-indigo-500 px-5 py-3.5 text-sm font-semibold text-white shadow-lg shadow-brand-600/25 transition-all hover:shadow-xl hover:shadow-brand-600/30">
            <CreditCard size={18} />
            Upgrade to Pro — Unlimited Queries
          </button>

          <p className="text-center text-xs text-slate-400">
            Or come back tomorrow to keep using the free tier.
          </p>
        </div>
      </div>
    </div>
  );
}
