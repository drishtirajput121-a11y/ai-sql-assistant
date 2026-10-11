import { Sparkles, Copy, Database, Clock, Rows3, ShieldCheck } from "lucide-react";
import PanelCard from "./PanelCard";

const ROWS = [
  { label: "Database", icon: Database, key: "database" },
  { label: "Execution Time", icon: Clock, key: "execution_time_ms", suffix: " ms" },
  { label: "Rows Returned", icon: Rows3, key: "rows_returned" },
  { label: "Query Type", icon: ShieldCheck, key: "query_type" },
];

// details = data.details from the latest /api/query response
export default function QueryDetailsCard({ details }) {
  if (!details) {
    return (
      <PanelCard icon={Sparkles} title="Query Details">
        <p className="text-sm text-slate-400">Ask a question to see details here.</p>
      </PanelCard>
    );
  }

  return (
    <PanelCard
      icon={Sparkles}
      title="Query Details"
      action={
        <button
          onClick={() => navigator.clipboard.writeText(JSON.stringify(details, null, 2))}
          className="flex items-center gap-1.5 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
        >
          <Copy size={14} />
          Copy
        </button>
      }
    >
      <dl className="space-y-3">
        {ROWS.map(({ label, icon: Icon, key, suffix }) => (
          <div key={key} className="flex items-center justify-between text-sm">
            <dt className="flex items-center gap-2 text-slate-500">
              <Icon size={15} />
              {label}
            </dt>
            <dd className="font-medium text-slate-800">
              {details[key]}
              {suffix || ""}
            </dd>
          </div>
        ))}
      </dl>
    </PanelCard>
  );
}
