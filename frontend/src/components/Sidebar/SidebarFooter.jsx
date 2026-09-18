import { Sparkles } from "lucide-react";

export default function SidebarFooter() {
  return (
    <div className="relative mt-6 overflow-hidden rounded-xl bg-navy-800 p-4">
      <Sparkles size={18} className="text-brand-500" />
      <p className="mt-3 text-sm leading-relaxed text-slate-300">
        Turn your questions into powerful SQL and beautiful visualizations.
      </p>
    </div>
  );
}
