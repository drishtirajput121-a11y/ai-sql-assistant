import { CheckCircle2 } from "lucide-react";

export default function ValidationBadge({ message }) {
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
