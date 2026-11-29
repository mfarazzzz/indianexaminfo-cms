// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  bodyName,
  dedupeCandidates,
  detectChanges,
  detectType,
  extractNoticeLinks,
  extractPageFacts,
  factsHash,
  inferDeadline,
  isTestContent,
  matchExisting,
  normalizeUrl,
  officialLabel,
  rankWatchPages,
  sortRadarItems,
  usefulnessScore,
} from "./core.mjs";
import { buildFixtureCandidates, RADAR_EXISTING_PAGES } from "./fixtures";
import type { RadarCandidate, RadarPageFacts } from "./types";

const NOW = "2026-11-29T00:00:00.000Z";
const candidate = (over: Partial<RadarCandidate> = {}): RadarCandidate => ({
  sourceId: "source-1",
  sourceKind: "official",
  sourceName: "Official body",
  sourceBody: "Official body",
  sourceRegion: "India",
  title: "SSC CGL 2026 Admit Card",
  link: "https://ssc.gov.in/notices/cgl-admit-card.pdf",
  publishedAt: "2026-11-28T10:00:00.000Z",
  ...over,
});

describe("radar source facts and type guessing", () => {
  it("uses the real saved P1 snapshots, not invented feed text", () => {
    const candidates = buildFixtureCandidates();
    expect(candidates.length).toBeGreaterThan(30);
    expect(candidates.some((row) => row.sourceId === "indian-express-education" && row.title.includes("CAT 2026"))).toBe(true);
    expect(candidates.some((row) => row.sourceId === "upmsp" && row.link.includes("Notification_Centre_26112026.pdf"))).toBe(true);
  });

  it("reads a notice date from its table row without storing prose", () => {
    const rows = extractNoticeLinks(
      "<main><table><tr><td><a href=\"/result.pdf\">SSC CGL Result</a></td><td>28/11/2026</td></tr></table></main>",
      "https://ssc.gov.in/",
    );
    expect(rows).toEqual([{ title: "SSC CGL Result", link: "https://ssc.gov.in/result.pdf", publishedAt: "2026-11-28T00:00:00.000Z" }]);
  });

  it("normalizes links and removes tracking parameters", () => {
    expect(normalizeUrl("HTTPS://SSC.GOV.IN/notices/cgl/?utm_source=radar&x=1#section"))
      .toBe("https://ssc.gov.in/notices/cgl?x=1");
    expect(normalizeUrl("https://user:pass@ssc.gov.in/notice?token=redacted&api_key=redacted&x=1"))
      .toBe("https://ssc.gov.in/notice?x=1");
  });

  it("guesses the required item types and extracts a body name", () => {
    expect(detectType("SSC CGL 2026 Admit Card")).toBe("admit_card");
    expect(detectType("UP Police Recruitment 2026 apply online")).toBe("new_vacancy");
    expect(detectType("UPSC pushes uniform recruitment standards")).toBe("other");
    expect(detectType("Rank lists issued for posts without vacancies")).toBe("other");
    expect(detectType("NEET UG answer key 2026")).toBe("answer_key");
    expect(detectType("Board result 2026")).toBe("result");
    expect(detectType("Exam date extended")).toBe("date_change");
    expect(detectType("Notification corrigendum")).toBe("corrigendum");
    expect(detectType("Notice withdrawn")).toBe("notice_withdrawn");
    expect(detectType("परीक्षा परिणाम")).toBe("result");
    expect(dedupeCandidates([candidate({ title: "Download", link: "https://board.example/result/2026" })], { now: NOW })[0].type).toBe("result");
    expect(bodyName("SSC CGL 2026 Admit Card")).toContain("ssc cgl");
    expect(bodyName("SSC CGL 2026 Admit Card")).not.toContain("admit card");
    expect(inferDeadline("SSC CGL 2026 apply by 02/12/2026")).toBe("2026-12-02T00:00:00.000Z");
    expect(inferDeadline("SSC CGL 2026 Admit Card")).toBeNull();
  });
});

describe("radar deduplication and official trust", () => {
  it("merges the same notice from five sites into one item with five sources", () => {
    const rows = [
      candidate(),
      candidate({ sourceId: "news-1", sourceKind: "news", sourceName: "News", link: "https://news.example/cgl?utm_source=x" }),
      candidate({ sourceId: "agg-1", sourceKind: "aggregator", sourceName: "Aggregator 1", link: "https://agg.example/one" }),
      candidate({ sourceId: "agg-2", sourceKind: "aggregator", sourceName: "Aggregator 2", link: "https://agg.example/two" }),
      candidate({ sourceId: "agg-3", sourceKind: "aggregator", sourceName: "Aggregator 3", link: "https://agg.example/three" }),
    ];
    const items = dedupeCandidates(rows, { now: NOW });
    expect(items).toHaveLength(1);
    expect(items[0].sources).toHaveLength(5);
    expect(items[0].official).toBe(true);
    expect(items[0].link).toBe("https://ssc.gov.in/notices/cgl-admit-card.pdf");
    expect(Object.keys(items[0])).not.toContain("body");
    expect(Object.keys(items[0])).not.toContain("content");
  });

  it("marks aggregator-only items unconfirmed", () => {
    const item = dedupeCandidates([candidate({ sourceKind: "aggregator", sourceId: "agg", link: "https://agg.example/cgl" })], { now: NOW })[0];
    expect(item.official).toBe(false);
    expect(officialLabel(item)).toBe("unconfirmed - find the official notice");
  });

  it("keeps one source occurrence when the same site links the same notice twice", () => {
    const items = dedupeCandidates([
      candidate({ link: "https://official.example/notice?a=1" }),
      candidate({ link: "https://official.example/notice?a=2" }),
    ], { now: NOW });
    expect(items).toHaveLength(1);
    expect(items[0].sources).toHaveLength(1);
  });

  it("does not merge unrelated notices that share a generic title", () => {
    const items = dedupeCandidates([
      candidate({ title: "Download", link: "https://upmsp.edu.in/one.pdf" }),
      candidate({ title: "Download", link: "https://upmsp.edu.in/two.pdf" }),
    ], { now: NOW });
    expect(items).toHaveLength(2);
    expect(new Set(items.map((item) => item.fingerprint)).size).toBe(2);
  });

  it("refuses test content", () => {
    expect(isTestContent("ZZ-test fixture record", "zz-test-record")).toBe(true);
    expect(isTestContent("SSC CGL 2026", "ssc-cgl")).toBe(false);
    const items = dedupeCandidates([candidate({ title: "ZZ-test radar fixture", link: "https://ssc.gov.in/zz-test" })], { now: NOW });
    expect(items).toEqual([]);
  });
});

describe("radar matching and usefulness", () => {
  it("matches an exact stored official URL with highest confidence", () => {
    const item = dedupeCandidates([candidate({ link: "https://ssc.gov.in/" })], { now: NOW })[0];
    expect(matchExisting(item, RADAR_EXISTING_PAGES)).toMatchObject({ pageId: "exam-ssc-cgl", confidence: 0.98 });
  });

  it("matches a normalized exam name and rejects weak overlap", () => {
    const exact = dedupeCandidates([candidate({ title: "SSC CGL 2026 Result", link: "https://news.example/result" })], { now: NOW })[0];
    expect(matchExisting(exact, RADAR_EXISTING_PAGES)?.pageId).toBe("exam-ssc-cgl");
    const weak = dedupeCandidates([candidate({ title: "Local sports meet result", link: "https://news.example/sports" })], { now: NOW })[0];
    expect(matchExisting(weak, RADAR_EXISTING_PAGES)).toBeNull();
  });

  it("ranks official, high-traffic and near-deadline items first", () => {
    const official = dedupeCandidates([candidate({ deadline: "2026-12-01" })], { now: NOW })[0];
    const aggregator = dedupeCandidates([candidate({ sourceKind: "aggregator", sourceId: "agg", title: "Other vacancy 2026", link: "https://agg.example/other" })], { now: NOW })[0];
    const officialScore = usefulnessScore(official, null, RADAR_EXISTING_PAGES, NOW);
    const aggregatorScore = usefulnessScore(aggregator, null, RADAR_EXISTING_PAGES, NOW);
    expect(officialScore).toBeGreaterThan(aggregatorScore);
    const near = { ...official, deadline: "2026-12-01" };
    const later = { ...official, deadline: "2026-12-20" };
    expect(usefulnessScore(near, null, RADAR_EXISTING_PAGES, NOW))
      .toBeGreaterThan(usefulnessScore(later, null, RADAR_EXISTING_PAGES, NOW));
    expect(sortRadarItems([
      { ...aggregator, usefulnessScore: aggregatorScore },
      { ...official, usefulnessScore: officialScore },
    ])[0].official).toBe(true);
  });

  it("watches the top-20 traffic pages first and excludes pages without official links", () => {
    const pages = Array.from({ length: 25 }, (_, index) => ({
      id: `page-${index}`,
      kind: "exam" as const,
      slug: `page-${index}`,
      name: `Page ${index}`,
      pillar: "government-exam",
      officialUrl: index === 24 ? null : `https://official.example/${index}`,
      published: true,
      verified: index < 5,
      clicks: index,
    }));
    const ranked = rankWatchPages(pages);
    expect(ranked).toHaveLength(20);
    expect(ranked[0].id).toBe("page-23");
    expect(ranked.some((page) => page.id === "page-24")).toBe(false);
  });
});

describe("radar change detection", () => {
  const page = RADAR_EXISTING_PAGES[0];
  const previous: RadarPageFacts = {
    dates: [{ label: "Application end date", value: "30/11/2026" }],
    links: [{ label: "Official notification", url: "https://ssc.gov.in/notice.pdf" }],
    status: "live",
  };

  it("flags result/admit-card links and changed dates with field-level facts", () => {
    const next: RadarPageFacts = {
      dates: [{ label: "Application end date", value: "02/12/2026" }],
      links: [
        ...previous.links,
        { label: "SSC CGL Admit Card", url: "https://ssc.gov.in/admit-card.pdf" },
      ],
      status: "live",
    };
    const changes = detectChanges(previous, next, page, "https://ssc.gov.in/", NOW);
    expect(changes.some((change) => change.type === "admit_card" && change.fieldName === "admit_card_url")).toBe(true);
    expect(changes.some((change) => change.type === "date_change" && change.previousValue === "30/11/2026" && change.nextValue === "02/12/2026")).toBe(true);
  });

  it("flags a dead official link without claiming the exam was cancelled", () => {
    const changes = detectChanges(previous, { dates: previous.dates, links: previous.links, status: "dead" }, page, "https://ssc.gov.in/", NOW);
    expect(changes).toHaveLength(1);
    expect(changes[0].type).toBe("link_dead");
    expect(changes[0].fieldName).toBe("official_url");
  });

  it("does not call a rotated notice list a dead official link", () => {
    const next: RadarPageFacts = { dates: previous.dates, links: [], status: "live" };
    expect(detectChanges(previous, next, page, "https://ssc.gov.in/", NOW)).toEqual([]);
  });

  it("ignores footer years, navigation result links and layout-only changes", () => {
    const html = (year: string, klass: string) => `
      <nav><a href="/result">Result</a></nav>
      <main class="${klass}"><h1>SSC CGL</h1><a href="/notice.pdf">Official notification</a></main>
      <footer>Copyright ${year}</footer>`;
    const before = extractPageFacts(html("2025", "one"), "https://ssc.gov.in/");
    const after = extractPageFacts(html("2026", "two"), "https://ssc.gov.in/");
    expect(factsHash(before)).toBe(factsHash(after));
    expect(detectChanges(before, after, page, "https://ssc.gov.in/", NOW)).toEqual([]);
  });
});
