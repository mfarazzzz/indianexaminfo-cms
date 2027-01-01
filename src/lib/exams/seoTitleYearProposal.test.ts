// @vitest-environment node
/**
 * seoTitleYearProposal.test.ts — locks the shape of the unapplied 2027-01-01 seo_title
 * proposal (supabase/proposed/20270101_seo_title_year_mismatch_PROPOSAL.sql).
 *
 * The file is a PROPOSAL: nothing in it may run until the owner says APPLY SEO TITLE FIXES.
 * These tests do not touch the database. They assert the invariants that make the statement
 * safe to run later: exactly five rows, the same five manifest triples in every block, the
 * recorded fingerprints present verbatim, the change guarded on the before-value, the
 * rollback guarded on the after-value, a forced-abort proof, and no DDL or row-count change.
 * If anyone edits a title or adds a sixth slug, this fails in CI rather than in production.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const SQL = readFileSync(
  resolve(__dirname, "../../../supabase/proposed/20270101_seo_title_year_mismatch_PROPOSAL.sql"),
  "utf8",
);

const SLUGS = ["rrb-alp", "rrb-je", "rrb-ntpc", "up-board-class-10", "up-deled-entrance"];
const OUTSIDE_FP = "4437e6900bf088576e87080043c334afde4f45fd244c3f0925761671e3667908";
const MANIFEST_FP = "336f6299b80df55fff1d68751e3e7052b9c50b3a2eb5c0877deab11a039329f5";

/** SQL with the comment lines removed, so "structural" checks read statements only. */
const CODE = SQL.split(/\r?\n/).filter((l) => !l.trim().startsWith("--")).join("\n");

/** The slug triples of one `values` block, in file order. */
function manifest(block: string) {
  return [...block.matchAll(/\('([a-z0-9-]+)',\s*'([^']+)',\s*'([^']+)'\)/g)].map((m) => ({
    slug: m[1],
    before: m[2],
    after: m[3],
  }));
}

// The manifest appears three times: STEP 0 preflight, the UPDATE, the ROLLBACK (the proof
// block re-lists it too, which is why this finds four).
const blocks = SQL.split(/\r?\n/).reduce<string[]>((acc, line, i, all) => {
  if (/values\s*$/i.test(line) || /^\s*values\s*$/i.test(line)) {
    acc.push(all.slice(i, i + 20).join("\n"));
  }
  return acc;
}, []);

describe("2027-01-01 seo_title proposal stays a proposal", () => {
  it("is marked NOT APPLIED and names the owner's approval word", () => {
    expect(SQL).toContain("PROPOSAL ONLY");
    expect(SQL).toContain("NOT APPLIED");
    expect(SQL).toContain("APPLY SEO TITLE FIXES");
  });

  it("changes no schema and no other rows", () => {
    expect(CODE).not.toMatch(/\b(CREATE|ALTER|DROP|TRUNCATE)\b/i);
    expect(CODE).not.toMatch(/\b(INSERT|DELETE|GRANT|REVOKE)\b/i);
    expect(CODE).toMatch(/SET seo_title = m\.after_title/);
    // The only column written anywhere is seo_title; nothing assigns name or seo_description.
    expect(CODE).not.toMatch(/\bSET\s+(name|seo_description|slug|canonical_url)\b/i);
    expect([...CODE.matchAll(/SET\s+([a-z_]+)/gi)].map((m) => m[1])).toEqual([
      "seo_title", "seo_title", "seo_title",
    ]);
  });

  it("carries the two recorded fingerprints", () => {
    expect(SQL).toContain(MANIFEST_FP);
    // outside-the-five fingerprint appears in STEP 0 and in the guard
    expect(SQL.split(OUTSIDE_FP).length - 1).toBe(2);
  });

  it("repeats one identical five-row manifest in every block that uses it", () => {
    const withTriples = blocks.map(manifest).filter((m) => m.length > 0);
    expect(withTriples.length).toBeGreaterThanOrEqual(3);
    for (const rows of withTriples) {
      expect(rows.map((r) => r.slug).sort()).toEqual([...SLUGS].sort());
      expect(rows).toEqual(expect.arrayContaining(withTriples[0]));
      expect(rows.length).toBe(5);
    }
  });

  it("targets only the five, guarded both ways", () => {
    // The change refuses to touch a row that moved since the proposal was written.
    expect(SQL).toMatch(/WHERE e\.slug = m\.slug\s*\n\s*AND e\.seo_title = m\.before_title/);
    // The rollback only un-does what this file did.
    expect(SQL).toMatch(/SET seo_title = m\.before_title/);
    expect(SQL).toMatch(/WHERE e\.slug = m\.slug\s*\n\s*AND e\.seo_title = m\.after_title/);
  });

  it("is fail-closed and carries a forced-abort proof", () => {
    expect(SQL).toMatch(/DO \$\$/);
    expect(SQL).toMatch(/RAISE EXCEPTION 'guard failed/);
    expect(SQL).toMatch(/IEI-SEO-TITLE-PROOF/);
    expect(SQL).toMatch(/ROLLBACK;/);
  });

  it("states the year swap on exactly the five rows it names", () => {
    const rows = manifest(blocks[0]);
    expect(rows.find((r) => r.slug === "up-deled-entrance")!.after).toContain("2027");
    expect(rows.find((r) => r.slug === "rrb-alp")!.after).toContain("2026");
    // rrb-ntpc must NOT carry the 2026 vacancy count into a 2027 title.
    expect(rows.find((r) => r.slug === "rrb-ntpc")!.after).not.toContain("11,558");
    expect(rows.find((r) => r.slug === "rrb-ntpc")!.after).toContain("2027");
    expect(rows.find((r) => r.slug === "rrb-ntpc")!.after.length).toBeLessThanOrEqual(60);
    // The other four are a pure year-token swap: same string with the 4-digit year normalised.
    for (const slug of SLUGS.filter((s) => s !== "rrb-ntpc")) {
      const r = rows.find((x) => x.slug === slug)!;
      expect(r.after.replace(/\d{4}/g, "YYYY"), slug).toBe(r.before.replace(/\d{4}/g, "YYYY"));
    }
    // Known, unchanged by this file: the two RRB titles are already over the ~60-char SERP
    // display limit. The swap neither lengthens nor shortens them.
    expect(rows.find((r) => r.slug === "rrb-alp")!.after.length).toBe(71);
  });
});
