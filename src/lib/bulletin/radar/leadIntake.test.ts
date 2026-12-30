import { describe, expect, it } from "vitest";
import { isDuplicateLead, readLeadsToday, bumpLeadsToday } from "./leadIntake.mjs";
import { manualLeadCandidate } from "./manualLead";
import { dedupeCandidates } from "./core.mjs";
import { buildFixtureInbox, RADAR_SOURCES } from "./fixtures";

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string): string | null => (map.has(key) ? map.get(key)! : null),
    setItem: (key: string, value: unknown): void => { map.set(key, String(value)); },
  };
}

const sources = RADAR_SOURCES;
const now = "2026-12-31T09:00:00.000Z";

function candidate(url = "https://upsc.gov.in/notice-new.pdf") {
  return manualLeadCandidate({ sourceId: "upsc", title: "UPSC New Notice 2026", url, officialConfirmed: true }, sources);
}

describe("owner lead intake (batch 21)", () => {
  it("a fresh lead is not a duplicate of the fixture inbox", () => {
    expect(isDuplicateLead(buildFixtureInbox().items, candidate(), { now })).toBe(false);
  });

  it("the same link twice is a duplicate — it merges, it never doubles", () => {
    const items = buildFixtureInbox().items;
    const first = candidate();
    const merged = dedupeCandidates([first], { now });
    expect(merged).toHaveLength(1);
    // Simulate the row that a first add would have created.
    const created = { ...merged[0], match: null, usefulnessScore: 0 };
    expect(isDuplicateLead([...items, created], candidate(), { now })).toBe(true);
  });

  it("an existing source occurrence link also counts as duplicate", () => {
    const items = buildFixtureInbox().items;
    const existing = items.find((item) => item.sources[0]?.link)!;
    const link = existing.sources[0].link;
    const dup = manualLeadCandidate({ sourceId: "upsc", title: "Same thing, other wording", url: link }, sources);
    expect(isDuplicateLead(items, dup, { now })).toBe(true);
  });

  it("the leads-today counter is per local day and only bumps on new rows", () => {
    const storage = memoryStorage();
    const today = new Date("2026-12-31T09:00:00");
    expect(readLeadsToday(today, storage)).toBe(0);
    expect(bumpLeadsToday(today, storage)).toBe(1);
    expect(bumpLeadsToday(today, storage)).toBe(2);
    expect(readLeadsToday(today, storage)).toBe(2);
    // A different day starts again at zero.
    expect(readLeadsToday(new Date("2027-01-01T09:00:00"), storage)).toBe(0);
  });
});
