import * as Icons from "lucide-react";
import { History } from "lucide-react";
import PanelCard from "./PanelCard";
import { queryHistory } from "../../data/mockData";

export default function QueryHistoryCard() {
  return (
    <PanelCard
      icon={History}
      title="Query History"
      action={
        <button className="text-xs font-medium text-brand-600 hover:underline">
          View All
        </button>
      }
    >
      <ul className="scrollbar-thin max-h-72 space-y-1 overflow-y-auto">
        {queryHistory.map((item) => {
          const Icon = Icons[item.icon] || Icons.MessageSquare;
          return (
            <li key={item.id}>
              <button className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-slate-50">
                <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
                  <Icon size={15} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-slate-700">
                    {item.title}
                  </span>
                  <span className="block text-xs text-slate-400">
                    {item.time}
                  </span>
                </span>
                <Icons.ChevronRight size={15} className="flex-shrink-0 text-slate-300" />
              </button>
            </li>
          );
        })}
      </ul>
    </PanelCard>
  );
}
