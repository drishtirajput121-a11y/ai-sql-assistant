import { useEffect, useRef, useState } from "react";
import { Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import Sidebar from "./components/Sidebar/Sidebar";
import Topbar from "./components/Topbar/Topbar";
import RightPanel from "./components/RightPanel/RightPanel";
import ResizeHandle from "./components/RightPanel/ResizeHandle";
import HomePage from "./pages/HomePage";
import NewQueryPage from "./pages/NewQueryPage";
import QueryHistoryPage from "./pages/QueryHistoryPage";
import DatabaseSchemaPage from "./pages/DatabaseSchemaPage";
import SettingsPage from "./pages/SettingsPage";
import SampleQueriesPage from "./pages/SampleQueriesPage";
import { getSessionId } from "./utils/session";

const MIN_PANEL_WIDTH = 280;
const MAX_PANEL_WIDTH = 520;
const DEFAULT_PANEL_WIDTH = 384;

export default function App() {
  const navigate = useNavigate();
  const { pathname } = useLocation();

  // The right panel (details / explanation / mini history / schema) only makes
  // sense next to the chat, so it's only rendered on /new-query.
  const isChatRoute = pathname === "/new-query";

  // Right panel defaults open only on larger desktop widths, since it's
  // the first thing to get cramped on a smaller window.
  const [rightPanelOpen, setRightPanelOpen] = useState(
    () => window.innerWidth >= 1280
  );
  const [rightPanelWidth, setRightPanelWidth] = useState(DEFAULT_PANEL_WIDTH);
  const isResizing = useRef(false);

  // Persisted in localStorage — ties history, rate limit and follow-up
  // questions to this browser, and survives page refreshes.
  const [sessionId] = useState(getSessionId);

  // Chat messages live here (not inside NewQueryPage) so the conversation
  // survives navigating to History / Settings and back.
  // message = { id, question, time, response, loading, error }
  const [messages, setMessages] = useState([]);

  // Bumped after every completed query so history views refetch.
  const [historyVersion, setHistoryVersion] = useState(0);

  // A question waiting to be dropped into the chat input
  // (set by Sample Queries and by "Run again" in History).
  const [prefill, setPrefill] = useState("");

  const askInChat = (question) => {
    setPrefill(question);
    navigate("/new-query");
  };

  // Drag-to-resize for the right panel (desktop only, see ResizeHandle).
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
    document.body.style.userSelect = "none";
  };

  // The right panel follows the most recent query that actually has a result.
  const latestResponse =
    [...messages].reverse().find((m) => m.response)?.response || null;

  return (
    <div className="flex h-screen overflow-hidden bg-slate-50">
      {/* Backdrop behind the right panel when it's opened as an overlay */}
      {isChatRoute && rightPanelOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/30 lg:hidden"
          onClick={() => setRightPanelOpen(false)}
        />
      )}

      <Sidebar />

      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar />

        <main className="flex min-h-0 flex-1 overflow-hidden">
          <Routes>
            <Route
              path="/"
              element={
                <div className="scrollbar-thin flex-1 overflow-y-auto">
                  <HomePage />
                </div>
              }
            />
            <Route
              path="/new-query"
              element={
                <NewQueryPage
                  sessionId={sessionId}
                  messages={messages}
                  setMessages={setMessages}
                  prefill={prefill}
                  onPrefillUsed={() => setPrefill("")}
                  onQueryDone={() => setHistoryVersion((v) => v + 1)}
                />
              }
            />
            <Route
              path="/query-history"
              element={
                <QueryHistoryPage
                  sessionId={sessionId}
                  refreshKey={historyVersion}
                  onRerun={askInChat}
                />
              }
            />
            <Route path="/database-schema" element={<DatabaseSchemaPage />} />
            <Route path="/sample-queries" element={<SampleQueriesPage onSelectSample={setPrefill} />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>

          {isChatRoute && rightPanelOpen && <ResizeHandle onPointerDown={startResizing} />}

          {isChatRoute && (
            <RightPanel
              isOpen={rightPanelOpen}
              width={rightPanelWidth}
              sessionId={sessionId}
              historyVersion={historyVersion}
              latestResponse={latestResponse}
            />
          )}
        </main>
      </div>
    </div>
  );
}
