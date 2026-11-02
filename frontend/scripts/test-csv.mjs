// Run:  node scripts/test-csv.mjs      (no install needed)
import { buildCsv, csvFilename } from "../src/utils/csv.js";

let failed = 0;
const eq = (got, want, name) => {
  if (got !== want) { failed++; console.log(`FAIL ${name}\n  got:  ${JSON.stringify(got)}\n  want: ${JSON.stringify(want)}`); }
};
const csv = (c, r) => buildCsv(c, r).slice(1); // drop the BOM for readability

eq(buildCsv(["a"], []).charCodeAt(0), 0xfeff, "BOM first (Excel + unicode)");
eq(csv(["id", "name"], [{ id: 1, name: "Ann" }]), "id,name\r\n1,Ann\r\n", "basic + CRLF");
eq(csv(["n"], [{ n: "Smith, John" }]), 'n\r\n"Smith, John"\r\n', "comma quoted");
eq(csv(["n"], [{ n: 'say "hi"' }]), 'n\r\n"say ""hi"""\r\n', "quotes doubled");
eq(csv(["n"], [{ n: "line1\nline2" }]), 'n\r\n"line1\nline2"\r\n', "newline quoted");
eq(csv(["a", "b"], [{ a: null, b: undefined }]), "a,b\r\n,\r\n", "null/undefined -> empty");
eq(csv(["a"], [{ a: 0 }, { a: false }]), "a\r\n0\r\nfalse\r\n", "0 and false are kept");
eq(csv(["t"], [{ t: '=HYPERLINK("http://evil")' }]), "t\r\n\"'=HYPERLINK(\"\"http://evil\"\")\"\r\n", "formula injection neutralised");
eq(csv(["t"], [{ t: "@SUM(A1)" }, { t: "+1+1" }, { t: "-cmd" }]), "t\r\n'@SUM(A1)\r\n'+1+1\r\n'-cmd\r\n", "@ + - neutralised");
eq(csv(["n"], [{ n: -5 }, { n: "-5" }, { n: "-12.50" }]), "n\r\n-5\r\n-5\r\n-12.50\r\n", "negative numbers stay data");
eq(csv(["c"], [{ c: "café 日本語" }]), "c\r\ncafé 日本語\r\n", "unicode intact");
eq(csv(["d"], [{ d: new Date(Date.UTC(2026, 0, 2)) }]), "d\r\n2026-01-02T00:00:00.000Z\r\n", "dates");
const d = new Date(2026, 10, 2);
eq(csvFilename("Show ALL customers!!", d), "show-all-customers_2026-11-02.csv", "filename slug");
eq(csvFilename("", d), "query-results_2026-11-02.csv", "filename fallback");

if (failed) { console.log(`\n${failed} check(s) failed`); process.exit(1); }
console.log("csv.js: all checks passed");
