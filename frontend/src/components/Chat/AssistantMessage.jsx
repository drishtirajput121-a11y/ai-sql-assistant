import { Sparkles } from "lucide-react";
import SQLBlock from "./SQLBlock";
import ValidationBadge from "./ValidationBadge";
import ResultsTable from "./ResultsTable";
import ResultsChart from "./ResultsChart";
import {
  chatThread,
  generatedSQL,
  validation,
  resultColumns,
  resultRows,
  chartData,
} from "../../data/mockData";

export default function AssistantMessage() {
  return (
    <div className="flex items-start gap-3">
      <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-brand-50">
        <Sparkles size={16} className="text-brand-600" />
      </span>

      <div className="flex-1 space-y-4">
        <p className="text-sm leading-relaxed text-slate-700">
          {chatThread.assistantIntro}
        </p>

        <SQLBlock sql={generatedSQL} />
        <ValidationBadge message={validation.message} />
        <ResultsTable columns={resultColumns} rows={resultRows} />
        <ResultsChart
          title="Top 5 Customers by Total Order Amount"
          data={chartData}
        />
      </div>
    </div>
  );
}
