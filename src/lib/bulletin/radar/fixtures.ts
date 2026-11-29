import auditJson from "../../../../qa/bulletin-radar/source-audit.json";
import {
  dedupeCandidates,
  detectChanges,
  inferDeadline,
  inferPublishedAt,
  isNoiseCandidate,
  matchExisting,
  sortRadarItems,
  usefulnessScore,
} from "./core.mjs";
import type {
  ExistingPage,
  RadarCandidate,
  RadarInboxData,
  RadarItem,
  RadarPageFacts,
  RadarRun,
  RadarSource,
} from "./types";

type AuditSource = {
  id: string;
  label: string;
  kind: "official" | "news" | "aggregator";
  region: string;
  body: string;
  url: string;
  finalUrl: string;
  checkEveryHours: number;
  status: number;
  usable: boolean;
  offers: "feed" | "page" | "none";
  discoveredFeeds: string[];
  snapshotItems: Array<{ title: string; link: string; date?: string }>;
  capturedAt: string;
  robots: { status: number; disallowAll: boolean; applicableRules?: string[] };
  terms: { status: number | null; url: string; explicitProhibition: boolean };
};

const audit = auditJson as unknown as { sources: AuditSource[] };
const feedFor = (source: AuditSource) => source.discoveredFeeds.find((url) =>
  /^https?:\/\//.test(url) && /\/feed\/?$|rss|atom/i.test(new URL(url).pathname),
) ?? null;

export const RADAR_SOURCES: RadarSource[] = audit.sources.map((source) => ({
  id: source.id,
  name: source.label,
  kind: source.kind,
  region: source.region,
  body: source.body,
  url: source.finalUrl,
  feedUrl: feedFor(source),
  checkEveryHours: source.checkEveryHours,
  enabled: false,
  usability: source.id === "up-police"
    ? "intermittent"
    : !source.usable
      ? "unusable"
      : ["ssc", "raj-board", "sarkariresult", "freejobalert"].includes(source.id)
        ? "conditional"
        : "usable",
  robots: { status: source.robots.status, disallowAll: source.robots.disallowAll, applicableRules: source.robots.applicableRules },
  terms: { status: source.terms.status, url: source.terms.url, explicitProhibition: source.terms.explicitProhibition },
  lastCheckedAt: source.capturedAt,
}));

export const RADAR_EXISTING_PAGES: ExistingPage[] = [
  { id: "exam-ssc-cgl", kind: "exam", slug: "ssc-cgl", name: "SSC CGL 2026", pillar: "government-exam", region: "India", officialUrl: "https://ssc.gov.in/", published: true, verified: true, clicks: 1200 },
  { id: "exam-ibps-rrb", kind: "exam", slug: "ibps-rrb", name: "IBPS RRB 2026", pillar: "government-exam", region: "India", officialUrl: "https://www.ibps.in/", published: true, verified: true, clicks: 640 },
  { id: "exam-nta-net", kind: "exam", slug: "nta-ugc-net", name: "UGC NET 2026", pillar: "government-exam", region: "India", officialUrl: "https://nta.ac.in/", published: true, verified: false, clicks: 430 },
  { id: "vacancy-up-health", kind: "vacancy", slug: "up-swasthya-vibhag-ambulance-driver-2026", name: "UP Health Department 108 Ambulance Driver 2026", pillar: "sarkari-naukri", region: "Uttar Pradesh", officialUrl: null, published: true, verified: false, clicks: 900 },
];

export function buildFixtureCandidates(): RadarCandidate[] {
  return audit.sources.flatMap((source) => source.snapshotItems.flatMap((item) => {
    const publishedAt = item.date ? Date.parse(item.date) > 0 ? new Date(item.date).toISOString() : null : inferPublishedAt(item.title);
    if (isNoiseCandidate(item.title, item.link, publishedAt, source.offers === "feed")) return [];
    return [{
      sourceId: source.id,
      sourceKind: source.kind,
      sourceName: source.label,
      sourceBody: source.body,
      sourceRegion: source.region,
      title: item.title,
      link: item.link,
      publishedAt,
      deadline: inferDeadline(item.title),
    }];
  }));
}

export function buildFixtureItems(now = "2026-11-29T00:00:00.000Z"): RadarItem[] {
  return sortRadarItems(dedupeCandidates(buildFixtureCandidates(), { now }).map((item) => {
    const match = matchExisting(item, RADAR_EXISTING_PAGES);
    return { ...item, match, usefulnessScore: usefulnessScore(item, match, RADAR_EXISTING_PAGES, now) };
  }));
}

function fixtureRun(baselineItemCount = 0): RadarRun {
  const sourceRuns = audit.sources.map((source) => ({
    sourceId: source.id,
    status: source.usable ? "ok" as const : source.status === 0 ? "timeout" as const : "http_error" as const,
    httpStatus: source.status || null,
    requestCount: 1,
    itemCount: source.snapshotItems.length,
    errorCode: source.usable ? null : source.status === 0 ? "TIMEOUT" : `HTTP_${source.status}`,
    errorMessage: source.usable ? null : source.status === 0 ? "source timed out" : `source returned HTTP ${source.status}`,
    durationMs: 1,
  }));
  return {
    id: "fixture-run-2026-11-29",
    startedAt: "2026-11-29T00:00:00.000Z",
    finishedAt: "2026-11-29T00:01:00.000Z",
    status: "partial",
    dryRun: true,
    killSwitch: false,
    baseline: true,
    requestCount: sourceRuns.length,
    itemCount: 1,
    baselineItemCount,
    errorCount: sourceRuns.filter((row) => row.errorCode).length,
    budgetExhausted: false,
    sources: sourceRuns,
  };
}

function fixtureChanges(): RadarInboxData["changes"] {
  const previous: RadarPageFacts = { dates: [], links: [], status: "live" };
  const next: RadarPageFacts = {
    dates: [],
    links: [{ label: "IBPS RRB Pre Admit Card 2026", url: "https://www.sarkariresult.com/2026/ibps-rrb-15th-august26/" }],
    status: "live",
  };
  const page = RADAR_EXISTING_PAGES.find((entry) => entry.id === "exam-ibps-rrb")!;
  return detectChanges(previous, next, page, next.links[0].url, "2026-11-29T00:00:00.000Z")
    .map((change) => ({ ...change, official: false }));
}

export function buildFixtureInbox(): RadarInboxData {
  const items = buildFixtureItems();
  const freshIndex = items.findIndex((item) => item.official);
  const fresh = { ...items[freshIndex], status: "new" as const, firstSeenAt: "2026-11-29T02:00:00.000Z", lastSeenAt: "2026-11-29T02:00:00.000Z" };
  const baseline = items.filter((_, index) => index !== freshIndex).map((item) => ({ ...item, status: "seen" as const }));
  return {
    items: sortRadarItems([...baseline, fresh]),
    changes: fixtureChanges(),
    runs: [fixtureRun(baseline.length)],
    sources: RADAR_SOURCES,
    dismissedFingerprints: [],
    lastVisitAt: "2026-11-29T01:00:00.000Z",
    baselineComplete: true,
    existingPages: RADAR_EXISTING_PAGES,
    trafficAvailable: false,
    settings: {
      killSwitch: false,
      dryRun: true,
      collectionEnabled: false,
      dailyRequestBudget: 2500,
      perRunRequestBudget: 150,
      dailyItemCap: 25,
      maxSourcesPerRun: 8,
      maxRuntimeSeconds: 120,
      minIntervalMs: 750,
    },
    requestsUsedToday: 0,
  };
}
