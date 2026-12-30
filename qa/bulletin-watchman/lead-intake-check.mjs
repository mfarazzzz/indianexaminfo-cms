// Batch 21 item 4 harness: exercise the owner-lead intake helpers outside the browser
// with a memory storage stub, so behaviour is proven with real output (no vitest runtime here).
// Run: ELECTRON_RUN_AS_NODE=1 <node> qa/bulletin-watchman/lead-intake-check.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { isDuplicateLead, readLeadsToday, bumpLeadsToday } from "../../src/lib/bulletin/radar/leadIntake.mjs";
import { dedupeCandidates } from "../../src/lib/bulletin/radar/core.mjs";

const here = dirname(fileURLToPath(import.meta.url));

// Existing inbox rows: rebuilt from the saved audit snapshots through the same
// dedupeCandidates path the inbox uses (fixtures.ts is TS, so we mirror its item shape).
const audit = JSON.parse(readFileSync(join(here, "../bulletin-radar/source-audit.json"), "utf8"));
const nowIso = "2026-12-31T09:00:00.000Z";
const existingCandidates = audit.sources.flatMap((source) =>
  source.snapshotItems.map((item) => ({
    sourceId: source.id,
    sourceKind: source.kind,
    sourceName: source.label,
    sourceBody: source.body,
    sourceRegion: source.region,
    title: item.title,
    link: item.link,
    publishedAt: item.date && Date.parse(item.date) > 0 ? item.date : null,
    deadline: null,
  })),
);
const items = dedupeCandidates(existingCandidates, { now: nowIso }).map((item) => ({
  ...item,
  match: null,
  usefulnessScore: 0,
}));

// Candidate builder mirroring manualLeadCandidate's output shape (facts only).
function leadCandidate({ sourceId, title, link }) {
  return {
    sourceId,
    sourceKind: "official",
    sourceName: sourceId.toUpperCase(),
    sourceBody: sourceId,
    sourceRegion: "India",
    title,
    link,
    publishedAt: null,
    deadline: null,
  };
}

function memoryStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => { map.set(key, String(value)); },
  };
}

const results = [];
const check = (name, actual, expected) => {
  const pass = JSON.stringify(actual) === JSON.stringify(expected);
  results.push({ name, pass, actual, expected });
  return pass;
};

const freshLead = leadCandidate({ sourceId: "upsc", title: "UPSC Advt New Recruitment 2026", link: "https://upsc.gov.in/sites/default/files/new-2026.pdf" });
check("fresh lead is NOT flagged duplicate", isDuplicateLead(items, freshLead, { now: nowIso }), false);

// What the inbox would hold after the first add (one merged row).
const afterFirstAdd = [...items, dedupeCandidates([freshLead], { now: nowIso })[0]];
check("same link added again IS a duplicate (merge path)", isDuplicateLead(afterFirstAdd, leadCandidate({ sourceId: "upsc", title: "UPSC Advt New Recruitment 2026", link: "https://upsc.gov.in/sites/default/files/new-2026.pdf" }), { now: nowIso }), true);

// An already-held snapshot link must be caught too.
const heldLink = items[0].sources[0].link;
check("link already held by an inbox item is a duplicate", isDuplicateLead(items, leadCandidate({ sourceId: items[0].sources[0].sourceId, title: "Different wording same notice", link: heldLink }), { now: nowIso }), true);

// Counter behaviour (browser-local storage stub).
const storage = memoryStorage();
const today = new Date("2026-12-31T09:00:00");
check("counter starts at zero", readLeadsToday(today, storage), 0);
check("first new lead bumps to 1", bumpLeadsToday(today, storage), 1);
check("second new lead bumps to 2", bumpLeadsToday(today, storage), 2);
check("duplicate does not call bump — read stays 2", readLeadsToday(today, storage), 2);
check("next day starts again at zero", readLeadsToday(new Date("2027-01-01T09:00:00"), storage), 0);

const report = { ranAt: new Date().toISOString(), inboxItemsRebuilt: items.length, checks: results, allPassed: results.every((r) => r.pass) };
writeFileSync(join(here, "lead-intake-check-20261231.json"), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
