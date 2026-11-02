import { Table2, Download } from "lucide-react";

const MONEY_HINTS = ["price", "amount", "total", "revenue", "cost", "salary", "balance", "spent", "sales", "fee"];

/**
 * ids stay plain (5, not 5.00); money columns always show 2 decimals (599.00);
 * other whole numbers have no decimals; everything else keeps up to 2.
 */
function formatCell(column, value) {
  if (typeof value !== "number") return value;
  const name = column.toLowerCase();
  if (name === "id" || name.endsWith("_id")) return String(value);
  if (MONEY_HINTS.some((h) => name.includes(h))) {
    return value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  return value.toLocaleString(undefined, { maximumFractionDigits: 2 });
}

export default function ResultsTable({ columns, rows }) {
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200">
      <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-2.5">
        <div className="flex items-center gap-2 text-sm font-medium text-slate-700">
          <Table2 size={16} className="text-brand-600" />
          Query Results
        </div>
        <button className="flex items-center gap-1.5 rounded-md border border-slate-200 bg-surface px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50">
          <Download size={14} />
          Download CSV
        </button>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="bg-slate-50 text-slate-500">
              {columns.map((col) => (
                <th key={col} className="px-4 py-2 font-medium">
                  {col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={i} className="border-t border-slate-100">
                {columns.map((col) => (
                  <td key={col} className="px-4 py-2.5 text-slate-700">
                    {formatCell(col, row[col])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
