import * as Icons from "lucide-react";

export default function NavItem({ label, icon, active, onClick }) {
  const Icon = Icons[icon] || Icons.Circle;

  return (
    <button
      onClick={onClick}
      className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
        active
          ? "bg-brand-600/20 text-white"
          : "text-slate-300 hover:bg-white/5 hover:text-white"
      }`}
    >
      <Icon size={18} className={active ? "text-brand-500" : "text-slate-400"} />
      {label}
    </button>
  );
}
