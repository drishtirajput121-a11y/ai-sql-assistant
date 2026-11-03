import { useEffect, useState } from "react";
import { Database, ChevronRight, ChevronDown, Columns3, FileSpreadsheet, Upload, Key, Link2 } from "lucide-react";
import { useNavigate } from "react-router-dom";
import PanelCard from "./PanelCard";
import { fetchSchema } from "../../services/api";

function TableNode({ table }) {
  const [open, setOpen] = useState(true);
  const pkCol = table.columns?.find((c) => c.tag === "PK" || c.is_primary_key);

  return (
    <div>
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-1.5 rounded-md py-1.5 pl-2 text-left text-xs font-semibold text-emerald-800 hover:bg-emerald-50"
      >
        {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
        <FileSpreadsheet size={13} className="text-emerald-600" />
        <span className="truncate">{table.display_name || table.name}</span>
        {pkCol && (
          <span className="ml-1 inline-flex items-center gap-0.5 rounded bg-amber-100 px-1 py-0.2 text-[9px] font-bold text-amber-800">
            <Key size={8} /> PK
          </span>
        )}
        <span className="ml-auto text-[10px] font-normal text-emerald-600 shrink-0">
          {table.row_count != null ? `${table.row_count} rows` : ""}
        </span>
      </button>
      {open && (
        <ul className="ml-8 space-y-0.5 border-l border-emerald-100 pl-3">
          {table.columns.map((col) => {
            const isPk = col.tag === "PK" || col.is_primary_key;
            const isFk = col.tag === "FK" || col.is_foreign_key;
            return (
              <li key={col.name} className="flex items-center justify-between py-0.5 text-[11px] text-slate-600">
                <span className="flex items-center gap-1 truncate">
                  <Columns3 size={11} className="text-slate-300 shrink-0" />
                  <span className={isPk ? "font-bold text-slate-900" : ""}>{col.name}</span>
                  {isPk && (
                    <span className="inline-flex items-center gap-0.5 rounded bg-amber-100 px-1 py-0.2 text-[8px] font-bold text-amber-800">
                      <Key size={8} /> PK
                    </span>
                  )}
                  {isFk && (
                    <span
                      title={col.references_table ? `FK → ${col.references_table}` : "Foreign Key"}
                      className="inline-flex items-center gap-0.5 rounded bg-blue-100 px-1 py-0.2 text-[8px] font-bold text-blue-700"
                    >
                      <Link2 size={8} /> FK
                    </span>
                  )}
                </span>
                {col.type && (
                  <span className="ml-1 shrink-0 rounded bg-slate-100 px-1 font-mono text-[9px] text-slate-500">
                    {col.type}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export default function DatabaseSchemaCard() {
  const navigate = useNavigate();
  const [schema, setSchema] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchSchema()
      .then(setSchema)
      .catch(() => setSchema(null))
      .finally(() => setLoading(false));
  }, []);

  return (
    <PanelCard icon={Database} title="File Schema">
      {loading && <p className="text-xs text-slate-400">Loading...</p>}

      {!loading && (!schema || !schema.is_uploaded_file) && (
        <div className="flex flex-col items-center py-4 text-center gap-2">
          <FileSpreadsheet size={28} className="text-slate-200" />
          <p className="text-xs text-slate-400">No file uploaded yet</p>
          <button
            onClick={() => navigate("/database-schema")}
            className="inline-flex items-center gap-1 rounded-lg bg-brand-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-brand-700"
          >
            <Upload size={11} /> Upload CSV
          </button>
        </div>
      )}

      {!loading && schema?.is_uploaded_file && (
        <div>
          <div className="flex items-center gap-1.5 border-b border-slate-100 pb-2 mb-2">
            <FileSpreadsheet size={13} className="text-emerald-600 shrink-0" />
            <span className="truncate text-xs font-semibold text-slate-700 font-mono">
              {schema.tables?.length > 1 ? `${schema.tables.length} Active Files` : schema.filename}
            </span>
            <span className="ml-auto shrink-0 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">
              {schema.tables?.length || 1}/5
            </span>
          </div>
          <div className="space-y-1">
            {schema.tables.map((table) => (
              <TableNode key={table.name} table={table} />
            ))}
          </div>
        </div>
      )}
    </PanelCard>
  );
}
