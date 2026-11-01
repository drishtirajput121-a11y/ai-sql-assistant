import { useEffect, useRef, useState } from "react";
import WelcomeBanner from "../components/Chat/WelcomeBanner";
import UserMessage from "../components/Chat/UserMessage";
import AssistantMessage from "../components/Chat/AssistantMessage";
import AssistantLoading from "../components/Chat/AssistantLoading";
import AssistantError from "../components/Chat/AssistantError";
import WriteConfirmCard from "../components/Chat/WriteConfirmCard";
import ChatInput from "../components/Chat/ChatInput";
import LimitReachedModal from "../components/LimitReachedModal";
import { runQuery, confirmWrite } from "../services/api";

// Whole-message matches only, so a real question like "run it by category" is never hijacked.
const YES_RE = /^\s*(yes|y|yeah|yep|sure|ok|okay|confirm|go ahead|do it|run it|execute|execute it|proceed)\s*[.!]*\s*$/i;
const NO_RE = /^\s*(no|n|nope|cancel|stop|abort|don'?t|never ?mind)\s*[.!]*\s*$/i;

function makeId() {
  return crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random());
}

/**
 * New Query page — the main chat interface.
 *
 * `messages` / `setMessages` are owned by <App/> so the conversation isn't
 * lost when you visit History or Settings and come back.
 * `prefill` drops a question into the input (Sample Queries, "Run again").
 */
export default function NewQueryPage({
  sessionId,
  messages,
  setMessages,
  prefill,
  onPrefillUsed,
  onQueryDone,
}) {
  const [limitModal, setLimitModal] = useState(null); // { resetAt }
  const bottomRef = useRef(null);

  // Auto-scroll to newest message
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const handleSend = async (message) => {
    // If the newest result is a "this will change your data" warning that's still
    // waiting, a typed "yes" / "no" answers it instead of being sent to the LLM.
    const latest = [...messages].reverse().find((m) => m.response);
    const waiting =
      latest?.response?.confirmation &&
      !["working", "cancelled", "error"].includes(latest.confirmState);
    if (waiting && (YES_RE.test(message) || NO_RE.test(message))) {
      handleConfirmAnswer(latest.id, latest.response.confirmation.token, YES_RE.test(message));
      return;
    }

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

  const patchMessage = (id, fields) =>
    setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, ...fields } : m)));

  // The user's No / Yes on a data-changing statement. Only the one-time token
  // goes to the server; the SQL that runs is the one it stored.
  const handleConfirmAnswer = async (id, token, yes) => {
    patchMessage(id, { confirmState: "working", confirmError: null });
    try {
      const result = await confirmWrite(token, sessionId, yes);
      if (yes) {
        // Swap the warning for the normal result card ("Change applied. N rows affected.")
        patchMessage(id, { response: result, confirmState: null });
      } else {
        patchMessage(id, { confirmState: "cancelled" });
      }
      onQueryDone?.();
    } catch (err) {
      patchMessage(id, { confirmState: "error", confirmError: err.message });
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
            {m.response?.confirmation ? (
              <WriteConfirmCard
                data={m.response}
                state={m.confirmState || "idle"}
                error={m.confirmError}
                onAnswer={(yes) => handleConfirmAnswer(m.id, m.response.confirmation.token, yes)}
              />
            ) : (
              m.response && <AssistantMessage data={m.response} />
            )}
          </div>
        ))}

        <div ref={bottomRef} className="flex-1" />
        <ChatInput onSend={handleSend} prefill={prefill} onPrefillUsed={onPrefillUsed} />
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
