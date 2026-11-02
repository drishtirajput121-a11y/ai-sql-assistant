import { AlertTriangle } from "lucide-react";

export default function AssistantError({ message }) {
  return (
    <div className="flex items-start gap-3">
      <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-red-50">
        <AlertTriangle size={16} className="text-red-500" />
      </span>
      <div className="min-w-0 break-words rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-700">
        Couldn't reach the backend: {message}
      </div>
    </div>
  );
}
