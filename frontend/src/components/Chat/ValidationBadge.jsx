import { CheckCircle2, AlertTriangle } from "lucide-react";

export default function ValidationBadge({ passed, message }) {
  if (passed) {
    return (
      <div className="flex items-start gap-2 rounded-xl bg-emerald-50 px-4 py-3 text-sm">
        <CheckCircle2 size={16} className="mt-0.5 flex-shrink-0 text-emerald-600" />
        <p>
          <span className="font-medium text-emerald-700">Query validated</span>
          <span className="block text-emerald-700/80">{message}</span>
        </p>
      </div>
    );
  }

  return (
    <div className="flex items-start gap-2 rounded-xl bg-red-50 px-4 py-3 text-sm">
      <AlertTriangle size={16} className="mt-0.5 flex-shrink-0 text-red-500" />
      <p>
        <span className="font-medium text-red-700">Query blocked</span>
        <span className="block text-red-700/80">{message}</span>
      </p>
    </div>
  );
}
