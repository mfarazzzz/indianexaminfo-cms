// Batch 21 evidence harness (not part of the deploy kit; lives under qa/, never bundled).
// Imports the SAME parser the deployed collector uses (core.mjs) and runs it on saved raw XML.
import { readFileSync, writeFileSync } from "node:fs";
import { parseFeedItems } from "../../../supabase/functions/bulletin-radar-collector/core.mjs";

const out = [];
const log = (...args) => { out.push(args.join(" ")); console.log(...args); };
try {
const file = process.argv[2];
const finalUrl = process.argv[3];
const xml = readFileSync(file, "utf8");
const rawItemCount = (xml.match(/<item\b[^>]*>/gi) ?? []).length;
const rows = parseFeedItems(xml, finalUrl);
log(JSON.stringify({ file, rawItemCount, accepted: rows }, null, 2));

// Malformed-duplicate assertions against the saved sample
const leaked = rows.filter((r) => !r.title || !r.link || Date.parse(r.publishedAt ?? "") < 0 || (r.publishedAt ?? "").startsWith("1970"));
const epochRows = rows.filter((r) => r.publishedAt && Date.parse(r.publishedAt) < 86_400_000);
log("malformed_or_epoch_rows_leaked:", leaked.length, "epoch_rows:", epochRows.length);
log("verdict:", leaked.length === 0 && epochRows.length === 0 ? "REJECTED-OK (parser keeps only title+link items)" : "LEAK — parser accepted malformed item");
if (leaked.length || epochRows.length) process.exitCode = 1;
} catch (err) {
  log("ERROR: " + (err && err.stack ? err.stack : String(err)));
  process.exitCode = 2;
}
writeFileSync(new URL("./" + ((process.argv[2] || "input").split(/[\\/]/).pop()) + ".report.txt", import.meta.url), out.join("\n"));
