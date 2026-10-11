import { useEffect, useRef, useState } from "react";
import WelcomeBanner from "../components/Chat/WelcomeBanner";
import UserMessage from "../components/Chat/UserMessage";
import AssistantMessage from "../components/Chat/AssistantMessage";
import AssistantLoading from "../components/Chat/AssistantLoading";
import AssistantError from "../components/Chat/AssistantError";
import ChatInput from "../components/Chat/ChatInput";
import LimitReachedModal from "../components/LimitReachedModal";
import { runQuery, fetchRateLimit } from "../services/api";

function makeId() {
  return crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random());
}

/**
 * New Query page — the main chat interface.
 * sessionId is created once per page mount; all queries in this tab share it.
 */
export default function NewQueryPage({ sessionId, onQueryDone }) {
  const [messages, setMessages] = useState([]);
  const [limitModal, setLimitModal] = useState(null); // { resetAt }
  const bottomRef = useRef(null);

  // Auto-scroll to newest message
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const handleSend = async (message) => {
    const id = makeId();
    const time = new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

    setMessages((prev) => [
      ...prev,
      { id, question: message, time, response: null, loading: true, error: null },
    ]);

    try {
      const data = await runQuery(message, sessionId);
      setMessages((prev) =>
        prev.map((m) => (m.id === id ? { ...m, response: data, loading: false } : m))
      );
      onQueryDone?.();
    } catch (err) {
      if (err.status === 429) {
        // Rate limited — show subscription modal
        setLimitModal({ resetAt: err.body?.reset_at || new Date(Date.now() + 86400000).toISOString() });
        setMessages((prev) =>
          prev.map((m) =>
            m.id === id
              ? { ...m, loading: false, error: "Daily query limit reached (100/100)." }
              : m
          )
        );
      } else {
        setMessages((prev) =>
          prev.map((m) => (m.id === id ? { ...m, loading: false, error: err.message } : m))
        );
      }
    }
  };

  return (
    <>
      <section className="scrollbar-thin flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4 sm:p-6">
        <WelcomeBanner />

        {messages.map((m) => (
          <div key={m.id} className="flex flex-col gap-4">
            <UserMessage text={m.question} time={m.time} />
            {m.loading && <AssistantLoading />}
            {m.error && <AssistantError message={m.error} />}
            {m.response && <AssistantMessage data={m.response} />}
          </div>
        ))}

        <div ref={bottomRef} className="flex-1" />
        <ChatInput onSend={handleSend} />
      </section>

      {limitModal && (
        <LimitReachedModal
          resetAt={limitModal.resetAt}
          onClose={() => setLimitModal(null)}
        />
      )}
    </>
  );
}
