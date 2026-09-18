import { useState } from "react";
import { ShieldCheck, Copy, Check } from "lucide-react";

export default function SQLBlock({ sql }) {
  const [copied, setCopied] = useState(false);
  const lines = sql.split("\n");

  const handleCopy = async () => {
    await navigator.clipboard.writeText(sql);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="overflow-hidden rounded-xl border border-emerald-200">
      <div className="flex items-center justify-between bg-emerald-50 px-4 py-2.5">
        <div className="flex items-center gap-2 text-sm font-medium text-emerald-700">
          <ShieldCheck size={16} />
          Generated SQL (Read Only)
        </div>
        <button
          onClick={handleCopy}
          className="flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
        >
          {copied ? <Check size={14} /> : <Copy size={14} />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>

      <pre className="overflow-x-auto bg-slate-900 px-4 py-4 text-sm leading-relaxed text-slate-100">
        <code className="font-mono">
          {lines.map((line, i) => (
            <div key={i} className="flex">
              <span className="mr-4 w-4 flex-shrink-0 select-none text-right text-slate-600">
                {i + 1}
              </span>
              <span>{line}</span>
            </div>
          ))}
        </code>
      </pre>
    </div>
  );
}
