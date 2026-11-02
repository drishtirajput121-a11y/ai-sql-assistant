export default function PanelCard({ icon: Icon, title, action, children }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-surface p-4 shadow-card">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
          {Icon && <Icon size={16} className="text-brand-600" />}
          {title}
        </div>
        {action}
      </div>
      {children}
    </div>
  );
}
