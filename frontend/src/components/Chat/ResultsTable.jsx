import { useState } from "react";
import { Table2, Download, Check } from "lucide-react";
import { buildCsv, csvFilename, downloadCsv } from "../../utils/csv";

const MONEY_LIKE = /price|amount|total|revenue|cost|sales|balance|spent|fee|discount|salary/i;

// 5 -> "5" (not "5.00"), order_id 1000 -> "1000" and year 2026 -> "2026" (no thousands separators),
// 1234 -> "1,234", 599 in a price column -> "599.00", 12.5 -> "12.50".
function formatCell(column, value) {
  if (typeof value !== "number") return value === null || value === undefined ? "" : String(value);
  if (/(^|_)(id|year|zip|postal|code)$/i.test(column)) return String(value); // identifiers: no separators
  if (MONEY_LIKE.test(column) || !Number.isInteger(value)) {
    return value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  return value.toLocaleString();
}

// `question` is only used to name the downloaded file.
export default function ResultsTable({ columns, rows, question }) {
  const [done, setDone] = useState(false);

  // Exports exactly the rows on screen (already capped by Settings -> Maximum Rows Returned).
  const handleDownload = () => {
    downloadCsv(csvFilename(question), buildCsv(columns, rows));
    setDone(true);
    setTimeout(() => setDone(false), 1800);
  };

  return (
    <div className="min-w-0 overflow-hidden rounded-xl border border-slate-200">
      <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-2.5">
        <div className="flex items-center gap-2 text-sm font-medium text-slate-700">
          <Table2 size={16} className="text-brand-600" />
          Query Results
        </div>
        <button
          onClick={handleDownload}
          disabled={rows.length === 0}
          title={`Download the ${rows.length} row${rows.length === 1 ? "" : "s"} shown as a CSV file`}
          className="flex items-center gap-1.5 rounded-md border border-slate-200 bg-surface px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {done ? <Check size={14} className="text-emerald-500" /> : <Download size={14} />}
          {done ? "Downloaded" : "Download CSV"}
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
