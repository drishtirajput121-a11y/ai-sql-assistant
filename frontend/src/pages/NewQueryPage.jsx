import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Users, Shield, Eye, UserCheck, Database } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import WelcomeBanner from "../components/Chat/WelcomeBanner";
import UserMessage from "../components/Chat/UserMessage";
import AssistantMessage from "../components/Chat/AssistantMessage";
import AssistantLoading from "../components/Chat/AssistantLoading";
import AssistantError from "../components/Chat/AssistantError";
import WriteConfirmCard from "../components/Chat/WriteConfirmCard";
import ChatInput from "../components/Chat/ChatInput";
import LimitReachedModal from "../components/LimitReachedModal";
import { runQuery, confirmWrite, fetchWorkspaces } from "../services/api";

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
  activeWorkspaceId = "",
  onWorkspaceChange,
}) {
  const { user } = useAuth();
  const [limitModal, setLimitModal] = useState(null); // { resetAt }
  const [workspaces, setWorkspaces] = useState([]);
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const bottomRef = useRef(null);

  // Sync URL ?workspace=<id> with active workspace state
  useEffect(() => {
    const urlWs = searchParams.get("workspace");
    if (urlWs && urlWs !== activeWorkspaceId) {
      onWorkspaceChange?.(urlWs);
    }
  }, [searchParams, activeWorkspaceId, onWorkspaceChange]);

  // Load user's workspaces, validate activeWorkspaceId, and default invited-only members to their workspace
  useEffect(() => {
    fetchWorkspaces()
      .then((list) => {
        setWorkspaces(list);
        if (activeWorkspaceId && !list.some((w) => w.id === activeWorkspaceId)) {
          onWorkspaceChange?.("");
          return;
        }
        const urlWs = searchParams.get("workspace");
        const explicit = localStorage.getItem("workspaceScopeExplicit") === "1";
        if (!urlWs && !activeWorkspaceId && !explicit && list.length > 0 && list.every((w) => w.owner_id !== user?.id)) {
          onWorkspaceChange?.(list[0].id);
        }
      })
      .catch(() => setWorkspaces([]));
  }, [activeWorkspaceId, onWorkspaceChange, searchParams, user?.id]);

  const activeWorkspace = workspaces.find((w) => w.id === activeWorkspaceId) || null;
  const activeRole = activeWorkspace ? (activeWorkspace.role || "viewer").toLowerCase() : "admin";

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
      const data = await runQuery(message, sessionId, activeWorkspaceId || null);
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

  const handleWorkspaceSelect = (nextId) => {
    localStorage.setItem("workspaceScopeExplicit", "1");
    onWorkspaceChange?.(nextId);
    if (searchParams.has("workspace")) {
      setSearchParams(nextId ? { workspace: nextId } : {});
    }
  };

  const roleBadge = () => {
    if (!activeWorkspace) {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
          <Database size={11} /> Personal Space
        </span>
      );
    }
    if (activeRole === "admin") {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-purple-100 px-2.5 py-0.5 text-[11px] font-semibold text-purple-700">
          <Shield size={11} /> Admin · Full access
        </span>
      );
    }
    if (activeRole === "analyst") {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-blue-100 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700">
          <UserCheck size={11} /> Analyst · Can view &amp; modify
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
        <Eye size={11} /> Viewer · Read-only (no modifications)
      </span>
    );
  };

  return (
    <>
      {/* Center column = [workspace scope bar] + [scrolling messages] + [frozen input bar]. min-w-0 lets it shrink so a long
          line can never push the right panel off-screen. */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      {workspaces.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-surface px-4 py-2 sm:px-6">
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
              <Users size={13} className="text-brand-600" />
              <span>Scope:</span>
              <select
                value={activeWorkspaceId}
                onChange={(e) => handleWorkspaceSelect(e.target.value)}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700 focus:border-brand-500 focus:outline-none"
              >
                <option value="">Personal Space</option>
                {workspaces.map((w) => (
                  <option key={w.id} value={w.id}>
                    Workspace: {w.name} ({w.role})
                  </option>
                ))}
              </select>
            </label>
            {roleBadge()}
          </div>
          <button
            type="button"
            onClick={() =>
              navigate(
                activeWorkspaceId
                  ? `/database-schema?workspace=${encodeURIComponent(activeWorkspaceId)}`
                  : "/database-schema"
              )
            }
            className="text-xs font-medium text-brand-600 hover:underline"
          >
            View Schema
          </button>
        </div>
      )}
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
        <ChatInput
          onSend={handleSend}
          prefill={prefill}
          onPrefillUsed={onPrefillUsed}
          placeholder={
            activeWorkspace && activeRole === "viewer"
              ? "Ask a read-only question to view data (modifications disabled for Viewers)..."
              : "Ask a question in natural language..."
          }
        />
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
