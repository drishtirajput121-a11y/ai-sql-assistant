import { Lightbulb, Copy } from "lucide-react";
import PanelCard from "./PanelCard";
import { queryExplanation } from "../../data/mockData";

export default function QueryExplanationCard() {
  return (
    <PanelCard
      icon={Lightbulb}
      title="Query Explanation"
      action={
        <button className="flex items-center gap-1.5 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50">
          <Copy size={14} />
          Copy
        </button>
      }
    >
      <p className="text-sm leading-relaxed text-slate-600">
        {queryExplanation}
      </p>

      <div className="mt-4 flex flex-wrap gap-2">
        <button className="rounded-lg bg-brand-600 px-3 py-2 text-xs font-medium text-white hover:bg-brand-700">
          Optimize Query
        </button>
        <button className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50">
          Show Performance
        </button>
        <button className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50">
          Explain in Simple Terms
        </button>
      </div>
    </PanelCard>
  );
}
