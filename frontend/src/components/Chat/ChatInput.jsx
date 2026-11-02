import { useEffect, useRef, useState } from "react";
import { Paperclip, Send, ChevronDown } from "lucide-react";

// prefill: text to drop into the box (e.g. a sample query or a past question).
// onPrefillUsed: called once it has been applied so the parent can clear it.
export default function ChatInput({ onSend, prefill, onPrefillUsed }) {
  const [value, setValue] = useState("");
  const inputRef = useRef(null);

  useEffect(() => {
    if (!prefill) return;
    setValue(prefill);
    inputRef.current?.focus();
    onPrefillUsed?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefill]);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!value.trim()) return;
    onSend?.(value.trim());
    setValue("");
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-surface px-3 py-2 shadow-card"
    >
      <button
        type="button"
        className="rounded-lg p-2 text-slate-400 hover:bg-slate-100"
      >
        <Paperclip size={18} />
      </button>

      <input
        ref={inputRef}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="Ask a question in natural language..."
        className="flex-1 bg-transparent text-sm text-slate-700 placeholder:text-slate-400 focus:outline-none"
      />

      <button
        type="submit"
        className="flex items-center gap-1 rounded-xl bg-brand-600 px-4 py-2 text-white hover:bg-brand-700"
      >
        <Send size={16} />
        <ChevronDown size={14} className="text-white/70" />
      </button>
    </form>
  );
}
