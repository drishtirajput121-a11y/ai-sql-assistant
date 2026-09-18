import * as Icons from "lucide-react";
import { quickActions } from "../../data/mockData";

export default function QuickActions() {
  return (
    <div className="mt-6">
      <p className="px-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
        Quick Actions
      </p>
      <div className="mt-2 flex flex-col gap-1">
        {quickActions.map((action) => {
          const Icon = Icons[action.icon] || Icons.Circle;
          return (
            <button
              key={action.id}
              className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-left text-slate-300 hover:bg-white/5 hover:text-white"
            >
              <Icon size={18} className="text-slate-400" />
              <span>
                <span className="block text-sm font-medium">{action.title}</span>
                <span className="block text-xs text-slate-500">
                  {action.subtitle}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
