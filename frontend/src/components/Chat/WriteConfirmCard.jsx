import { AlertTriangle, ShieldAlert, Loader2, XCircle, Ban, Table2 } from "lucide-react";
import SQLBlock from "./SQLBlock";

const VERB = { DELETE: "delete", UPDATE: "modify", INSERT: "add" };

function rowsText(confirmation) {
  const { estimated_rows: n, statement_type: type } = confirmation;
  if (n == null) return "Number of affected rows: unknown";
  const noun = n === 1 ? "row" : "rows";
  return type === "INSERT" ? `Will add ${n} ${noun}` : `Will affect ${n} ${noun}`;
}

/**
 * Shown INSTEAD of the normal answer when the generated SQL would change data.
 * Nothing has run at this point — "Yes" asks the backend to run the statement
 * it stored for `confirmation.token`; "No" discards it.
 *
 * state: "idle" | "working" | "cascade" | "cancelled" | "error"
 *
 * "cascade" = Postgres refused the DELETE because other rows depend on it. `cascade`
 * is { token, dependents: [{table, rows}] } and the SECOND question is shown:
 * delete those too? (The server works out what to delete from the real foreign keys.)
 */
export default function WriteConfirmCard({ data, state = "idle", error, cascade, onAnswer }) {
  const c = data.confirmation;
  const verb = VERB[c.statement_type] || "change";
  const working = state === "working";
  const finished = state === "cancelled" || state === "error";
  // Second question is showing (also while its "Yes" is running).
  const asking2nd = !!cascade && (state === "cascade" || state === "working");
  const dependentTotal = (cascade?.dependents || []).reduce((n, d) => n + (d.rows || 0), 0);

  return (
    <div className="flex items-start gap-3">
      <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-amber-100">
        <ShieldAlert size={16} className="text-amber-600" />
      </span>

      <div className="min-w-0 flex-1 space-y-4">
        <div className="overflow-hidden rounded-2xl border border-amber-300 bg-amber-50/60">
          {/* Warning header */}
          <div className="flex items-start gap-3 px-5 pt-5">
            <AlertTriangle size={20} className="mt-0.5 flex-shrink-0 text-amber-600" />
            <div>
              <p className="text-sm font-semibold text-amber-900">
                This command will {verb} data in your database
              </p>
              <p className="mt-1 text-sm leading-relaxed text-amber-900/80">
                If you run it, the change can be permanent and can't be undone from here. Nothing has
                been run yet. Do you still want to continue?
              </p>
            </div>
          </div>

          <div className="space-y-3 px-5 py-4">
            <SQLBlock sql={data.sql} readOnly={false} />

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="rounded-full bg-amber-200/70 px-2.5 py-1 font-semibold text-amber-900">
                {c.statement_type}
              </span>
              {c.tables.map((t) => (
                <span
                  key={t}
                  className="flex items-center gap-1.5 rounded-full bg-surface px-2.5 py-1 font-medium text-slate-600 ring-1 ring-slate-200"
                >
                  <Table2 size={12} /> {t}
                </span>
              ))}
              <span className="font-medium text-amber-900">{rowsText(c)}</span>
            </div>

            {c.affects_all_rows && (
              <div className="flex items-start gap-2 rounded-xl bg-red-100 px-4 py-3 text-sm text-red-800">
                <AlertTriangle size={16} className="mt-0.5 flex-shrink-0" />
                <p>
                  <span className="font-semibold">No filter (WHERE) — this affects EVERY row</span> in{" "}
                  {c.tables.join(", ")}.
                </p>
              </div>
            )}

            {!c.write_enabled && (
              <div className="rounded-xl bg-surface px-4 py-3 text-xs leading-relaxed text-slate-600 ring-1 ring-slate-200">
                <p className="mb-1 flex items-center gap-1.5 font-semibold text-slate-700">
                  <Ban size={13} /> “Yes” is disabled — changes are turned off on this server
                </p>
                The backend is read-only. To allow this, create the write role
                (<code className="rounded bg-slate-100 px-1">backend/seed/03_write_role.sql</code>), set{" "}
                <code className="rounded bg-slate-100 px-1">WRITE_DATABASE_URL</code> and restart the backend.
              </div>
            )}

            {asking2nd && (
              <div className="space-y-3 rounded-xl border border-red-300 bg-red-50 px-4 py-4">
                <p className="flex items-center gap-2 text-sm font-semibold text-red-800">
                  <AlertTriangle size={16} /> The database refused: other data depends on this
                </p>
                <p className="text-sm text-red-900/80">
                  Nothing was changed. To delete it, these dependent rows would have to be deleted
                  <span className="font-semibold"> first, as well</span>:
                </p>
                <ul className="space-y-1">
                  {cascade.dependents.map((d, i) => (
                    <li
                      key={`${d.table}-${i}`}
                      className="flex items-center justify-between rounded-lg bg-surface px-3 py-2 text-sm ring-1 ring-red-200"
                    >
                      <span className="flex items-center gap-1.5 font-medium text-slate-700">
                        <Table2 size={13} /> {d.table}
                      </span>
                      <span className="font-semibold text-red-700">
                        {d.rows == null ? "unknown rows" : `${d.rows} row${d.rows === 1 ? "" : "s"}`}
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="text-sm font-semibold text-red-900">
                  Do you still want to delete this together with all of the above? This is permanent.
                </p>
              </div>
            )}

            {state === "error" && (
              <div className="flex items-start gap-2 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
                <XCircle size={16} className="mt-0.5 flex-shrink-0" />
                <p>{error}</p>
              </div>
            )}

            {state === "cancelled" && (
              <div className="flex items-center gap-2 rounded-xl bg-slate-100 px-4 py-3 text-sm text-slate-600">
                <Ban size={16} className="flex-shrink-0" />
                Cancelled — nothing was changed.
              </div>
            )}
          </div>

          {/* Actions */}
          {!finished && (
            <div className="flex flex-wrap items-center justify-end gap-3 border-t border-amber-200 bg-surface/60 px-5 py-4">
              <span className="mr-auto text-xs text-slate-500">
                Valid for {Math.round(c.expires_in_seconds / 60)} min
              </span>
              <button
                onClick={() => onAnswer(false)}
                disabled={working}
                className="rounded-xl border border-slate-300 bg-surface px-5 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                No, cancel
              </button>
              <button
                onClick={() => onAnswer(true)}
                disabled={working || !c.write_enabled}
                title={c.write_enabled ? "Run this statement" : "Turn on write access on the server first (see the note above)"}
                className="flex items-center gap-2 rounded-xl bg-red-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-red-700 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:shadow-none disabled:hover:bg-slate-300"
              >
                {working && <Loader2 size={15} className="animate-spin" />}
                {working ? "Running..." : asking2nd ? `Yes, delete all${dependentTotal ? ` (+${dependentTotal} rows)` : ""}` : "Yes, run it"}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
