import * as Icons from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { quickActions } from "../../data/navigation";

export default function QuickActions() {
  const { pathname } = useLocation();
  const navigate = useNavigate();

  return (
    <div className="mt-6">
      <p className="px-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
        Quick Actions
      </p>
      <div className="mt-2 flex flex-col gap-1">
        {quickActions.map((action) => {
          const Icon = Icons[action.icon] || Icons.Circle;
          const active = action.path && pathname === action.path;
          return (
            <button
              key={action.id}
              // An action without a path stays inert (every current action has one).
              onClick={() => action.path && navigate(action.path)}
              className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors ${
                active
                  ? "bg-white/5 text-white"
                  : "text-slate-300 hover:bg-white/5 hover:text-white"
              }`}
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
