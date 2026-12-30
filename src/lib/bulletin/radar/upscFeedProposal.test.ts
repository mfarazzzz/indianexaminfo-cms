// @vitest-environment node
// Batch 21 item 2 mirror test: the saved UPSC RSS sample must parse through the CMS
// core.mjs mirror exactly as it did through the deployed collector copy — 2 accepted,
// zero malformed/1970 rows — and the proposed source row must stay data-only.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { parseFeedItems } from "./core.mjs";

const sample = readFileSync(resolve(__dirname, "../../../../qa/bulletin-watchman/feeds/upsc-rss-20261231.xml"), "utf8");
const proposal = readFileSync(resolve(__dirname, "../../../../supabase/proposed/20261231_radar_upsc_feed_PROPOSAL.sql"), "utf8");

describe("UPSC RSS sample vs deployed parser (batch 21)", () => {
  it("raw sample really carries the malformed 1970 duplicate blocks", () => {
    const rawItems = [...sample.matchAll(/<item\b[^>]*>/gi)];
    expect(rawItems.length).toBe(4);
    expect(sample).toContain("Thu, 01 Jan 1970");
  });

  it("parser accepts only the two well-formed items", () => {
    const rows = parseFeedItems(sample, "https://www.upsc.gov.in/rss-feed");
    expect(rows).toHaveLength(2);
    expect(rows.every((row) => Boolean(row.title) && Boolean(row.link))).toBe(true);
    // Real feed titles are the channel name; the distinguishing fact is the PDF link.
    expect(rows.map((row) => row.link).sort()).toEqual([
      "https://www.upsc.gov.in/uploads/2026/12/AdvtNo-15-2026-Engl-111226.pdf",
      "https://www.upsc.gov.in/uploads/2026/12/AdvtNo-16-2026-Engl-241226.pdf",
    ]);
    expect(rows.every((row) => row.publishedAt && !row.publishedAt.startsWith("1970"))).toBe(true);
  });

  it("no 1970/epoch row and no empty link ever leaks through", () => {
    const rows = parseFeedItems(sample, "https://www.upsc.gov.in/rss-feed");
    expect(rows.some((row) => (row.publishedAt ?? "").startsWith("1970"))).toBe(false);
    expect(rows.some((row) => !row.link || !row.title)).toBe(false);
  });
});

describe("UPSC feed proposal SQL stays a proposal (batch 21)", () => {
  it("is marked proposal-only and touches no functions or schedules", () => {
    expect(proposal).toContain("PROPOSAL ONLY");
    expect(proposal).not.toMatch(/CREATE (OR REPLACE )?FUNCTION/i);
    expect(proposal).not.toMatch(/cron\.schedule/i);
    expect(proposal).not.toMatch(/ALTER TABLE/i);
  });

  it("sets the verified feed url but never enables the source", () => {
    expect(proposal).toContain("feed_url         = 'https://www.upsc.gov.in/rss-feed'");
    expect(proposal).not.toMatch(/enabled\s*=\s*true/i);
  });
});
