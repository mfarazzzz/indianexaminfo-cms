import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { collectSources } from "../src/lib/bulletin/radar/collector.mjs";
import {
  dedupeCandidates,
  inferDeadline,
  inferPublishedAt,
  isNoiseCandidate,
  matchExisting,
  officialLabel,
  sortRadarItems,
  usefulnessScore,
} from "../src/lib/bulletin/radar/core.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const audit = JSON.parse(readFileSync(resolve(root, "qa/bulletin-radar/source-audit.json"), "utf8"));
const argv = process.argv.slice(2);
const live = argv.includes("--live");
const baseline = argv.includes("--baseline");
const limit = Number((argv.find((arg) => arg.startsWith("--limit=")) ?? "--limit=3").split("=")[1]);
const killSwitch = process.env.RADAR_KILL_SWITCH === "true";
const UA = "IndianExamInfoBulletinRadar/0.1 (read-only dry run; https://www.indianexaminfo.com/contact)";
const now = new Date().toISOString();

const pages = [
  { id: "exam-ssc-cgl", kind: "exam", slug: "ssc-cgl", name: "SSC CGL 2026", pillar: "government-exam", officialUrl: "https://ssc.gov.in/", published: true, verified: true, clicks: 1200 },
  { id: "exam-ibps-rrb", kind: "exam", slug: "ibps-rrb", name: "IBPS RRB 2026", pillar: "government-exam", officialUrl: "https://www.ibps.in/", published: true, verified: true, clicks: 640 },
  { id: "exam-nta-net", kind: "exam", slug: "nta-ugc-net", name: "UGC NET 2026", pillar: "government-exam", officialUrl: "https://nta.ac.in/", published: true, verified: false, clicks: 430 },
];

function sourceFromAudit(source, enabled) {
  const feedUrl = source.discoveredFeeds.find((url) => /^https?:\/\//.test(url) && /\/feed\/?$|rss|atom/i.test(new URL(url).pathname)) ?? null;
  return {
    id: source.id,
    name: source.label,
    kind: source.kind,
    region: source.region,
    body: source.body,
    url: source.finalUrl,
    feedUrl,
    checkEveryHours: source.checkEveryHours,
    enabled,
    usability: source.usable ? "usable" : "unusable",
    robots: { status: source.robots.status, disallowAll: source.robots.disallowAll },
    terms: { status: source.terms.status, explicitProhibition: source.terms.explicitProhibition },
  };
}

function fixtureMode() {
  const raw = audit.sources.flatMap((source) => source.snapshotItems.map((item) => {
    const publishedAt = item.date ? Date.parse(item.date) > 0 ? new Date(item.date).toISOString() : null : inferPublishedAt(item.title);
    return {
      sourceId: source.id,
      sourceKind: source.kind,
      sourceName: source.label,
      sourceBody: source.body,
      sourceRegion: source.region,
      title: item.title,
      link: item.link,
      publishedAt,
      deadline: inferDeadline(item.title),
      fromFeed: source.offers === "feed",
    };
  }));
  const candidates = raw.filter((item) => !isNoiseCandidate(item.title, item.link, item.publishedAt, item.fromFeed, now));
  const items = sortRadarItems(dedupeCandidates(candidates, { now, baseline }).map((item) => {
    const match = matchExisting(item, pages);
    return { ...item, match, usefulnessScore: usefulnessScore(item, match, pages, now) };
  }));
  return {
    mode: "fixtures",
    dryRunNoWrites: true,
    baseline,
    sources: audit.sources.length,
    rawCandidates: candidates.length,
    noiseRejected: raw.length - candidates.length,
    distinctItems: items.length,
    officialItems: items.filter((item) => item.official).length,
    matchedItems: items.filter((item) => item.match).length,
    sourceErrors: audit.sources.filter((source) => !source.usable).map((source) => ({ sourceId: source.id, status: source.status, error: source.error ?? "unusable" })),
    items: items.slice(0, 25).map((item) => ({
      title: item.title,
      link: item.link,
      publishedAt: item.publishedAt,
      deadline: item.deadline,
      type: item.type,
      bodyName: item.bodyName,
      official: item.official,
      status: item.status,
      trust: officialLabel(item),
      sources: item.sources.map((source) => source.sourceId),
      match: item.match,
      usefulnessScore: item.usefulnessScore,
    })),
  };
}

async function liveMode() {
  const priority = ["nta", "indian-express-education", "cgbse", "upmsp", "gseb", "ignou", "aiims-exams", "ibps"];
  const selected = audit.sources
    .filter((source) => source.usable && ["official", "news"].includes(source.kind) && source.snapshotItems.length > 0)
    .sort((a, b) => priority.indexOf(a.id) - priority.indexOf(b.id))
    .slice(0, Math.max(1, Math.min(limit, 8)))
    .map((source) => sourceFromAudit(source, true));
  const result = await collectSources({
    sources: selected,
    settings: { dryRun: true, collectionEnabled: false, killSwitch, minIntervalMs: 750, maxSourcesPerRun: selected.length },
    existingPages: pages,
    now,
    baseline,
    runId: `dry-run-${Date.now()}`,
    fetchImpl: async (url) => {
      const response = await fetch(url, {
        headers: { "User-Agent": UA, Accept: "text/html,application/rss+xml,application/xml;q=0.9,*/*;q=0.5" },
        redirect: "follow",
        signal: AbortSignal.timeout(25_000),
      });
      return {
        ok: response.ok,
        status: response.status,
        url: response.url,
        contentType: response.headers.get("content-type") ?? "",
        text: await response.text(),
      };
    },
  });
  const duplicateSourceOccurrences = result.items.reduce((total, item) =>
    total + item.sources.length - new Set(item.sources.map((source) => source.sourceId)).size, 0);
  return {
    mode: "live-dry-run",
    dryRunNoWrites: true,
    baseline,
    killSwitch,
    userAgent: UA,
    duplicateSourceOccurrences,
    run: result.run,
    items: result.items.map((item) => ({
      title: item.title,
      link: item.link,
      publishedAt: item.publishedAt,
      deadline: item.deadline,
      type: item.type,
      bodyName: item.bodyName,
      official: item.official,
      status: item.status,
      trust: officialLabel(item),
      sources: item.sources.map((source) => source.sourceId),
      match: item.match,
      usefulnessScore: item.usefulnessScore,
    })),
  };
}

const output = live ? await liveMode() : fixtureMode();
console.log(JSON.stringify(output, null, 2));
