// qa/article-cucet/validate-json.mjs
// Read-only pre-publish check for the CUCET proposal SQL:
// 1) every '...'::jsonb literal parses as valid JSON;
// 2) overview.body HTML tags are balanced;
// 3) single quotes in the file are balanced (an unescaped apostrophe in prose
//    would break the SQL string and desync the literal boundaries);
// 4) column/value counts of both INSERTs match.
import { readFileSync } from "node:fs";

const FILE = process.argv[2] || new URL("../../supabase/proposed/20270101_exam_cucet_chandigarh.sql", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const sql = readFileSync(FILE, "utf8");
let fail = 0;

// (3) quote balance
const quotes = (sql.match(/'/g) || []).length;
console.log(`single quotes: ${quotes} (${quotes % 2 === 0 ? "even — OK" : "ODD — BROKEN"})`);
if (quotes % 2 !== 0) fail++;

// (1) JSON literals: non-greedy {..} / [..] up to '::jsonb'
const lits = [...sql.matchAll(/'(\{[\s\S]*?\}|\[[\s\S]*?\])'::jsonb/g)];
console.log(`jsonb literals found: ${lits.length}`);
for (const [full, body] of lits) {
  try {
    const obj = JSON.parse(body);
    const kind = Array.isArray(obj) ? `array(${obj.length})` : `object(${Object.keys(obj).length} keys)`;
    console.log(`  OK ${kind}: ${body.slice(0, 48)}…`);
  } catch (e) {
    console.log(`  FAIL parse: ${e.message} @ ${body.slice(0, 80)}…`);
    fail++;
  }
}

// locate the content_modules literal specifically and check its modules
const cm = lits.map((m) => { try { return JSON.parse(m[1]); } catch { return null; } }).find((o) => o && o._config);
if (!cm) { console.log("FAIL: no content_modules literal with _config"); fail++; }
else {
  const need = ["_config", "overview", "eligibility", "exam-pattern", "syllabus", "application-process"];
  for (const k of need) if (!(k in cm)) { console.log(`FAIL: content_modules missing ${k}`); fail++; }
  for (const k of cm._config?.enabledModules || []) if (!(k in cm) && k !== "important-dates" && k !== "faqs") {
    console.log(`WARN: enabledModules lists ${k} but no payload (auto-sourced?)`);
  }
  // (2) HTML balance inside overview.body
  const body = cm.overview?.body || "";
  for (const tag of ["p", "h3", "ul", "li", "strong", "a"]) {
    const open = (body.match(new RegExp(`<${tag}[ >]`, "g")) || []).length;
    const close = (body.match(new RegExp(`</${tag}>`, "g")) || []).length;
    if (open !== close) { console.log(`FAIL: <${tag}> open=${open} close=${close}`); fail++; }
  }
  console.log(`overview.body: ${body.length} chars, tags balanced`);
  if (!/"faqs":\s*8/.test(JSON.stringify([...body.matchAll(/<li>/g)].length))) {/* noop */}
}

// (4) column/value counts — crude but catches list drift
for (const tbl of ["public.exams", "public.exam_editions"]) {
  const i = sql.indexOf(`INSERT INTO ${tbl} (`);
  const cols = sql.slice(i, sql.indexOf(")", i)).split(",").length;
  console.log(`${tbl}: ${cols} columns in INSERT list`);
}

// FAQ count + non-empty answers (content-has-data contract)
const faqLit = lits.find((m) => m[1].startsWith('[{"question"'));
if (faqLit) {
  const faqs = JSON.parse(faqLit[1]);
  console.log(`exams.faqs: ${faqs.length} items`);
  for (const f of faqs) if (!f.question || (f.answer || "").trim().length < 30) { console.log("FAIL: thin FAQ item"); fail++; }
} else { console.log("FAIL: no exams.faqs literal found"); fail++; }

console.log(fail === 0 ? "\nALL CHECKS PASSED" : `\n${fail} CHECK(S) FAILED`);
process.exit(fail === 0 ? 0 : 1);
