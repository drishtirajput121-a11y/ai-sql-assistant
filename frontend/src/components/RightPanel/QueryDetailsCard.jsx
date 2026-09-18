import { Sparkles, Copy, Database, Clock, Rows3, ShieldCheck } from "lucide-react";
import PanelCard from "./PanelCard";
import { queryDetails } from "../../data/mockData";

const rows = [
  { label: "Database", icon: Database, key: "database" },
  { label: "Execution Time", icon: Clock, key: "executionTime" },
  { label: "Rows Returned", icon: Rows3, key: "rowsReturned" },
  { label: "Query Type", icon: ShieldCheck, key: "queryType" },
];

export default function QueryDetailsCard() {
  return (
    <PanelCard
      icon={Sparkles}
      title="Query Details"
      action={
        <button className="flex items-center gap-1.5 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50">
          <Copy size={14} />
          Copy
        </button>
      }
    >
      <dl className="space-y-3">
        {rows.map(({ label, icon: Icon, key }) => (
          <div key={key} className="flex items-center justify-between text-sm">
            <dt className="flex items-center gap-2 text-slate-500">
              <Icon size={15} />
              {label}
            </dt>
            <dd className="font-medium text-slate-800">{queryDetails[key]}</dd>
          </div>
        ))}
      </dl>
    </PanelCard>
  );
}
