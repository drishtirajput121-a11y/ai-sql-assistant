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

// Which one-time token is the user currently answering? Normally the warning's own; after
// a foreign-key refusal it's the NEW token for "delete the dependent rows too?".
const tokenFor = (m) => (m.confirmState === "cascade" && m.cascade ? m.cascade.token : m.response.confirmation.token);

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
      handleConfirmAnswer(latest.id, tokenFor(latest), YES_RE.test(message));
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
    // keep `cascade` while working so the 2nd-question panel doesn't flash away
    patchMessage(id, { confirmState: "working", confirmError: null });
    try {
      const result = await confirmWrite(token, sessionId, yes);
      if (yes) {
        // Swap the warning for the normal result card ("Change applied. N rows affected.")
        patchMessage(id, { response: result, confirmState: null, cascade: null });
      } else {
        patchMessage(id, { confirmState: "cancelled", cascade: null });
      }
      onQueryDone?.();
    } catch (err) {
      if (err.body?.code === "dependent_rows") {
        // Postgres refused the DELETE because other rows depend on it. Nothing changed —
        // ask the second question ("delete those too?") with the server's new token.
        patchMessage(id, { confirmState: "cascade", cascade: err.body, confirmError: null });
      } else {
        patchMessage(id, { confirmState: "error", confirmError: err.message, cascade: null });
      }
    }
  };

  return (
    <>
      {/* Center column = [scrolling messages] + [frozen input bar]. min-w-0 lets it shrink so a long
          line can never push the right panel off-screen. */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <section className="scrollbar-thin flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4 sm:p-6">
        {/* Only before the first message; once the chat starts it goes away. */}
        {messages.length === 0 && <WelcomeBanner />}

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
                cascade={m.cascade}
                onAnswer={(yes) => handleConfirmAnswer(m.id, tokenFor(m), yes)}
              />
            ) : (
              m.response && <AssistantMessage data={m.response} question={m.question} />
            )}
          </div>
        ))}

        <div ref={bottomRef} />
      </section>

      {/* Frozen: never scrolls away with the conversation */}
      <div className="flex-shrink-0 border-t border-slate-200 bg-slate-50 px-4 pb-4 pt-3 sm:px-6">
        <ChatInput onSend={handleSend} prefill={prefill} onPrefillUsed={onPrefillUsed} />
      </div>
      </div>

      {limitModal && (
        <LimitReachedModal
          resetAt={limitModal.resetAt}
          onClose={() => setLimitModal(null)}
        />
      )}
    </>
  );
}
