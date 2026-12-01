import { useState, useRef, useEffect, useCallback } from "react";
import {
  Upload,
  X,
  FileText,
  AlertTriangle,
  CheckCircle,
  EyeOff,
  Eye,
  ShieldCheck,
  Check,
  Trash2,
  Sparkles,
  Database,
  Filter,
  LayoutList,
  Key,
  Link2,
  Plus,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import {
  uploadCsv,
  updateSensitiveColumns,
  fetchCsvUploads,
  deleteCsvUpload,
} from "../../services/api";

export default function CsvUploadModal({ onClose, onSuccess, workspaceId = null }) {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState("upload"); // "upload" | "stored"
  const [dragging, setDragging] = useState(false);
  const [selectedFiles, setSelectedFiles] = useState([]); // Array of File objects (up to 5)
  const [loading, setLoading] = useState(false);
  const [batchResult, setBatchResult] = useState(null); // Backend response
  const [activeResultIdx, setActiveResultIdx] = useState(0); // Index into batchResult.results
  const [hiddenColsMap, setHiddenColsMap] = useState({}); // { [uploadId]: Set<string> }
  const [error, setError] = useState("");
  const [removeNulls, setRemoveNulls] = useState(true);
  const [removeDuplicates, setRemoveDuplicates] = useState(true);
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
      console.error("Failed to load stored CSV files:", err);
    } finally {
      setLoadingStored(false);
    }
  }, [workspaceId]);

  useEffect(() => {
    loadStored();
  }, [loadStored]);

  const maxAllowedNew = Math.max(0, 5 - storedFiles.length);

  // Add multiple files from file picker or drag-drop
  const handleFilesAdded = (incomingList) => {
    if (!incomingList || incomingList.length === 0) return;
    setError("");

    const validCsvs = [];
    let hasNonCsv = false;

    for (const f of incomingList) {
      if (f.name.toLowerCase().endsWith(".csv")) {
        validCsvs.push(f);
      } else {
        hasNonCsv = true;
      }
    }

    if (hasNonCsv) {
      setError("Some files were skipped: Only .csv files are supported.");
    }

    // Merge with currently selected files avoiding duplicate filenames
    setSelectedFiles((prev) => {
      const existingNames = new Set(prev.map((f) => f.name.toLowerCase()));
      const toAdd = [];
      for (const f of validCsvs) {
        if (!existingNames.has(f.name.toLowerCase())) {
          existingNames.add(f.name.toLowerCase());
          toAdd.push(f);
        }
      }

      const totalMerged = [...prev, ...toAdd];
      if (storedFiles.length + totalMerged.length > 5) {
        const allowedCount = Math.max(0, 5 - storedFiles.length);
        setError(`You can upload at most ${allowedCount} more file(s). Maximum 5 files total can be stored.`);
        return totalMerged.slice(0, allowedCount);
      }
      return totalMerged;
    });

    if (inputRef.current) {
      inputRef.current.value = "";
    }
  };

  const removeSelectedFile = (indexToRemove) => {
    setSelectedFiles((prev) => prev.filter((_, idx) => idx !== indexToRemove));
    setError("");
  };

  const clearAllSelected = () => {
    setSelectedFiles([]);
    setError("");
    if (inputRef.current) inputRef.current.value = "";
  };

  const handleUpload = async () => {
    if (selectedFiles.length === 0) return;
    setLoading(true);
    setError("");
    try {
      const data = await uploadCsv(selectedFiles, workspaceId, removeNulls, removeDuplicates);
      setBatchResult(data);

      // Initialize hidden columns map for all uploaded tables
      const resultsList = data.results || [data];
      const newMap = {};
      resultsList.forEach((item) => {
        newMap[item.id] = new Set(item.sensitive_columns || []);
      });
      setHiddenColsMap(newMap);
      setActiveResultIdx(0);

      loadStored();
      // Keep modal open so the user can review cleaning stats, PK/FK links, and configure column masking!
    } catch (e) {
      setError(e.message || "Upload failed.");
    } finally {
      setLoading(false);
    }
  };

  const currentResultList = batchResult ? batchResult.results || [batchResult] : [];
  const activeTable = currentResultList[activeResultIdx] || currentResultList[0] || null;

  const toggleColumnVisibility = (colName) => {
    if (!activeTable) return;
    const tableId = activeTable.id;
    setHiddenColsMap((prev) => {
      const curSet = new Set(prev[tableId] || []);
      if (curSet.has(colName)) {
        curSet.delete(colName);
      } else {
        curSet.add(colName);
      }
      return { ...prev, [tableId]: curSet };
    });
  };

  const handleSaveVisibility = async () => {
    if (!activeTable?.id) return;
    setSavingHidden(true);
    try {
      const list = Array.from(hiddenColsMap[activeTable.id] || []);
      await updateSensitiveColumns(activeTable.id, list);
      setSavedHidden(true);
      setTimeout(() => setSavedHidden(false), 2500);
    } catch (err) {
      alert(err.message || "Failed to save column visibility preferences");
    } finally {
      setSavingHidden(false);
    }
  };

  const handleFinish = async (targetRoute = null) => {
    // Auto-save any modified visibility preferences across all tables
    if (currentResultList.length > 0) {
      for (const item of currentResultList) {
        if (hiddenColsMap[item.id]) {
          try {
            await updateSensitiveColumns(item.id, Array.from(hiddenColsMap[item.id]));
          } catch (err) {
            console.error("Auto-saving column visibility error:", err);
          }
        }
      }
    }
    if (onSuccess) onSuccess(batchResult);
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
      if (batchResult) {
        const remaining = currentResultList.filter((r) => r.id !== uploadId);
        if (remaining.length === 0) {
          setBatchResult(null);
          setSelectedFiles([]);
        } else {
          setBatchResult({ ...batchResult, results: remaining });
          setActiveResultIdx(0);
        }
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

  const isLimitReached = storedFiles.length >= 5;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="relative w-full max-w-3xl rounded-2xl bg-surface p-6 shadow-xl max-h-[90vh] overflow-y-auto">
        <button
          onClick={onClose}
          className="absolute right-4 top-4 rounded-full p-1.5 text-slate-400 hover:bg-slate-100"
          title="Close modal"
        >
          <X size={18} />
        </button>

        {/* Header with Navigation Tabs */}
        <div className="mb-4">
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-semibold text-slate-800">CSV Data Management</h2>
            <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-semibold text-brand-700 border border-brand-200">
              Up to 5 Files
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Upload up to 5 CSV files into the system to explore schemas, detect Primary Keys, and link Foreign Keys across tables.
          </p>

          <div className="mt-3 flex gap-1 rounded-xl bg-slate-100 p-1">
            <button
              onClick={() => setActiveTab("upload")}
              className={`flex-1 rounded-lg py-1.5 text-xs font-semibold transition-colors ${
                activeTab === "upload"
                  ? "bg-surface text-slate-800 shadow-sm"
                  : "text-slate-500 hover:text-slate-700"
              }`}
            >
              Upload & Clean Files {selectedFiles.length > 0 && `(${selectedFiles.length} selected)`}
            </button>
            <button
              onClick={() => setActiveTab("stored")}
              className={`flex-1 rounded-lg py-1.5 text-xs font-semibold transition-colors ${
                activeTab === "stored"
                  ? "bg-surface text-slate-800 shadow-sm"
                  : "text-slate-500 hover:text-slate-700"
              }`}
            >
              Stored Files in System ({storedFiles.length}/5)
            </button>
          </div>
        </div>

        {/* Stored Files Tab */}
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
                  Upload Files Now
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                {storedFiles.map((f) => (
                  <div
                    key={f.id}
                    className="flex items-center justify-between rounded-xl border border-slate-200 bg-surface p-3.5 shadow-sm"
                  >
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

        {/* Upload & Clean Files Tab - Before Upload */}
        {activeTab === "upload" && !batchResult && (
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

            {/* Drop zone supporting multiple files */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                  handleFilesAdded(Array.from(e.dataTransfer.files));
                }
              }}
              onClick={() => {
                if (selectedFiles.length < maxAllowedNew) {
                  inputRef.current?.click();
                }
              }}
              className={`flex cursor-pointer flex-col items-center justify-center gap-2.5 rounded-xl border-2 border-dashed p-7 transition-colors ${
                dragging
                  ? "border-brand-500 bg-brand-50"
                  : selectedFiles.length > 0
                  ? "border-brand-300 bg-brand-50/20 hover:border-brand-400"
                  : "border-slate-300 hover:border-brand-400 hover:bg-slate-50"
              }`}
            >
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">
                <Upload size={24} />
              </div>

              <div className="text-center">
                <p className="text-sm font-semibold text-slate-800">
                  Drag & drop up to 5 CSV files here, or <span className="text-brand-600 underline">browse</span>
                </p>
                <p className="text-xs text-slate-400 mt-1">
                  Upload multiple CSVs simultaneously (e.g. customers.csv, orders.csv) to link foreign keys. Max 10MB each.
                </p>
              </div>

              <div className="flex items-center gap-2 text-[11px] font-medium text-slate-500">
                <span>Stored: {storedFiles.length}/5</span>
                <span>•</span>
                <span>Can add: {maxAllowedNew} more file(s)</span>
              </div>

              {/* Hidden file input with 'multiple' enabled */}
              <input
                ref={inputRef}
                type="file"
                multiple
                accept=".csv"
                className="hidden"
                onChange={(e) => {
                  if (e.target.files && e.target.files.length > 0) {
                    handleFilesAdded(Array.from(e.target.files));
                  }
                }}
              />
            </div>

            {/* List of Selected Files Ready to Upload */}
            {selectedFiles.length > 0 && (
              <div className="mt-4 space-y-2 rounded-xl border border-slate-200 bg-slate-50/60 p-3.5">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
                  <span className="flex items-center gap-1.5">
                    <CheckCircle size={14} className="text-emerald-600" />
                    Selected Files Ready to Upload ({selectedFiles.length} of {maxAllowedNew} max allowed)
                  </span>
                  <div className="flex items-center gap-2">
                    {selectedFiles.length < maxAllowedNew && (
                      <button
                        type="button"
                        onClick={() => inputRef.current?.click()}
                        className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs text-brand-700 hover:bg-brand-50"
                      >
                        <Plus size={12} /> Add More
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={clearAllSelected}
                      className="rounded px-1.5 py-0.5 text-[11px] text-slate-400 hover:text-red-500"
                    >
                      Clear All
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                  {selectedFiles.map((f, idx) => (
                    <div
                      key={`${f.name}-${idx}`}
                      className="flex items-center justify-between rounded-lg border border-slate-200 bg-surface px-3 py-2 text-xs shadow-xs"
                    >
                      <div className="flex items-center gap-2 overflow-hidden pr-2">
                        <FileText size={15} className="shrink-0 text-brand-600" />
                        <div className="truncate">
                          <p className="font-semibold text-slate-800 truncate" title={f.name}>
                            {f.name}
                          </p>
                          <p className="text-[10px] text-slate-400">{(f.size / 1024).toFixed(1)} KB</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeSelectedFile(idx)}
                        className="shrink-0 rounded-full p-1 text-slate-400 hover:bg-red-50 hover:text-red-500"
                        title="Remove file"
                      >
                        <X size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Automated Data Cleaning Options */}
            <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 space-y-2">
              <p className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                <Filter size={13} className="text-brand-600" /> Automated Data Cleaning Options
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                <label className="flex items-center gap-2 cursor-pointer p-1 rounded hover:bg-surface/60">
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
                <label className="flex items-center gap-2 cursor-pointer p-1 rounded hover:bg-surface/60">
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
                <AlertTriangle size={14} className="shrink-0" /> {error}
              </p>
            )}

            <div className="mt-5 flex justify-end gap-2">
              <button
                onClick={onClose}
                className="rounded-lg px-4 py-2 text-sm text-slate-600 hover:bg-slate-100"
              >
                Cancel
              </button>
              <button
                onClick={handleUpload}
                disabled={selectedFiles.length === 0 || loading || isLimitReached}
                className="rounded-lg bg-brand-600 px-5 py-2 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
              >
                {loading
                  ? `Cleaning & Storing ${selectedFiles.length} File${selectedFiles.length !== 1 ? "s" : ""}…`
                  : `Upload & Store ${selectedFiles.length || ""} File${selectedFiles.length !== 1 ? "s" : ""} in System`}
              </button>
            </div>
          </>
        )}

        {/* Upload Review Screen with Table Selector, PK/FK Badges & Masking */}
        {activeTab === "upload" && batchResult && activeTable && (
          <div className="space-y-4">
            {/* Multiple Files Tab Selector if > 1 file uploaded */}
            {currentResultList.length > 1 && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-slate-700">
                    Uploaded Tables ({currentResultList.length} files processed):
                  </p>
                  <span className="text-[11px] text-slate-400">Switch tabs to configure each table</span>
                </div>
                <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-200 bg-slate-50 p-1.5">
                  {currentResultList.map((res, idx) => (
                    <button
                      key={res.id}
                      onClick={() => setActiveResultIdx(idx)}
                      className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-all ${
                        activeResultIdx === idx
                          ? "bg-surface text-brand-700 shadow-sm border border-slate-200 font-bold"
                          : "text-slate-600 hover:bg-surface/60 hover:text-slate-900"
                      }`}
                    >
                      <FileText size={13} className={activeResultIdx === idx ? "text-brand-600" : "text-slate-400"} />
                      <span>{res.filename}</span>
                      <span className="rounded bg-slate-100 px-1 py-0.2 font-mono text-[10px] text-slate-500">
                        {res.table_name}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Success Banner with Query & Delete Actions */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-emerald-300 bg-emerald-50/70 p-4">
              <div className="flex items-start gap-2.5">
                <CheckCircle size={20} className="mt-0.5 shrink-0 text-emerald-600" />
                <div>
                  <h3 className="text-sm font-semibold text-emerald-950">
                    Stored as Table <code className="rounded bg-emerald-200/60 px-1 py-0.5 font-mono text-xs">{activeTable.table_name}</code>
                    <span className="ml-2 font-normal text-emerald-800 text-xs">({activeTable.filename})</span>
                  </h3>
                  <p className="text-xs text-emerald-800 mt-0.5">
                    {activeTable.row_count} clean rows ready for natural-language queries.
                    {activeTable.primary_key && (
                      <span className="ml-2 font-semibold text-emerald-900">
                        Primary Key: {activeTable.primary_key}
                      </span>
                    )}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  onClick={() => handleStartQuerying(activeTable.table_name)}
                  className="flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-emerald-800"
                >
                  <Sparkles size={14} /> Query with AI
                </button>
                <button
                  onClick={() => handleDeleteFile(activeTable.id)}
                  className="flex items-center gap-1 rounded-lg border border-red-200 bg-surface px-2.5 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50"
                >
                  <Trash2 size={13} /> Delete File
                </button>
              </div>
            </div>

            {/* Cleaning Statistics Grid */}
            <div className="grid grid-cols-4 gap-2 text-center text-xs">
              <div className="rounded-xl border border-slate-200 bg-surface p-2.5">
                <p className="text-lg font-bold text-slate-800">{activeTable.original_rows || activeTable.row_count}</p>
                <p className="text-[11px] text-slate-400">Original Rows</p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-surface p-2.5">
                <p className="text-lg font-bold text-brand-600">{activeTable.row_count}</p>
                <p className="text-[11px] text-slate-400">Clean Stored Rows</p>
              </div>
              <div
                className={`rounded-xl border p-2.5 ${
                  activeTable.null_rows_removed > 0 ? "border-amber-200 bg-amber-50/50" : "border-slate-200 bg-surface"
                }`}
              >
                <p className="text-lg font-bold text-amber-700">{activeTable.null_rows_removed || 0}</p>
                <p className="text-[11px] text-slate-400">NULL Rows Removed</p>
              </div>
              <div
                className={`rounded-xl border p-2.5 ${
                  activeTable.duplicates_removed > 0 ? "border-amber-200 bg-amber-50/50" : "border-slate-200 bg-surface"
                }`}
              >
                <p className="text-lg font-bold text-amber-700">{activeTable.duplicates_removed || 0}</p>
                <p className="text-[11px] text-slate-400">Duplicates Removed</p>
              </div>
            </div>

            {/* Foreign Key / Relationship Indicator Banner */}
            {activeTable.columns.some((c) => c.is_foreign_key || c.tag === "FK") && (
              <div className="flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50/60 p-3 text-xs text-blue-900">
                <Link2 size={16} className="text-blue-600 shrink-0" />
                <div>
                  <span className="font-semibold">Foreign Key Link Detected: </span>
                  {activeTable.columns
                    .filter((c) => c.is_foreign_key || c.tag === "FK")
                    .map((c) => `${c.name}${c.references_table ? ` → ${c.references_table}` : ""}`)
                    .join(", ")}
                </div>
              </div>
            )}

            {/* Admin Column Hiding Banner */}
            {(() => {
              const currentHidden = hiddenColsMap[activeTable.id] || new Set();
              return (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50/70 p-3.5 text-xs text-amber-900">
                  <div className="flex items-start gap-2.5">
                    <ShieldCheck size={18} className="mt-0.5 shrink-0 text-amber-700" />
                    <div>
                      <p className="font-semibold text-amber-950">
                        Admin Visibility Control ({currentHidden.size} column{currentHidden.size !== 1 ? "s" : ""} masked)
                      </p>
                      <p className="mt-0.5 text-amber-800">
                        Click any column below to mark or unmark it as hidden. Hidden columns will be masked as{" "}
                        <code className="rounded bg-amber-200/60 px-1 py-0.5 font-mono text-[10px]">*** hidden ***</code> in results.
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
              );
            })()}

            {/* Column Analysis with Admin Visibility Toggles */}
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
                    {activeTable.columns.map((col) => {
                      const currentHidden = hiddenColsMap[activeTable.id] || new Set();
                      const isHidden = currentHidden.has(col.name);
                      const isPk = col.is_primary_key || col.tag === "PK";
                      const isFk = col.is_foreign_key || col.tag === "FK";
                      return (
                        <tr key={col.name} className="border-t border-slate-100 hover:bg-slate-50/50">
                          <td className="px-3 py-2.5 font-medium text-slate-700">
                            <span className="inline-flex items-center gap-1.5 flex-wrap">
                              <span className={isPk ? "font-bold text-slate-900" : ""}>{col.name}</span>
                              {isPk && (
                                <span className="inline-flex items-center gap-0.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                                  <Key size={10} /> PK
                                </span>
                              )}
                              {col.is_unique && !isPk && (
                                <span className="rounded bg-purple-100 px-1.5 py-0.5 text-[10px] font-bold text-purple-700">
                                  UNIQUE
                                </span>
                              )}
                              {isFk && (
                                <span
                                  className="inline-flex items-center gap-0.5 rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-bold text-blue-700"
                                  title={col.references_table ? `References ${col.references_table}` : "Foreign Key"}
                                >
                                  <Link2 size={10} /> FK{col.references_table ? ` → ${col.references_table}` : ""}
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
                              className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-all ${
                                isHidden
                                  ? "border-amber-300 bg-amber-50 text-amber-700 hover:bg-amber-100"
                                  : "border-slate-200 bg-surface text-slate-600 hover:border-slate-300 hover:bg-slate-50"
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
            {activeTable.columns.length > 0 && (
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-slate-700">Live Result Preview ({activeTable.filename})</h3>
                  <span className="text-[11px] text-slate-400">Updates live when toggling column visibility above</span>
                </div>
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50">
                      <tr>
                        {activeTable.columns.map((c) => {
                          const currentHidden = hiddenColsMap[activeTable.id] || new Set();
                          const isHidden = currentHidden.has(c.name);
                          return (
                            <th
                              key={c.name}
                              className={`px-3 py-2 text-left font-medium ${
                                isHidden ? "text-amber-700 bg-amber-50/50" : "text-slate-600"
                              }`}
                            >
                              {c.name} {isHidden && "🔒"}
                            </th>
                          );
                        })}
                      </tr>
                    </thead>
                    <tbody>
                      {(activeTable.raw_sample_rows || activeTable.sample_rows || []).map((row, i) => (
                        <tr key={i} className="border-t border-slate-100">
                          {activeTable.columns.map((c) => {
                            const currentHidden = hiddenColsMap[activeTable.id] || new Set();
                            const isHidden = currentHidden.has(c.name);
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

            {/* Modal Bottom Actions */}
            <div className="flex justify-between pt-2 gap-2">
              <button
                onClick={() => {
                  setBatchResult(null);
                  setSelectedFiles([]);
                  setHiddenColsMap({});
                }}
                className="rounded-lg px-4 py-2 text-sm text-slate-600 hover:bg-slate-100"
              >
                Upload More Files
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
