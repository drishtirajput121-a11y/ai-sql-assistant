import {
  BarChart, Bar,
  LineChart, Line,
  XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
} from "recharts";
import { Sparkles } from "lucide-react";
import { useSettings } from "../../context/SettingsContext";

// Recharts takes plain color strings (not Tailwind classes), so the chart reads the theme itself.
const PALETTE = {
  light: { grid: "#f1f5f9", axis: "#e2e8f0", tick: "#64748b", tipBg: "#ffffff", tipBorder: "#e2e8f0", tipText: "#334155", series: "#4f6ef7" },
  dark: { grid: "#1e293b", axis: "#334155", tick: "#94a3b8", tipBg: "#111a2d", tipBorder: "#2a3850", tipText: "#e2e8f0", series: "#7b93fa" },
};

// chartType: "bar" | "line"  ("table" never reaches this component)
export default function ResultsChart({ title, data, chartType, xKey, yKey }) {
  const { settings } = useSettings();
  const c = PALETTE[settings.theme === "dark" ? "dark" : "light"];

  const margin = { top: 8, right: 8, left: 0, bottom: 0 };
  const xAxis = <XAxis dataKey={xKey} tick={{ fontSize: 12, fill: c.tick }} axisLine={{ stroke: c.axis }} tickLine={false} />;
  const yAxis = <YAxis tick={{ fontSize: 12, fill: c.tick }} axisLine={false} tickLine={false} />;
  const grid = <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={c.grid} />;
  const tooltip = (
    <Tooltip
      contentStyle={{ borderRadius: 8, backgroundColor: c.tipBg, borderColor: c.tipBorder, color: c.tipText }}
      labelStyle={{ color: c.tipText }}
      itemStyle={{ color: c.tipText }}
      cursor={{ fill: settings.theme === "dark" ? "rgba(148,163,184,0.08)" : "rgba(100,116,139,0.08)" }}
    />
  );

  return (
    <div className="rounded-xl border border-slate-200 p-4">
      <div className="mb-4 flex items-center gap-2 text-sm font-medium text-slate-700">
        <Sparkles size={16} className="text-brand-600" />
        {title}
      </div>

      <div className="h-72 w-full">
        <ResponsiveContainer width="100%" height="100%">
          {chartType === "line" ? (
            <LineChart data={data} margin={margin}>
              {grid}{xAxis}{yAxis}{tooltip}
              <Line type="monotone" dataKey={yKey} stroke={c.series} strokeWidth={2} dot={{ r: 3, fill: c.series }} />
            </LineChart>
          ) : (
            <BarChart data={data} margin={margin}>
              {grid}{xAxis}{yAxis}{tooltip}
              <Bar dataKey={yKey} fill={c.series} radius={[4, 4, 0, 0]} />
            </BarChart>
          )}
        </ResponsiveContainer>
      </div>
    </div>
  );
}
