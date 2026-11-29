// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { collectSources, watchPages } from "./collector.mjs";
import { extractPageFacts, factsHash } from "./core.mjs";
import { buildFixtureCandidates, RADAR_SOURCES } from "./fixtures";
import type { ExistingPage, RadarFixtureResponse, RadarSource } from "./types";

const source = (id: string, over: Partial<RadarSource> = {}): RadarSource => ({
  id,
  name: id,
  kind: "official",
  region: "India",
  body: id,
  url: `https://${id}.example/`,
  feedUrl: null,
  checkEveryHours: 6,
  enabled: true,
  usability: "usable",
  ...over,
});

const rss = (title: string, link: string) => `<?xml version="1.0"?><rss><channel><item><title>${title}</title><link>${link}</link><pubDate>Sat, 28 Nov 2026 10:00:00 +0000</pubDate></item></channel></rss>`;
const response = (url: string, text: string, contentType = "application/rss+xml"): RadarFixtureResponse => ({
  ok: true, status: 200, url, contentType, text,
});

describe("radar collector", () => {
  it("collects facts, isolates a dead source and reports partial health", async () => {
    const fetchImpl = vi.fn(async (url: string) => {
      if (url.includes("down")) throw new Error("fetch failed");
      return response(url, rss("SSC CGL 2026 Admit Card", "https://ssc.gov.in/admit-card.pdf"));
    });
    const result = await collectSources({
      sources: [source("good", { feedUrl: "https://good.example/feed/" }), source("down", { feedUrl: "https://down.example/feed/" })],
      fetchImpl,
      sleepImpl: async () => {},
      settings: { dryRun: true, minIntervalMs: 0 },
      now: "2026-11-29T00:00:00.000Z",
    });
    expect(result.run.status).toBe("partial");
    expect(result.run.requestCount).toBe(2);
    expect(result.run.errorCount).toBe(1);
    expect(result.run.sources.find((row) => row.sourceId === "down")?.status).toBe("http_error");
    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toMatchObject({ title: "SSC CGL 2026 Admit Card", type: "admit_card", official: true });
    expect(JSON.stringify(result.items)).not.toContain("<description>");
  });

  it("records the first run as a silent baseline and only later items as new", async () => {
    const oldItem = rss("SSC CGL 2026 Result", "https://ssc.gov.in/result.pdf");
    const newItem = rss("SSC CGL 2026 Admit Card", "https://ssc.gov.in/admit-card.pdf");
    const xml = (items: string) => `<?xml version="1.0"?><rss><channel>${items}</channel></rss>`;
    const sourceRow = source("official", { feedUrl: "https://official.example/feed/" });
    const first = await collectSources({
      sources: [sourceRow],
      fetchImpl: async (url: string) => response(url, xml(oldItem)),
      sleepImpl: async () => {},
      settings: { dryRun: true, minIntervalMs: 0 },
      baseline: true,
      now: "2026-11-29T00:00:00.000Z",
    });
    expect(first.run.baseline).toBe(true);
    expect(first.run.itemCount).toBe(0);
    expect(first.run.baselineItemCount).toBe(1);
    expect(first.items[0].status).toBe("seen");
    expect(first.dismissedFingerprints).toEqual([]);

    const second = await collectSources({
      sources: [sourceRow],
      fetchImpl: async (url: string) => response(url, xml(oldItem + newItem)),
      sleepImpl: async () => {},
      settings: { dryRun: true, minIntervalMs: 0 },
      previousItems: first.items,
      now: "2026-11-29T01:00:00.000Z",
    });
    expect(second.run.itemCount).toBe(1);
    expect(second.items.find((item) => item.title === "SSC CGL 2026 Result")?.status).toBe("seen");
    expect(second.items.find((item) => item.title === "SSC CGL 2026 Admit Card")?.status).toBe("new");
    expect(second.dismissedFingerprints).toEqual([]);
  });

  it("stops immediately when the kill switch is on", async () => {
    const fetchImpl = vi.fn();
    const result = await collectSources({
      sources: [source("good")], fetchImpl, settings: { killSwitch: true, dryRun: true },
    });
    expect(result.run.status).toBe("killed");
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("observes a live kill switch before the next source request", async () => {
    let killed = false;
    const fetchImpl = vi.fn(async (url: string) => {
      killed = true;
      return response(url, rss("SSC CGL Result 2026", "https://ssc.gov.in/result.pdf"));
    });
    const result = await collectSources({
      sources: [source("one"), source("two")],
      fetchImpl,
      sleepImpl: async () => {},
      isKillSwitch: () => killed,
      settings: { dryRun: true, minIntervalMs: 0 },
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(result.run.status).toBe("killed");
    expect(result.run.killSwitch).toBe(true);
    expect(result.run.sources[1].status).toBe("killed");
  });

  it("enforces the per-run request budget before the next source", async () => {
    const fetchImpl = vi.fn(async (url: string) => response(url, rss("SSC CGL Result 2026", "https://ssc.gov.in/result.pdf")));
    const result = await collectSources({
      sources: [source("one"), source("two")], fetchImpl, sleepImpl: async () => {},
      settings: { dryRun: true, perRunRequestBudget: 1, minIntervalMs: 0 },
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(result.run.status).toBe("budget_exhausted");
    expect(result.run.budgetExhausted).toBe(true);
    expect(result.run.sources[1].status).toBe("budget_exhausted");
  });

  it("enforces the daily request budget", async () => {
    const fetchImpl = vi.fn();
    const result = await collectSources({
      sources: [source("one")], fetchImpl, settings: { dryRun: true, dailyRequestBudget: 5 }, requestsUsedToday: 5,
    });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(result.run.status).toBe("budget_exhausted");
  });

  it("rate-limits between source requests", async () => {
    const sleepImpl = vi.fn(async () => {});
    await collectSources({
      sources: [source("one"), source("two")],
      fetchImpl: async (url: string) => response(url, rss("SSC CGL Result 2026", "https://ssc.gov.in/result.pdf")),
      sleepImpl,
      settings: { dryRun: true, minIntervalMs: 750 },
    });
    expect(sleepImpl).toHaveBeenCalledWith(750);
    expect(sleepImpl).toHaveBeenCalledTimes(2);
  });

  it("checks only sources whose managed interval has elapsed", async () => {
    const fetchImpl = vi.fn(async (url: string) => response(url, rss("SSC CGL Result 2026", "https://ssc.gov.in/result.pdf")));
    const result = await collectSources({
      sources: [
        source("recent", { lastCheckedAt: "2026-11-28T23:00:00.000Z" }),
        source("due", { lastCheckedAt: "2026-11-28T16:00:00.000Z" }),
      ],
      fetchImpl,
      sleepImpl: async () => {},
      settings: { dryRun: true, minIntervalMs: 0 },
      now: "2026-11-29T00:00:00.000Z",
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl).toHaveBeenCalledWith("https://due.example/");
    expect(result.run.sources.map((row) => row.sourceId)).toEqual(["due"]);
  });

  it("extracts a near deadline for usefulness ranking", async () => {
    const result = await collectSources({
      sources: [source("official", { feedUrl: "https://official.example/feed/" })],
      fetchImpl: async (url: string) => response(url, rss("SSC CGL 2026 apply by 02/12/2026", "https://ssc.gov.in/notice.pdf")),
      sleepImpl: async () => {},
      settings: { dryRun: true, minIntervalMs: 0 },
      now: "2026-11-29T00:00:00.000Z",
    });
    expect(result.items[0].deadline).toBe("2026-12-02T00:00:00.000Z");
  });

  it("skips sources blocked by robots or terms without fetching", async () => {
    const fetchImpl = vi.fn();
    const result = await collectSources({
      sources: [
        source("robots", { robots: { status: 200, disallowAll: true } }),
        source("terms", { terms: { status: 200, explicitProhibition: true } }),
      ],
      fetchImpl,
      settings: { dryRun: true },
    });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(result.run.sources.every((row) => row.status === "skipped")).toBe(true);
  });

  it("caps fresh editor items and remembers dismissals", async () => {
    const rows = buildFixtureCandidates().filter((row) => row.sourceId === "indian-express-education");
    const xml = `<?xml version="1.0"?><rss><channel>${rows.map((row) => `<item><title>${row.title}</title><link>${row.link}</link><pubDate>Sat, 28 Nov 2026 10:00:00 +0000</pubDate></item>`).join("")}</channel></rss>`;
    const first = await collectSources({
      sources: [source("news", { kind: "news", feedUrl: "https://news.example/feed/" })],
      fetchImpl: async (url: string) => response(url, xml),
      sleepImpl: async () => {},
      settings: { dryRun: true, dailyItemCap: 2, minIntervalMs: 0 },
      now: "2026-11-29T00:00:00.000Z",
    });
    expect(first.run.itemCount).toBe(2);
    expect(first.items).toHaveLength(2);
    const dismissed = first.items[0].fingerprint;
    const second = await collectSources({
      sources: [source("news", { kind: "news", feedUrl: "https://news.example/feed/" })],
      fetchImpl: async (url: string) => response(url, xml),
      sleepImpl: async () => {},
      settings: { dryRun: true, dailyItemCap: 10, minIntervalMs: 0 },
      dismissedFingerprints: [dismissed],
      previousItems: first.items,
      now: "2026-11-29T01:00:00.000Z",
    });
    expect(second.items.find((item) => item.fingerprint === dismissed)?.status).toBe("dismissed");
    expect(second.dismissedFingerprints).toContain(dismissed);
  });

  it("refuses stale feed items and source noise", async () => {
    const xml = `<rss><channel><item><title>Hello world!</title><link>https://official.example/hello-world</link><pubDate>Sat, 28 Nov 2026 10:00:00 +0000</pubDate></item><item><title>Old result</title><link>https://official.example/old</link><pubDate>Sat, 01 Jan 2020 10:00:00 +0000</pubDate></item></channel></rss>`;
    const result = await collectSources({
      sources: [source("official", { feedUrl: "https://official.example/feed/" })],
      fetchImpl: async (url: string) => response(url, xml),
      sleepImpl: async () => {},
      settings: { dryRun: true, minIntervalMs: 0 },
      now: "2026-11-29T00:00:00.000Z",
    });
    expect(result.items).toEqual([]);
    expect(result.run.sources[0].itemCount).toBe(0);
  });

  it("never logs secret-bearing error text", async () => {
    const result = await collectSources({
      sources: [source("secret")],
      fetchImpl: async () => { throw new Error("request failed with token super-secret-value"); },
      settings: { dryRun: true, minIntervalMs: 0 },
    });
    expect(JSON.stringify(result.run)).not.toContain("super-secret-value");
    expect(result.run.sources[0].errorMessage).toBe("source request failed");
  });

  it("does not fetch when scheduled collection is enabled but dry-run is off and collection is off", async () => {
    const fetchImpl = vi.fn();
    const result = await collectSources({
      sources: [source("one")], fetchImpl, settings: { dryRun: false, collectionEnabled: false },
    });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(result.run.status).toBe("killed");
  });

  it("watches official pages and emits only fact changes", async () => {
    const page: ExistingPage = { id: "exam-1", kind: "exam", slug: "ssc-cgl", name: "SSC CGL 2026", pillar: "government-exam", officialUrl: "https://ssc.gov.in/", published: true, verified: true, clicks: 100 };
    const oldHtml = `<main><a href="/notice.pdf">Official notification</a></main><footer>2025</footer>`;
    const newHtml = `<main><a href="/notice.pdf">Official notification</a><a href="/result.pdf">SSC CGL Result</a></main><footer>2026</footer>`;
    const oldFacts = extractPageFacts(oldHtml, "https://ssc.gov.in/");
    const result = await watchPages({
      pages: [page],
      fetchImpl: async (url: string) => response(url, newHtml, "text/html"),
      sleepImpl: async () => {},
      settings: { dryRun: true, minIntervalMs: 0 },
      previousSnapshots: [{ pageKind: page.kind, pageId: page.id, officialUrl: "https://ssc.gov.in/", factsHash: factsHash(oldFacts), facts: oldFacts, httpStatus: 200, checkedAt: "2026-11-28T00:00:00.000Z" }],
      now: "2026-11-29T00:00:00.000Z",
    });
    expect(result.changes.some((change) => change.type === "result" && change.fieldName === "result_url")).toBe(true);
    expect(result.snapshots).toHaveLength(1);
  });

  it("flags a dead official link without failing other watched pages", async () => {
    const pages: ExistingPage[] = [
      { id: "dead", kind: "exam", slug: "dead", name: "Dead", pillar: "government-exam", officialUrl: "https://dead.example/", published: true, verified: true },
      { id: "live", kind: "exam", slug: "live", name: "Live", pillar: "government-exam", officialUrl: "https://live.example/", published: true, verified: true },
    ];
    const result = await watchPages({
      pages,
      fetchImpl: async (url: string) => url.includes("dead")
        ? { ok: false, status: 404, url, contentType: "text/html", text: "" }
        : response(url, `<main><h1>Notice</h1></main>`, "text/html"),
      sleepImpl: async () => {},
      settings: { dryRun: true, minIntervalMs: 0 },
      now: "2026-11-29T00:00:00.000Z",
    });
    expect(result.run.status).toBe("partial");
    expect(result.snapshots.find((snapshot) => snapshot.pageId === "dead")?.facts.status).toBe("dead");
    expect(result.snapshots.find((snapshot) => snapshot.pageId === "live")?.facts.status).toBe("live");
  });

  it("observes a live kill switch before the next page request", async () => {
    let killed = false;
    const pages: ExistingPage[] = ["one", "two"].map((id) => ({
      id, kind: "exam", slug: id, name: id, pillar: "government-exam", officialUrl: `https://${id}.example/`, published: true, verified: true,
    }));
    const fetchImpl = vi.fn(async (url: string) => {
      killed = true;
      return response(url, `<main><h1>Notice</h1></main>`, "text/html");
    });
    const result = await watchPages({
      pages,
      fetchImpl,
      sleepImpl: async () => {},
      isKillSwitch: () => killed,
      settings: { dryRun: true, minIntervalMs: 0 },
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(result.run.status).toBe("killed");
    expect(result.run.killSwitch).toBe(true);
    expect(result.snapshots).toHaveLength(1);
  });

  it("can run the working exam watch without vacancy rows", async () => {
    const pages: ExistingPage[] = [
      { id: "exam", kind: "exam", slug: "exam", name: "Exam", pillar: "government-exam", officialUrl: "https://exam.example/", published: true, verified: true },
      { id: "vacancy", kind: "vacancy", slug: "vacancy", name: "Vacancy", pillar: "sarkari-naukri", officialUrl: "https://vacancy.example/", published: true, verified: true },
    ];
    const fetchImpl = vi.fn(async (url: string) => response(url, `<main><h1>Notice</h1></main>`, "text/html"));
    const result = await watchPages({
      pages,
      kind: "exam",
      fetchImpl,
      sleepImpl: async () => {},
      settings: { dryRun: true, minIntervalMs: 0 },
      now: "2026-11-29T00:00:00.000Z",
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl).toHaveBeenCalledWith("https://exam.example/");
    expect(result.snapshots[0].pageKind).toBe("exam");
  });

  it("watches the highest-traffic top-20 pages first", async () => {
    const pages: ExistingPage[] = Array.from({ length: 25 }, (_, index) => ({
      id: `page-${index}`,
      kind: "exam",
      slug: `page-${index}`,
      name: `Page ${index}`,
      pillar: "government-exam",
      officialUrl: index === 24 ? null : `https://official.example/${index}`,
      published: true,
      verified: index < 5,
      clicks: index,
    }));
    const fetchImpl = vi.fn(async (url: string) => response(url, `<main><h1>Notice</h1></main>`, "text/html"));
    const result = await watchPages({
      pages,
      fetchImpl,
      sleepImpl: async () => {},
      settings: { dryRun: true, minIntervalMs: 0 },
      now: "2026-11-29T00:00:00.000Z",
    });
    expect(fetchImpl).toHaveBeenCalledTimes(20);
    expect(fetchImpl.mock.calls[0][0]).toBe("https://official.example/23");
    expect(result.snapshots.some((snapshot) => snapshot.pageId === "page-24")).toBe(false);
  });

  it("stops page watching at the runtime budget", async () => {
    const fetchImpl = vi.fn();
    const result = await watchPages({
      pages: [{ id: "one", kind: "exam", slug: "one", name: "One", pillar: "government-exam", officialUrl: "https://one.example/", published: true, verified: true }],
      fetchImpl,
      settings: { dryRun: true, maxRuntimeSeconds: 0 },
      now: "2026-11-29T00:00:00.000Z",
    });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(result.run.status).toBe("partial");
    expect(result.run.sources[0].errorCode).toBe("RUNTIME_BUDGET");
  });

  it("keeps every audited source off in the fixture registry", () => {
    expect(RADAR_SOURCES).toHaveLength(20);
    expect(RADAR_SOURCES.every((entry) => entry.enabled === false)).toBe(true);
  });
});
