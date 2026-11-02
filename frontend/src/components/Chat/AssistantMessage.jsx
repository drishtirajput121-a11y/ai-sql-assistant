import { useState } from "react";
import { Sparkles, CheckCircle2, BarChart3, LineChart, Table2, Code2 } from "lucide-react";
import SQLBlock from "./SQLBlock";
import ValidationBadge from "./ValidationBadge";
import ResultsTable from "./ResultsTable";
import ResultsChart from "./ResultsChart";
import { useSettings } from "../../context/SettingsContext";

// The only three views: the table is always shown; Bar / Line add a chart under it.
const VIEWS = [
  { value: "bar", label: "Bar", icon: BarChart3 },
  { value: "line", label: "Line", icon: LineChart },
  { value: "table", label: "Table only", icon: Table2 },
];

function chartTitle(chart) {
  if (chart.x_key && chart.y_key) return `${chart.y_key} by ${chart.x_key}`;
  return "Query results";
}

// data = the raw JSON response from POST /api/query on the backend
export default function AssistantMessage({ data, question }) {
  const { intro, sql, validation, columns, rows, chart, explanation, rows_affected, breakdown } = data;
  const { settings } = useSettings();
  const wasWrite = rows_affected != null; // a confirmed INSERT/UPDATE/DELETE just ran
  const hasSql = Boolean(sql && sql.trim().length > 0);
  const showResults = validation.passed && rows && rows.length > 0;

  // Starts as the user's default chart type (Settings); the switcher below changes it for this result only.
  const [view, setView] = useState(chart?.chart_type || "table");
  // Show / hide the SQL: starts from Settings -> "Show generated SQL by default". Changes that were made
  // to data are always shown so the user can see exactly what ran.
  const [sqlOpen, setSqlOpen] = useState(settings.show_sql_by_default);
  const chartable = Boolean(chart?.x_key && chart?.y_key);
  const showChart = showResults && chartable && view !== "table";

  return (
    <div className="flex items-start gap-3">
      <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-brand-50">
        <Sparkles size={16} className="text-brand-600" />
      </span>

      {/* min-w-0: lets this column shrink to the available width. Without it, one long line
          (e.g. SQL) stretches the whole center area and squeezes the right panel. */}
      <div className="min-w-0 flex-1 space-y-4">
        <p className="break-words text-sm leading-relaxed text-slate-700">{intro}</p>

        {hasSql &&
          (sqlOpen || wasWrite ? (
            <SQLBlock sql={sql} readOnly={!wasWrite} />
          ) : (
            <button
              onClick={() => setSqlOpen(true)}
              className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50"
            >
              <Code2 size={14} /> Show generated SQL
            </button>
          ))}
        {hasSql && <ValidationBadge passed={validation.passed} message={validation.message} />}

        {wasWrite && (
          <div className="flex items-start gap-2 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
            <CheckCircle2 size={16} className="mt-0.5 flex-shrink-0 text-emerald-600" />
            <p>
              <span className="font-medium">Change applied.</span>{" "}
              {rows_affected} row{rows_affected === 1 ? "" : "s"} affected.
              {breakdown?.length > 0 && (
                <span className="mt-1 block text-xs text-emerald-700">
                  {breakdown.map((b) => `${b.table}: ${b.rows}`).join("  ·  ")}
                </span>
              )}
            </p>
          </div>
        )}

        {showResults && (
          <>
            <ResultsTable columns={columns} rows={rows} question={question} />

            {chartable && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-slate-400">View</span>
                <div className="flex gap-1 rounded-xl bg-slate-100 p-1">
                  {VIEWS.map(({ value, label, icon: Icon }) => (
                    <button
                      key={value}
                      onClick={() => setView(value)}
                      className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                        view === value
                          ? "bg-surface text-brand-600 shadow-sm"
                          : "text-slate-500 hover:text-slate-700"
                      }`}
                    >
                      <Icon size={13} /> {label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {showChart && (
              <ResultsChart
                title={chartTitle(chart)}
                data={rows}
                chartType={view}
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
