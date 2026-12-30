// Batch 21, item 3: aggregator leads-only DRY RUN. Fetches the SarkariResult and Free Job Alert
// feeds, saves nothing outside the qa evidence folder this script prints into, writes no database
// row, enables no source, and never treats an aggregator as proof. Lead = title + link + date only.
// Usage: node scripts/bulletin-radar-aggregator-leads-dry-run.mjs   (read-only; prints JSON)
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  detectType,
  fingerprintFor,
  isNoiseCandidate,
  normalizeUrl,
  parseFeedItems,
  titleCore,
} from "../src/lib/bulletin/radar/core.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const UA = "IndianExamInfoBulletinRadar/0.1 (read-only leads dry run; https://www.indianexaminfo.com/contact)";
const now = new Date().toISOString();
const feeds = [
  { sourceId: "sarkariresult", name: "SarkariResult", url: "https://www.sarkariresult.com/feed/" },
  { sourceId: "freejobalert", name: "Free Job Alert", url: "https://www.freejobalert.com/feed/" },
];
const OFFICIAL_HOST = /(?:^|\.)(?:gov|nic|ac|edu|res)\.in$/i;

// What we already hold offline: the 2026-11-28 source audit snapshots (both aggregators included)
// plus the valid UPSC official items saved in qa/bulletin-watchman/free-options-samples.json.
function heldItems() {
  const audit = JSON.parse(readFileSync(resolve(root, "qa/bulletin-radar/source-audit.json"), "utf8"));
  const rows = [];
  for (const source of audit.sources) {
    for (const item of source.snapshotItems ?? []) {
      rows.push({
        fingerprint: fingerprintFor(detectType(item.title), "", item.title, item.link, ""),
        link: normalizeUrl(item.link),
        titleCore: titleCore(item.title),
        sourceId: source.id,
      });
    }
  }
  const watchman = JSON.parse(readFileSync(resolve(root, "qa/bulletin-watchman/free-options-samples.json"), "utf8"));
  for (const feed of watchman.official_sources ?? []) {
    for (const item of feed.items ?? []) {
      if (!item.title || !item.link) continue;
      rows.push({
        fingerprint: fingerprintFor(detectType(item.title), "", item.title, item.link, ""),
        link: normalizeUrl(item.link),
        titleCore: titleCore(item.title),
        sourceId: feed.source,
      });
    }
  }
  return rows;
}

const held = heldItems();
const heldLinks = new Set(held.map((row) => row.link));
const heldTitles = new Set(held.map((row) => row.titleCore).filter(Boolean));

async function fetchText(url) {
  const response = await fetch(url, {
    headers: { "User-Agent": UA, Accept: "application/rss+xml,application/xml;q=0.9,*/*;q=0.5" },
    redirect: "follow",
    signal: AbortSignal.timeout(30_000),
  });
  return { status: response.status, finalUrl: response.url, text: await response.text() };
}

const report = { ranAt: now, mode: "leads-only-no-write", userAgent: UA, dbWrites: false, sourcesEnabled: false, feeds: [] };
for (const feed of feeds) {
  const entry = { sourceId: feed.sourceId, url: feed.url };
  try {
    const fetched = await fetchText(feed.url);
    // Save the real sample next to the report; this is the only file write the dry run performs.
    writeFileSync(resolve(root, `qa/bulletin-watchman/feeds/${feed.sourceId}-feed-20261231.xml`), fetched.text);
    const items = parseFeedItems(fetched.text, fetched.finalUrl, 60);
    entry.httpStatus = fetched.status;
    entry.finalUrl = fetched.finalUrl;
    entry.bytes = fetched.text.length;
    entry.rawParsed = items.length;
    const noise = items.filter((item) => isNoiseCandidate(item.title, item.link, item.publishedAt, true, now));
    const usable = items.filter((item) => !isNoiseCandidate(item.title, item.link, item.publishedAt, true, now));
    entry.noiseRejected = noise.length;
    // Dedupe: within this fetch, against the other aggregator already scored, and against held snapshots.
    const scored = usable.map((item) => {
      const link = normalizeUrl(item.link);
      const core = titleCore(item.title);
      const fp = fingerprintFor(detectType(item.title), "", item.title, link, "");
      return {
        title: item.title, link, publishedAt: item.publishedAt, titleCore: core,
        type: detectType(item.title),
        fingerprint: fp,
        duplicateOfHeld: heldLinks.has(link) || (core && heldTitles.has(core)),
        pointsToOfficialHost: OFFICIAL_HOST.test(new URL(link).hostname),
      };
    });
    const seenFp = new Set();
    const seenLink = new Set();
    for (const row of scored) {
      row.duplicateWithinFeed = seenFp.has(row.fingerprint) || seenLink.has(row.link);
      seenFp.add(row.fingerprint);
      seenLink.add(row.link);
    }
    entry.score = {
      total: scored.length,
      newVacancyType: scored.filter((row) => row.type === "new_vacancy").length,
      resultOrAdmitCardOrOther: scored.filter((row) => row.type !== "new_vacancy").length,
      duplicatesOfHeldSamples: scored.filter((row) => row.duplicateOfHeld).length,
      duplicatesWithinFeed: scored.filter((row) => row.duplicateWithinFeed).length,
      pointingToOfficialHost: scored.filter((row) => row.pointsToOfficialHost).length,
      junkRejected: noise.length,
    };
    entry.sample = scored.slice(0, 10).map((row) => ({ title: row.title, link: row.link, publishedAt: row.publishedAt, type: row.type, duplicateOfHeld: row.duplicateOfHeld }));
    // Keep every scored title+link only (facts, never prose) so the cross-feed pass can dedupe.
    report.allScored = [...(report.allScored ?? []), ...scored.map((row) => ({ ...row, sourceId: feed.sourceId }))];
  } catch (error) {
    entry.error = error instanceof Error ? error.message : String(error);
  }
  report.feeds.push(entry);
}
const all = report.allScored ?? [];
const byLink = new Map();
for (const row of all) if (!byLink.has(row.link)) byLink.set(row.link, row);
const byFingerprint = new Map();
for (const row of byLink.values()) if (!byFingerprint.has(row.fingerprint)) byFingerprint.set(row.fingerprint, row);
const nearTitleOverlap = [];
const cores = [...byFingerprint.values()];
for (let i = 0; i < cores.length; i++) {
  for (let j = i + 1; j < cores.length; j++) {
    const a = cores[i];
    const b = cores[j];
    if (a.sourceId === b.sourceId) continue;
    if (a.titleCore.length > 12 && b.titleCore.length > 12 && (a.titleCore.includes(b.titleCore) || b.titleCore.includes(a.titleCore))) {
      nearTitleOverlap.push({ sarkari: a.title, freejobalert: b.title });
    }
  }
}
report.crossAggregator = {
  distinctLinks: byLink.size,
  distinctFingerprints: byFingerprint.size,
  nearTitleOverlaps: nearTitleOverlap.slice(0, 10),
  nearTitleOverlapCount: nearTitleOverlap.length,
};
delete report.allScored;
console.log(JSON.stringify(report, null, 2));
