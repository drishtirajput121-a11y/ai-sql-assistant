import { useEffect, useState } from "react";
import { Database, ChevronRight, ChevronDown, Table2, Columns3 } from "lucide-react";
import PanelCard from "./PanelCard";

import { API_BASE, authFetch } from "../../services/api";

function TableNode({ table }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-1.5 rounded-md py-1.5 pl-6 text-left text-sm font-medium text-slate-700 hover:bg-slate-50"
      >
        {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        <Table2 size={14} className="text-slate-400" />
        {table.name}
      </button>
      {open && (
        <ul className="ml-14 space-y-1 border-l border-slate-100 pl-3">
          {table.columns.map((col) => (
            <li key={col.name} className="flex items-center gap-1.5 py-1 text-sm text-slate-500">
              <Columns3 size={13} className="text-slate-300" />
              {col.name}
              {col.tag && (
                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">
                  {col.tag}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function DatabaseSchemaCard() {
  const [schema, setSchema] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    authFetch(`${API_BASE}/api/schema`)
      .then((res) => res.json())
      .then(setSchema)
      .catch(() => setSchema(null))
      .finally(() => setLoading(false));
  }, []);

  return (
    <PanelCard icon={Database} title="Database Schema">
      {loading && <p className="text-sm text-slate-400">Loading schema...</p>}
      {!loading && !schema && <p className="text-sm text-slate-400">Couldn't load schema.</p>}
      {schema && (
        <div>
          <p className="flex items-center gap-1.5 py-1 text-sm font-semibold text-slate-700">
            <ChevronDown size={14} />
            {schema.schema}
          </p>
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
