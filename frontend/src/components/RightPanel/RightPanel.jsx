import QueryDetailsCard from "./QueryDetailsCard";
import QueryExplanationCard from "./QueryExplanationCard";
import QueryHistoryCard from "./QueryHistoryCard";
import DatabaseSchemaCard from "./DatabaseSchemaCard";

export default function RightPanel() {
  return (
    <aside className="scrollbar-thin w-96 flex-shrink-0 space-y-4 overflow-y-auto border-l border-slate-200 bg-slate-50 p-4">
      <QueryDetailsCard />
      <QueryExplanationCard />
      <QueryHistoryCard />
      <DatabaseSchemaCard />
    </aside>
  );
}
