import { Sparkles, CheckCircle2 } from "lucide-react";
import SQLBlock from "./SQLBlock";
import ValidationBadge from "./ValidationBadge";
import ResultsTable from "./ResultsTable";
import ResultsChart from "./ResultsChart";

function chartTitle(chart) {
  if (chart.x_key && chart.y_key) return `${chart.y_key} by ${chart.x_key}`;
  return "Query results";
}

// data = the raw JSON response from POST /api/query on the backend
export default function AssistantMessage({ data }) {
  const { intro, sql, validation, columns, rows, chart, explanation, rows_affected } = data;
  const wasWrite = rows_affected != null; // a confirmed INSERT/UPDATE/DELETE just ran
  const hasSql = Boolean(sql && sql.trim().length > 0);
  const showResults = validation.passed && rows && rows.length > 0;
  const showChart = showResults && chart && chart.chart_type !== "table";

  return (
    <div className="flex items-start gap-3">
      <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-brand-50">
        <Sparkles size={16} className="text-brand-600" />
      </span>

      <div className="flex-1 space-y-4">
        <p className="text-sm leading-relaxed text-slate-700">{intro}</p>

        {hasSql && <SQLBlock sql={sql} readOnly={!wasWrite} />}
        {hasSql && <ValidationBadge passed={validation.passed} message={validation.message} />}

        {wasWrite && (
          <div className="flex items-start gap-2 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
            <CheckCircle2 size={16} className="mt-0.5 flex-shrink-0 text-emerald-600" />
            <p>
              <span className="font-medium">Change applied.</span>{" "}
              {rows_affected} row{rows_affected === 1 ? "" : "s"} affected.
            </p>
          </div>
        )}

        {showResults && (
          <>
            <ResultsTable columns={columns} rows={rows} />
            {showChart && (
              <ResultsChart
                title={chartTitle(chart)}
                data={rows}
                chartType={chart.chart_type}
                xKey={chart.x_key}
                yKey={chart.y_key}
              />
            )}
          </>
        )}

        {!showResults && explanation && (
          <p className="text-sm text-slate-500">{explanation}</p>
        )}
      </div>
    </div>
  );
}
