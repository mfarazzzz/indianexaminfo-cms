import { describe, expect, it } from "vitest";
import { dedupeCandidates } from "./core.mjs";
import { addManualLead, manualLeadCandidate } from "./manualLead";
import { RADAR_SOURCES } from "./fixtures";
import type { RadarCandidate } from "./types";

const NOW = "2026-11-29T02:00:00.000Z";
const official = RADAR_SOURCES.find((source) => source.id === "upsc")!;
const news = RADAR_SOURCES.find((source) => source.id === "indian-express-education")!;
const candidate = (over: Partial<RadarCandidate> = {}): RadarCandidate => ({
  sourceId: "agg",
  sourceKind: "aggregator",
  sourceName: "Aggregator",
  sourceBody: "Aggregator",
  sourceRegion: "India",
  title: "UPSC Civil Services Notification 2026",
  link: "https://upsc.gov.in/notice.pdf",
  publishedAt: "2026-11-28T10:00:00.000Z",
  ...over,
});

describe("manual radar leads", () => {
  it("stores only title/link/date facts from pasted text", () => {
    const lead = manualLeadCandidate({
      sourceId: official.id,
      text: "UPSC Civil Services Notification 2026\nThis long notice body must never be stored.",
    }, RADAR_SOURCES);
    expect(lead.title).toBe("UPSC Civil Services Notification 2026");
    expect(lead.link).toBe("https://www.upsc.gov.in/");
    expect(lead.official).toBe(false);
    expect(lead).not.toHaveProperty("text");
    expect(lead).not.toHaveProperty("body");
    expect(JSON.stringify(lead)).not.toContain("long notice body");
  });

  it("merges the same official link into one item and upgrades trust", () => {
    const existing = dedupeCandidates([candidate()], { now: NOW })[0];
    const lead = manualLeadCandidate({ sourceId: official.id, url: existing.link, officialConfirmed: true }, RADAR_SOURCES);
    const merged = addManualLead([existing], lead, { now: NOW, matchByLink: true });
    expect(merged).toHaveLength(1);
    expect(merged[0].sources).toHaveLength(2);
    expect(merged[0].official).toBe(true);
    expect(merged[0].status).toBe(existing.status);
  });

  it("requires human confirmation before an official-source manual lead is trusted", () => {
    const lead = manualLeadCandidate({ sourceId: official.id, title: "UPSC notice", url: "https://upsc.gov.in/notice.pdf" }, RADAR_SOURCES);
    const items = addManualLead([], lead, { now: NOW });
    expect(items[0].official).toBe(false);
  });

  it("keeps news/search manual leads unconfirmed", () => {
    const lead = manualLeadCandidate({ sourceId: news.id, title: "UPSC update", url: "https://indianexpress.com/article/example" }, RADAR_SOURCES);
    const items = addManualLead([], lead, { now: NOW });
    expect(items[0].official).toBe(false);
  });

  it("does not merge different text-only leads merely because they share a source root", () => {
    const first = manualLeadCandidate({ sourceId: official.id, text: "UPSC Engineering Services 2026" }, RADAR_SOURCES);
    const second = manualLeadCandidate({ sourceId: official.id, text: "UPSC Combined Geo Scientist 2026" }, RADAR_SOURCES);
    const items = addManualLead(addManualLead([], first, { now: NOW, matchByLink: false }), second, { now: NOW, matchByLink: false });
    expect(items).toHaveLength(2);
  });

  it("refuses test content", () => {
    const lead = manualLeadCandidate({ sourceId: official.id, title: "ZZ-test radar fixture", url: "https://upsc.gov.in/zz-test" }, RADAR_SOURCES);
    expect(() => addManualLead([], lead, { now: NOW })).toThrow(/test content/i);
  });
});
