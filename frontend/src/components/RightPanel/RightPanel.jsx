import QueryDetailsCard from "./QueryDetailsCard";
import QueryExplanationCard from "./QueryExplanationCard";
import QueryHistoryCard from "./QueryHistoryCard";

export default function RightPanel({ isOpen, width, sessionId, historyVersion, latestResponse }) {
  return (
    <aside
      style={{ width: `${width}px`, maxWidth: "90vw" }}
      className={`scrollbar-thin fixed inset-y-0 right-0 z-40 h-screen flex-shrink-0 space-y-4 overflow-y-auto border-l border-slate-200 bg-slate-50 p-4 transition-transform duration-200 lg:static lg:z-auto lg:h-auto ${
        isOpen ? "translate-x-0" : "translate-x-full lg:hidden"
      }`}
    >
      <QueryDetailsCard details={latestResponse?.details} />
      <QueryExplanationCard
        explanation={latestResponse?.explanation}
        sql={latestResponse?.sql}
        historyId={latestResponse?.history_id}
        // Only explain queries that actually ran (not blocked ones, not "confirm this change" cards)
        canExplain={Boolean(latestResponse?.validation?.passed && !latestResponse?.confirmation)}
      />
      <QueryHistoryCard sessionId={sessionId} refreshKey={historyVersion} />
    </aside>
  );
}
