import { getInitials, useAuth } from "../../context/AuthContext";

export default function UserMessage({ text, time }) {
  const { user } = useAuth();
  return (
    <div className="flex items-start justify-end gap-3">
      {/* min-w-0 + break-words: a long question wraps to the next line instead of widening the chat */}
      <div className="min-w-0 max-w-xl rounded-2xl rounded-tr-sm bg-brand-600 px-4 py-3 text-sm text-white">
        <p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">{text}</p>
        <span className="mt-1 block text-right text-xs text-white/70">
          {time}
        </span>
      </div>
      <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-brand-600 text-sm font-semibold text-white">
        {getInitials(user.name)}
      </span>
    </div>
  );
}
