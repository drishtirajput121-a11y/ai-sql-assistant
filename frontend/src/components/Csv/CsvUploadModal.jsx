import { useState, useRef, useEffect, useCallback } from "react";
import { Upload, X, FileText, AlertTriangle, CheckCircle, EyeOff, Eye, ShieldCheck, Check, Trash2, Sparkles, Database, Filter, LayoutList, Key, Link2 } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { uploadCsv, updateSensitiveColumns, fetchCsvUploads, deleteCsvUpload } from "../../services/api";

export default function CsvUploadModal({ onClose, onSuccess, workspaceId = null }) {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState("upload"); // "upload" | "stored"
  const [dragging, setDragging] = useState(false);
  const [file, setFile] = useState(null);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [removeNulls, setRemoveNulls] = useState(true);
  const [removeDuplicates, setRemoveDuplicates] = useState(true);
  const [hiddenColumns, setHiddenColumns] = useState(new Set());
  const [savingHidden, setSavingHidden] = useState(false);
  const [savedHidden, setSavedHidden] = useState(false);
  const [storedFiles, setStoredFiles] = useState([]);
  const [loadingStored, setLoadingStored] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const inputRef = useRef();

  const loadStored = useCallback(async () => {
    setLoadingStored(true);
    try {
      const data = await fetchCsvUploads(workspaceId);
      setStoredFiles(data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingStored(false);
    }
  }, [workspaceId]);

  useEffect(() => {
    loadStored();
  }, [loadStored]);

  const handleFile = (f) => {
    if (!f) return;
    if (!f.name.endsWith(".csv")) {
      setError("Please select a valid .csv file.");
      return;
    }
    setFile(f);
    setError("");
    setResult(null);
    setHiddenColumns(new Set());
  };

  const handleUpload = async () => {
    if (!file) return;
    setLoading(true);
    setError("");
    try {
      const data = await uploadCsv(file, workspaceId, removeNulls, removeDuplicates);
      setResult(data);
      setHiddenColumns(new Set(data.sensitive_columns || []));
      loadStored();
      // Keep modal open so the user can review cleaning stats and configure column masking!
    } catch (e) {
      setError(e.message || "Upload failed.");
    } finally {
      setLoading(false);
    }
  };

  const toggleColumnVisibility = (colName) => {
    setHiddenColumns((prev) => {
      const next = new Set(prev);
      if (next.has(colName)) {
        next.delete(colName);
      } else {
        next.add(colName);
      }
      return next;
    });
  };

  const handleSaveVisibility = async () => {
    if (!result?.id) return;
    setSavingHidden(true);
    try {
      const list = Array.from(hiddenColumns);
      await updateSensitiveColumns(result.id, list);
      setSavedHidden(true);
      setTimeout(() => setSavedHidden(false), 2500);
    } catch (err) {
      alert(err.message || "Failed to save column visibility preferences");
    } finally {
      setSavingHidden(false);
    }
  };

  const handleFinish = async (targetRoute = null) => {
    if (result?.id) {
      try {
        const list = Array.from(hiddenColumns);
        await updateSensitiveColumns(result.id, list);
      } catch (err) {
        console.error("Auto-saving column visibility error:", err);
      }
    }
    if (onSuccess) onSuccess(result);
    onClose();
    if (targetRoute) {
      navigate(targetRoute);
    }
  };

  const handleDeleteFile = async (uploadId) => {
    if (!confirm("Are you sure you want to permanently delete this file and remove its table from the system database?")) return;
    setDeletingId(uploadId);
    try {
      await deleteCsvUpload(uploadId);
      if (result?.id === uploadId) {
        setResult(null);
        setFile(null);
      }
      loadStored();
      if (onSuccess) onSuccess(null);
    } catch (err) {
      alert(err.message || "Failed to delete file");
    } finally {
      setDeletingId(null);
    }
  };

  const handleStartQuerying = async (tableName) => {
    await handleFinish("/new-query");
  };

  const typeColor = (t) => {
    if (t === "integer" || t === "real") return "text-blue-600 bg-blue-50";
    if (t === "boolean") return "text-purple-600 bg-purple-50";
    return "text-slate-600 bg-slate-100";
  };

  const isLimitReached = storedFiles.length >= 5 && !storedFiles.some((f) => f.filename.toLowerCase() === file?.name?.toLowerCase());

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="relative w-full max-w-3xl rounded-2xl bg-surface p-6 shadow-xl max-h-[90vh] overflow-y-auto">
        <button
          onClick={onClose}
          className="absolute right-4 top-4 rounded-full p-1.5 text-slate-400 hover:bg-slate-100"
        >
          <X size={18} />
        </button>

        {/* Header with Navigation Tabs */}
        <div className="mb-4">
          <h2 className="text-lg font-semibold text-slate-800">CSV Data Management</h2>
          <p className="text-xs text-slate-500">
            Upload up to 5 CSV files into the system to explore schemas, detect Primary Keys, and link Foreign Keys.
          </p>

          <div className="mt-3 flex gap-1 rounded-xl bg-slate-100 p-1">
            <button
              onClick={() => setActiveTab("upload")}
              className={`flex-1 rounded-lg py-1.5 text-xs font-semibold transition-colors ${activeTab === "upload" ? "bg-white text-slate-800 shadow-sm" : "text-slate-500 hover:text-slate-700"
                }`}
            >
              Upload & Clean File
            </button>
            <button
              onClick={() => setActiveTab("stored")}
              className={`flex-1 rounded-lg py-1.5 text-xs font-semibold transition-colors ${activeTab === "stored" ? "bg-white text-slate-800 shadow-sm" : "text-slate-500 hover:text-slate-700"
                }`}
            >
              Stored Files in System ({storedFiles.length}/5)
            </button>
          </div>
        </div>

        {activeTab === "stored" && (
          <div className="space-y-3">
            {loadingStored ? (
              <p className="py-8 text-center text-xs text-slate-400">Loading stored files…</p>
            ) : storedFiles.length === 0 ? (
              <div className="py-12 text-center text-slate-400">
                <Database size={32} className="mx-auto mb-2 text-slate-300" />
                <p className="text-sm font-medium text-slate-600">No CSV files stored yet</p>
                <p className="text-xs text-slate-400 mt-1">Upload up to 5 CSV files to store and cross-reference them.</p>
                <button
                  onClick={() => setActiveTab("upload")}
                  className="mt-3 rounded-lg bg-brand-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-brand-700"
                >
                  Upload File Now
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                {storedFiles.map((f) => (
                  <div key={f.id} className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm">
                    <div className="flex items-center gap-3">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-indigo-500 text-white">
                        <FileText size={18} />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <p className="text-sm font-semibold text-slate-800">{f.filename}</p>
                          <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600">
                            {f.table_name}
                          </code>
                        </div>
                        <p className="text-xs text-slate-400 mt-0.5">
                          {f.row_count} rows stored · Uploaded {new Date(f.created_at).toLocaleDateString()}
                          {workspaceId && f.uploaded_by && ` · by ${f.is_mine ? "you" : f.uploaded_by}`}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => handleStartQuerying(f.table_name)}
                        className="flex items-center gap-1 rounded-lg border border-brand-300 bg-brand-50 px-3 py-1.5 text-xs font-semibold text-brand-700 hover:bg-brand-100"
                      >
                        <Sparkles size={13} /> Query in Chat
                      </button>
                      {f.is_mine !== false && (
                        <button
                          onClick={() => handleDeleteFile(f.id)}
                          disabled={deletingId === f.id}
                          title="Delete from system"
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-500 disabled:opacity-50"
                        >
                          <Trash2 size={15} />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === "upload" && !result && (
          <>
            {isLimitReached && (
              <div className="mb-3 flex items-center justify-between rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
                <span className="flex items-center gap-1.5 font-medium">
                  <AlertTriangle size={15} className="text-amber-600 shrink-0" />
                  Maximum 5 files limit reached. Delete an existing file to upload a new one.
                </span>
                <button
                  type="button"
                  onClick={() => setActiveTab("stored")}
                  className="font-semibold text-amber-900 underline hover:no-underline shrink-0"
                >
                  Manage Stored Files ({storedFiles.length}/5)
                </button>
              </div>
            )}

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
              className={`flex cursor-pointer flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed p-8 transition-colors ${dragging ? "border-brand-500 bg-brand-50" : "border-slate-300 hover:border-brand-400 hover:bg-slate-50"
                }`}
            >
              <Upload size={32} className="text-slate-400" />
              <p className="text-sm font-medium text-slate-700">
                {file ? file.name : "Drag & drop a CSV file here, or click to browse"}
              </p>
              {file ? (
                <span className="flex items-center gap-1 text-xs text-brand-600 font-semibold">
                  <FileText size={13} /> {(file.size / 1024).toFixed(1)} KB
                </span>
              ) : (
                <p className="text-xs text-slate-400">Accepts standard .csv files up to 10 MB (up to 5 files)</p>
              )}
              <input
                ref={inputRef}
                type="file"
                accept=".csv"
                className="hidden"
                onChange={(e) => handleFile(e.target.files[0])}
              />
            </div>

            {/* Cleaning Options */}
            <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 space-y-2">
              <p className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                <Filter size={13} className="text-brand-600" /> Automated Data Cleaning Options
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                <label className="flex items-center gap-2 cursor-pointer p-1 rounded hover:bg-white/60">
                  <input
                    type="checkbox"
                    checked={removeNulls}
                    onChange={(e) => setRemoveNulls(e.target.checked)}
                    className="rounded text-brand-600 focus:ring-brand-500"
                  />
                  <div>
                    <p className="font-medium text-slate-800">Remove NULL values</p>
                    <p className="text-[11px] text-slate-400">Drops rows that contain missing or empty values</p>
                  </div>
                </label>
                <label className="flex items-center gap-2 cursor-pointer p-1 rounded hover:bg-white/60">
                  <input
                    type="checkbox"
                    checked={removeDuplicates}
                    onChange={(e) => setRemoveDuplicates(e.target.checked)}
                    className="rounded text-brand-600 focus:ring-brand-500"
                  />
                  <div>
                    <p className="font-medium text-slate-800">Remove duplicate rows</p>
                    <p className="text-[11px] text-slate-400">Retains only unique rows in the stored dataset</p>
                  </div>
                </label>
              </div>
            </div>

            {error && (
              <p className="mt-3 flex items-center gap-1.5 text-xs text-red-600">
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
                disabled={!file || loading || isLimitReached}
                className="rounded-lg bg-brand-600 px-5 py-2 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
              >
                {loading ? "Cleaning & Storing Data…" : "Upload & Store in System"}
              </button>
            </div>
          </>
        )}

        {activeTab === "upload" && result && (
          <div className="space-y-4">
            {/* Success Banner with Query & Delete Actions */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-emerald-300 bg-emerald-50/70 p-4">
              <div className="flex items-start gap-2.5">
                <CheckCircle size={20} className="mt-0.5 shrink-0 text-emerald-600" />
                <div>
                  <h3 className="text-sm font-semibold text-emerald-950">
                    Data Stored in System as Table <code className="rounded bg-emerald-200/60 px-1 py-0.5 font-mono text-xs">{result.table_name}</code>
                  </h3>
                  <p className="text-xs text-emerald-800 mt-0.5">
                    {result.row_count} clean rows ready for natural-language queries.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  onClick={() => handleStartQuerying(result.table_name)}
                  className="flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-emerald-800"
                >
                  <Sparkles size={14} /> Query with AI
                </button>
                <button
                  onClick={() => handleDeleteFile(result.id)}
                  className="flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50"
                >
                  <Trash2 size={13} /> Delete File
                </button>
              </div>
            </div>

            {/* Cleaning Statistics Grid */}
            <div className="grid grid-cols-4 gap-2 text-center text-xs">
              <div className="rounded-xl border border-slate-200 bg-white p-2.5">
                <p className="text-lg font-bold text-slate-800">{result.original_rows || result.row_count}</p>
                <p className="text-[11px] text-slate-400">Original Rows</p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-2.5">
                <p className="text-lg font-bold text-brand-600">{result.row_count}</p>
                <p className="text-[11px] text-slate-400">Clean Stored Rows</p>
              </div>
              <div className={`rounded-xl border p-2.5 ${result.null_rows_removed > 0 ? "border-amber-200 bg-amber-50/50" : "border-slate-200 bg-white"}`}>
                <p className="text-lg font-bold text-amber-700">{result.null_rows_removed || 0}</p>
                <p className="text-[11px] text-slate-400">NULL Rows Removed</p>
              </div>
              <div className={`rounded-xl border p-2.5 ${result.duplicates_removed > 0 ? "border-amber-200 bg-amber-50/50" : "border-slate-200 bg-white"}`}>
                <p className="text-lg font-bold text-amber-700">{result.duplicates_removed || 0}</p>
                <p className="text-[11px] text-slate-400">Duplicates Removed</p>
              </div>
            </div>

            {/* Admin Column Hiding Banner */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50/70 p-3.5 text-xs text-amber-900">
              <div className="flex items-start gap-2.5">
                <ShieldCheck size={18} className="mt-0.5 shrink-0 text-amber-700" />
                <div>
                  <p className="font-semibold text-amber-950">
                    Admin Visibility Control ({hiddenColumns.size} column{hiddenColumns.size !== 1 ? "s" : ""} masked)
                  </p>
                  <p className="mt-0.5 text-amber-800">
                    Click any column below to mark or unmark it as hidden. Hidden columns will be masked as <code className="rounded bg-amber-200/60 px-1 py-0.5 font-mono text-[10px]">*** hidden ***</code> in results.
                  </p>
                </div>
              </div>
              <button
                onClick={handleSaveVisibility}
                disabled={savingHidden}
                className="shrink-0 flex items-center justify-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 font-semibold text-white shadow-sm hover:bg-amber-700 disabled:opacity-50"
              >
                {savedHidden ? <Check size={13} /> : <ShieldCheck size={13} />}
                {savingHidden ? "Saving…" : savedHidden ? "Saved!" : "Save Visibility"}
              </button>
            </div>

            {/* Column analysis with Admin visibility toggles */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-700">Column Analysis & Masking Configuration</h3>
                <span className="text-[11px] text-slate-400">Click button to toggle visibility</span>
              </div>
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50">
                    <tr>
                      <th className="px-3 py-2 text-left font-medium text-slate-600">Column Name</th>
                      <th className="px-3 py-2 text-left font-medium text-slate-600">Type</th>
                      <th className="px-3 py-2 text-left font-medium text-slate-600">NULLs</th>
                      <th className="px-3 py-2 text-left font-medium text-slate-600">NULL %</th>
                      <th className="px-3 py-2 text-left font-medium text-slate-600">Admin Visibility Setting</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.columns.map((col) => {
                      const isHidden = hiddenColumns.has(col.name);
                      return (
                        <tr key={col.name} className="border-t border-slate-100 hover:bg-slate-50/50">
                          <td className="px-3 py-2.5 font-medium text-slate-700">
                              <span className="inline-flex items-center gap-1.5 flex-wrap">
                                <span className={(col.is_primary_key || col.tag === "PK") ? "font-bold text-slate-900" : ""}>{col.name}</span>
                                {(col.is_primary_key || col.tag === "PK") && (
                                  <span className="inline-flex items-center gap-0.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                                    <Key size={10} /> PK
                                  </span>
                                )}
                                {col.is_unique && !col.is_primary_key && col.tag !== "PK" && (
                                  <span className="rounded bg-purple-100 px-1.5 py-0.5 text-[10px] font-bold text-purple-700">
                                    UNIQUE
                                  </span>
                                )}
                                {(col.is_foreign_key || col.tag === "FK") && (
                                  <span className="inline-flex items-center gap-0.5 rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-bold text-blue-700">
                                    <Link2 size={10} /> FK
                                  </span>
                                )}
                                {isHidden && (
                                  <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700">
                                    Masked
                                  </span>
                                )}
                              </span>
                          </td>
                          <td className="px-3 py-2.5">
                            <span className={`rounded px-1.5 py-0.5 text-xs font-mono ${typeColor(col.detected_type)}`}>
                              {col.detected_type}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-slate-500">{col.null_count}</td>
                          <td className="px-3 py-2.5">
                            <span className={col.null_pct > 20 ? "text-red-600 font-semibold" : "text-slate-500"}>
                              {col.null_pct}%
                            </span>
                          </td>
                          <td className="px-3 py-2.5">
                            <button
                              type="button"
                              onClick={() => toggleColumnVisibility(col.name)}
                              className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-all ${isHidden
                                  ? "border-amber-300 bg-amber-50 text-amber-700 hover:bg-amber-100"
                                  : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50"
                                }`}
                            >
                              {isHidden ? <EyeOff size={13} className="text-amber-600" /> : <Eye size={13} className="text-slate-400" />}
                              {isHidden ? "Hidden (Masked in Results)" : "Visible (Shown in Results)"}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Live Data Preview */}
            {result.columns.length > 0 && (
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-slate-700">Live Result Preview (Stored clean data)</h3>
                  <span className="text-[11px] text-slate-400">Updates live when toggling column visibility above</span>
                </div>
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50">
                      <tr>
                        {result.columns.map((c) => {
                          const isHidden = hiddenColumns.has(c.name);
                          return (
                            <th key={c.name} className={`px-3 py-2 text-left font-medium ${isHidden ? "text-amber-700 bg-amber-50/50" : "text-slate-600"}`}>
                              {c.name} {isHidden && "🔒"}
                            </th>
                          );
                        })}
                      </tr>
                    </thead>
                    <tbody>
                      {(result.raw_sample_rows || result.sample_rows).map((row, i) => (
                        <tr key={i} className="border-t border-slate-100">
                          {result.columns.map((c) => {
                            const isHidden = hiddenColumns.has(c.name);
                            const val = row[c.name];
                            return (
                              <td key={c.name} className={`px-3 py-2 ${isHidden ? "bg-amber-50/20" : ""}`}>
                                {isHidden ? (
                                  <span className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-[11px] italic text-amber-800">
                                    *** hidden ***
                                  </span>
                                ) : val === null || val === "" ? (
                                  <span className="italic text-red-400">NULL</span>
                                ) : (
                                  <span className="text-slate-700">{String(val)}</span>
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <div className="flex justify-between pt-2 gap-2">
              <button
                onClick={() => { setResult(null); setFile(null); setHiddenColumns(new Set()); }}
                className="rounded-lg px-4 py-2 text-sm text-slate-600 hover:bg-slate-100"
              >
                Upload Another File
              </button>
              <div className="flex gap-2">
                <button
                  onClick={() => handleFinish("/database-schema")}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500 bg-emerald-50 px-4 py-2 text-sm font-semibold text-emerald-700 hover:bg-emerald-100"
                >
                  <LayoutList size={15} />
                  View Schema
                </button>
                <button
                  onClick={() => handleFinish()}
                  className="rounded-lg bg-brand-600 px-5 py-2 text-sm font-medium text-white hover:bg-brand-700"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
