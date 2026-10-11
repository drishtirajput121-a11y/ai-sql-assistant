import { useEffect, useRef, useState } from "react";
import Sidebar from "./components/Sidebar/Sidebar";
import Topbar from "./components/Topbar/Topbar";
import WelcomeBanner from "./components/Chat/WelcomeBanner";
import UserMessage from "./components/Chat/UserMessage";
import AssistantMessage from "./components/Chat/AssistantMessage";
import AssistantLoading from "./components/Chat/AssistantLoading";
import AssistantError from "./components/Chat/AssistantError";
import ChatInput from "./components/Chat/ChatInput";
import RightPanel from "./components/RightPanel/RightPanel";
import ResizeHandle from "./components/RightPanel/ResizeHandle";

const MIN_PANEL_WIDTH = 280;
const MAX_PANEL_WIDTH = 520;
const DEFAULT_PANEL_WIDTH = 384;
const API_BASE = "http://localhost:8000"; // change if your backend runs elsewhere

function makeId() {
  return crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random());
}

export default function App() {
  // Sidebar defaults open on tablet/desktop widths, closed on phones.
  const [sidebarOpen, setSidebarOpen] = useState(
    () => window.innerWidth >= 768
  );
  // Right panel defaults open only on larger desktop widths, since it's
  // the first thing to get cramped on a smaller window.
  const [rightPanelOpen, setRightPanelOpen] = useState(
    () => window.innerWidth >= 1280
  );

  const [rightPanelWidth, setRightPanelWidth] = useState(DEFAULT_PANEL_WIDTH);
  const isResizing = useRef(false);

  // One id per browser tab — ties follow-up questions together on the
  // backend (see context/conversation_memory.py) and scopes query history.
  const [sessionId] = useState(makeId);

  // messages: { id, question, time, response, loading, error }
  // response = the raw JSON from POST /api/query once it resolves
  const [messages, setMessages] = useState([]);

  // Bumped after every completed query so QueryHistoryCard refetches.
  const [historyVersion, setHistoryVersion] = useState(0);

  // Drag-to-resize for the right panel (desktop only, see ResizeHandle).
  // Pointer Events cover mouse, touch and pen with one set of listeners.
  useEffect(() => {
    const handlePointerMove = (e) => {
      if (!isResizing.current) return;
      const newWidth = window.innerWidth - e.clientX;
      setRightPanelWidth(
        Math.min(MAX_PANEL_WIDTH, Math.max(MIN_PANEL_WIDTH, newWidth))
      );
    };
    const stopResizing = () => {
      isResizing.current = false;
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", stopResizing);
    window.addEventListener("pointercancel", stopResizing);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", stopResizing);
      window.removeEventListener("pointercancel", stopResizing);
    };
  }, []);

  const startResizing = (e) => {
    e.preventDefault();
    isResizing.current = true;
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none"; // avoid text getting selected mid-drag
  };

  const handleSend = async (message) => {
    const id = makeId();
    const time = new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

    // Show the user's message + a loading bubble immediately.
    setMessages((prev) => [
      ...prev,
      { id, question: message, time, response: null, loading: true, error: null },
    ]);

    try {
      const res = await fetch(`${API_BASE}/api/query`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message, session_id: sessionId }),
      });

      if (!res.ok) {
        throw new Error(`Server responded with ${res.status}`);
      }

      const data = await res.json();

      setMessages((prev) =>
        prev.map((m) => (m.id === id ? { ...m, response: data, loading: false } : m))
      );
      setHistoryVersion((v) => v + 1);
    } catch (err) {
      setMessages((prev) =>
        prev.map((m) => (m.id === id ? { ...m, loading: false, error: err.message } : m))
      );
    }
  };

  // The right panel shows details for whichever query is currently loading
  // or was most recently completed, so it stays in sync with the chat.
  const latestMessage = messages[messages.length - 1];
  const latestResponse = latestMessage?.response || null;

  return (
    <div className="flex h-screen overflow-hidden bg-slate-50">
      {/* Backdrop shown behind the sidebar when it's opened as an overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/30 md:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}
      {/* Backdrop shown behind the right panel when it's opened as an overlay */}
      {rightPanelOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/30 lg:hidden"
          onClick={() => setRightPanelOpen(false)}
        />
      )}

      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar
          onToggleSidebar={() => setSidebarOpen((v) => !v)}
          onToggleRightPanel={() => setRightPanelOpen((v) => !v)}
          rightPanelOpen={rightPanelOpen}
        />

        <main className="flex min-h-0 flex-1 overflow-hidden">
          {/* Center chat column */}
          <section className="scrollbar-thin flex min-w-0 flex-1 flex-col gap-4 overflow-y-auto p-4 sm:p-6">
            <WelcomeBanner />

            {messages.map((m) => (
              <div key={m.id} className="flex flex-col gap-4">
                <UserMessage text={m.question} time={m.time} />
                {m.loading && <AssistantLoading />}
                {m.error && <AssistantError message={m.error} />}
                {m.response && <AssistantMessage data={m.response} />}
              </div>
            ))}

            <div className="flex-1" />
            <ChatInput onSend={handleSend} />
          </section>

          {rightPanelOpen && <ResizeHandle onPointerDown={startResizing} />}

          <RightPanel
            isOpen={rightPanelOpen}
            width={rightPanelWidth}
            sessionId={sessionId}
            historyVersion={historyVersion}
            latestResponse={latestResponse}
          />
        </main>
      </div>
    </div>
  );
}
