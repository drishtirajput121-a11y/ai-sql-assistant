/**
 * CSV export for query results — built in the browser from the rows already on screen,
 * so nothing extra is sent to (or re-run on) the server.
 *
 * Details that matter:
 *  - Quotes/commas/newlines in values are escaped per RFC 4180.
 *  - A UTF-8 BOM is added so Excel shows non-English text correctly.
 *  - CRLF line endings (what Excel expects).
 *  - Spreadsheet formula injection: a TEXT value starting with = + - @ would be run as a formula
 *    when opened in Excel/Sheets (e.g. a customer named "=HYPERLINK(...)"), so it's prefixed with '.
 */

const FORMULA_START = /^[=+\-@\t\r]/;
const PLAIN_NUMBER = /^[-+]?\d+(\.\d+)?$/; // "-5" is data, not a formula

function toCell(value) {
  if (value === null || value === undefined) return "";
  let text;
  if (value instanceof Date) text = value.toISOString();
  else if (typeof value === "object") text = JSON.stringify(value);
  else text = String(value);

  if (typeof value === "string" && FORMULA_START.test(text) && !PLAIN_NUMBER.test(text)) {
    text = "'" + text;
  }
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function buildCsv(columns, rows) {
  const lines = [columns.map(toCell).join(",")];
  for (const row of rows) lines.push(columns.map((c) => toCell(row[c])).join(","));
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}

/** "show all customers" -> "show-all-customers_2026-11-02.csv" */
export function csvFilename(question, now = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const slug = (question || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50)
    .replace(/-+$/g, "");
  return `${slug || "query-results"}_${date}.csv`;
}

export function downloadCsv(filename, csvText) {
  const blob = new Blob([csvText], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
