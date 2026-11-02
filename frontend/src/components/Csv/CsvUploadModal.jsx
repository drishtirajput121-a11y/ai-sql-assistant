import { useState, useRef } from "react";
import { Upload, X, FileText, AlertTriangle, CheckCircle, EyeOff } from "lucide-react";
import { uploadCsv } from "../../services/api";

export default function CsvUploadModal({ onClose, onSuccess }) {
  const [dragging, setDragging] = useState(false);
  const [file, setFile] = useState(null);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const inputRef = useRef();

  const handleFile = (f) => {
    if (!f) return;
    if (!f.name.endsWith(".csv")) {
      setError("Please select a .csv file.");
      return;
    }
    setFile(f);
    setError("");
    setResult(null);
  };

  const handleUpload = async () => {
    if (!file) return;
    setLoading(true);
    setError("");
    try {
      const data = await uploadCsv(file);
      setResult(data);
      if (onSuccess) onSuccess(data);
    } catch (e) {
      setError(e.message || "Upload failed.");
    } finally {
      setLoading(false);
    }
  };

  const typeColor = (t) => {
    if (t === "integer" || t === "real") return "text-blue-600 bg-blue-50";
    if (t === "boolean") return "text-purple-600 bg-purple-50";
    return "text-slate-600 bg-slate-100";
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="relative w-full max-w-2xl rounded-2xl bg-surface p-6 shadow-xl max-h-[90vh] overflow-y-auto">
        <button
          onClick={onClose}
          className="absolute right-4 top-4 rounded-full p-1.5 text-slate-400 hover:bg-slate-100"
        >
          <X size={18} />
        </button>

        <h2 className="mb-1 text-lg font-semibold text-slate-800">Upload CSV File</h2>
        <p className="mb-5 text-sm text-slate-500">
          Upload a CSV to analyze its structure — null values, data types, duplicates and sensitive columns are detected automatically.
        </p>

        {!result && (
          <>
            {/* Drop zone */}
            <div
              onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                handleFile(e.dataTransfer.files[0]);
              }}
              onClick={() => inputRef.current?.click()}
              className={`flex cursor-pointer flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed p-10 transition-colors ${
                dragging ? "border-brand-500 bg-brand-50" : "border-slate-300 hover:border-brand-400 hover:bg-slate-50"
              }`}
            >
              <Upload size={32} className="text-slate-400" />
              <p className="text-sm text-slate-600">
                {file ? file.name : "Drag & drop a CSV file here, or click to browse"}
              </p>
              {file && (
                <span className="flex items-center gap-1 text-xs text-brand-600">
                  <FileText size={13} /> {(file.size / 1024).toFixed(1)} KB
                </span>
              )}
              <input
                ref={inputRef}
                type="file"
                accept=".csv"
                className="hidden"
                onChange={(e) => handleFile(e.target.files[0])}
              />
            </div>

            {error && (
              <p className="mt-3 flex items-center gap-1.5 text-sm text-red-600">
                <AlertTriangle size={14} /> {error}
              </p>
            )}

            <div className="mt-4 flex justify-end gap-2">
              <button
                onClick={onClose}
                className="rounded-lg px-4 py-2 text-sm text-slate-600 hover:bg-slate-100"
              >
                Cancel
              </button>
              <button
                onClick={handleUpload}
                disabled={!file || loading}
                className="rounded-lg bg-brand-600 px-5 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50"
              >
                {loading ? "Processing…" : "Upload & Analyze"}
              </button>
            </div>
          </>
        )}

        {result && (
          <div className="space-y-4">
            {/* Summary */}
            <div className="grid grid-cols-3 gap-3">
              {[
                { label: "Rows", value: result.row_count },
                { label: "Duplicates", value: result.duplicate_count, warn: result.duplicate_count > 0 },
                { label: "Columns", value: result.columns.length },
              ].map((s) => (
                <div key={s.label} className={`rounded-xl border p-3 text-center ${s.warn ? "border-amber-300 bg-amber-50" : "border-slate-200"}`}>
                  <p className="text-2xl font-bold text-slate-800">{s.value}</p>
                  <p className="text-xs text-slate-500">{s.label}</p>
                </div>
              ))}
            </div>

            {/* Sensitive cols warning */}
            {result.sensitive_columns.length > 0 && (
              <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800">
                <EyeOff size={16} className="mt-0.5 shrink-0" />
                <span>
                  <strong>Sensitive columns detected & hidden from preview:</strong>{" "}
                  {result.sensitive_columns.join(", ")}
                </span>
              </div>
            )}

            {/* Column analysis */}
            <div>
              <h3 className="mb-2 text-sm font-semibold text-slate-700">Column Analysis</h3>
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50">
                    <tr>
                      {["Column", "Type", "NULLs", "NULL %", ""].map((h) => (
                        <th key={h} className="px-3 py-2 text-left font-medium text-slate-600">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {result.columns.map((col) => (
                      <tr key={col.name} className="border-t border-slate-100">
                        <td className="px-3 py-2 font-medium text-slate-700">
                          {col.name}
                          {col.is_sensitive && <EyeOff size={11} className="ml-1 inline text-amber-500" />}
                        </td>
                        <td className="px-3 py-2">
                          <span className={`rounded px-1.5 py-0.5 text-xs font-mono ${typeColor(col.detected_type)}`}>
                            {col.detected_type}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-slate-500">{col.null_count}</td>
                        <td className="px-3 py-2">
                          <span className={col.null_pct > 20 ? "text-red-600 font-semibold" : "text-slate-500"}>
                            {col.null_pct}%
                          </span>
                        </td>
                        <td className="px-3 py-2">
                          {col.null_count === 0 && <CheckCircle size={13} className="text-emerald-500" />}
                          {col.null_pct > 50 && <AlertTriangle size={13} className="text-red-500" />}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Sample rows */}
            {result.sample_rows.length > 0 && (
              <div>
                <h3 className="mb-2 text-sm font-semibold text-slate-700">Data Preview (first 5 rows)</h3>
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50">
                      <tr>
                        {result.columns.map((c) => (
                          <th key={c.name} className="px-3 py-2 text-left font-medium text-slate-600">
                            {c.name}{c.is_sensitive && " 🔒"}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {result.sample_rows.map((row, i) => (
                        <tr key={i} className="border-t border-slate-100">
                          {result.columns.map((c) => (
                            <td key={c.name} className={`px-3 py-2 ${c.is_sensitive ? "italic text-slate-400" : "text-slate-700"}`}>
                              {row[c.name] === null || row[c.name] === "" ? (
                                <span className="italic text-red-400">NULL</span>
                              ) : String(row[c.name])}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <div className="flex justify-between">
              <button
                onClick={() => { setResult(null); setFile(null); }}
                className="rounded-lg px-4 py-2 text-sm text-slate-600 hover:bg-slate-100"
              >
                Upload Another
              </button>
              <button
                onClick={onClose}
                className="rounded-lg bg-brand-600 px-5 py-2 text-sm font-medium text-white hover:bg-brand-700"
              >
                Done
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
