import { useState } from "react";
import { ShieldCheck, ShieldAlert, Copy, Check } from "lucide-react";

// readOnly=false is used for INSERT/UPDATE/DELETE proposals, which must NOT be
// labelled "Read Only".
export default function SQLBlock({ sql, readOnly = true }) {
  const [copied, setCopied] = useState(false);
  const lines = sql.split("\n");

  const handleCopy = async () => {
    await navigator.clipboard.writeText(sql);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className={`min-w-0 overflow-hidden rounded-xl border ${readOnly ? "border-emerald-200" : "border-amber-300"}`}>
      <div className={`flex items-center justify-between px-4 py-2.5 ${readOnly ? "bg-emerald-50" : "bg-amber-50"}`}>
        <div className={`flex items-center gap-2 text-sm font-medium ${readOnly ? "text-emerald-700" : "text-amber-700"}`}>
          {readOnly ? <ShieldCheck size={16} /> : <ShieldAlert size={16} />}
          {readOnly ? "Generated SQL (Read Only)" : "Generated SQL (Changes data)"}
        </div>
        <button
          onClick={handleCopy}
          className="flex items-center gap-1.5 rounded-md border border-slate-200 bg-surface px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
        >
          {copied ? <Check size={14} /> : <Copy size={14} />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>

      <pre className="keep-light bg-slate-900 px-4 py-4 text-sm leading-relaxed text-slate-100">
        <code className="font-mono">
          {lines.map((line, i) => (
            <div key={i} className="flex">
              <span className="mr-4 w-4 flex-shrink-0 select-none text-right text-slate-600">
                {i + 1}
              </span>
              <span className="min-w-0 whitespace-pre-wrap break-words [overflow-wrap:anywhere]">{line}</span>
            </div>
          ))}
        </code>
      </pre>
    </div>
  );
}
