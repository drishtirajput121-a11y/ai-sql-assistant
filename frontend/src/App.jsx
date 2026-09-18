import { useEffect, useRef, useState } from "react";
import Sidebar from "./components/Sidebar/Sidebar";
import Topbar from "./components/Topbar/Topbar";
import WelcomeBanner from "./components/Chat/WelcomeBanner";
import UserMessage from "./components/Chat/UserMessage";
import AssistantMessage from "./components/Chat/AssistantMessage";
import ChatInput from "./components/Chat/ChatInput";
import RightPanel from "./components/RightPanel/RightPanel";
import ResizeHandle from "./components/RightPanel/ResizeHandle";
import { chatThread } from "./data/mockData";

const MIN_PANEL_WIDTH = 280;
const MAX_PANEL_WIDTH = 520;
const DEFAULT_PANEL_WIDTH = 384;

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

  const handleSend = (message) => {
    // Wire this up to the FastAPI backend, e.g.:
    // await fetch("/api/query", { method: "POST", body: JSON.stringify({ message }) })
    console.log("User asked:", message);
  };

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

            <UserMessage
              text={chatThread.userMessage.text}
              time={chatThread.userMessage.time}
            />
            <AssistantMessage />

            <div className="flex-1" />
            <ChatInput onSend={handleSend} />
          </section>

          {rightPanelOpen && <ResizeHandle onPointerDown={startResizing} />}

          <RightPanel isOpen={rightPanelOpen} width={rightPanelWidth} />
        </main>
      </div>
    </div>
  );
}