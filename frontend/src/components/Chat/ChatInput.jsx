import { useEffect, useRef, useState } from "react";
import { Paperclip, Send, ChevronDown } from "lucide-react";

const MAX_HEIGHT = 160; // px (~6 lines); beyond this the box scrolls inside itself

// prefill: text to drop into the box (e.g. a sample query or a past question).
// onPrefillUsed: called once it has been applied so the parent can clear it.
export default function ChatInput({ onSend, prefill, onPrefillUsed, placeholder = "Ask a question in natural language..." }) {
  const [value, setValue] = useState("");
  const inputRef = useRef(null);

  useEffect(() => {
    if (!prefill) return;
    setValue(prefill);
    inputRef.current?.focus();
    onPrefillUsed?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefill]);

  // Grow with the text (long questions wrap onto new lines) up to MAX_HEIGHT.
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, MAX_HEIGHT)}px`;
  }, [value]);

  const submit = () => {
    if (!value.trim()) return;
    onSend?.(value.trim());
    setValue("");
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    submit();
  };

  // Enter sends, Shift+Enter adds a new line (not while an IME is composing).
  const handleKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="flex items-end gap-3 rounded-2xl border border-slate-200 bg-surface px-3 py-2 shadow-card"
    >
      <button type="button" className="mb-0.5 rounded-lg p-2 text-slate-400 hover:bg-slate-100">
        <Paperclip size={18} />
      </button>

      <textarea
        ref={inputRef}
        rows={1}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        className="scrollbar-thin my-2 min-w-0 flex-1 resize-none overflow-y-auto bg-transparent text-sm leading-6 text-slate-700 placeholder:text-slate-400 focus:outline-none"
      />

      <button
        type="submit"
        disabled={!value.trim()}
        className="mb-0.5 flex items-center gap-1 rounded-xl bg-brand-600 px-4 py-2 text-white hover:bg-brand-700 disabled:opacity-50"
      >
        <Send size={16} />
        <ChevronDown size={14} className="text-white/70" />
      </button>
    </form>
  );
}
