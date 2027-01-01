// @vitest-environment node
/**
 * examPillarConstraint.test.ts — the exam editors must only ever send a pillar the
 * LIVE `exams` CHECK accepts.
 *
 * WHY THIS EXISTS. Migration 20260926023410_exams_pillar_entity_type_check.sql put a
 * VALID (not NOT VALID) CHECK on `exams` that names exactly five pillars. The
 * `pillar_type` ENUM is wider — it still holds the retired labels `sarkari-naukri`,
 * `sarkari-bharti`, `board-university`, `university-admission`, `news` — so a value can
 * pass the enum cast and still be refused by the CHECK with SQLSTATE 23514.
 *
 * Three places were left holding the old vocabulary:
 *   • ExamEditorPage's create default was pillar: "sarkari-naukri". The pillar <select>
 *     renders the five canonical pillars, so none of its options matched that value: the
 *     editor SAW "Govt Exam" selected while the form state held an illegal one. Pressing
 *     Save without touching the dropdown sent the illegal value and the exam was never
 *     created — a raw constraint error with no hint of the cause.
 *   • The AI auto-fill apply handler wrote the model's `pillar` string straight into the
 *     form, even though the field two lines below it (region) validates against a real
 *     table first — and the auto-fill prompt explicitly demanded "sarkari-naukri".
 *   • The prompt itself listed the retired three-pillar vocabulary.
 *
 * These tests never touch the database. The legal pairs are parsed out of the migration
 * file that created them, so editing the CHECK (or the migration) fails the suite instead
 * of drifting from the code. Nothing here loosens a rule: it stops the CMS from offering
 * and sending what the rule already forbids.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import {
  EXAM_PILLARS, EXAM_PILLAR_OPTIONS, canonicalExamPillar, isExamPillar, resolveEntityType,
} from "./moduleRegistry";

const REPO = resolve(__dirname, "../..");
const MIGRATION = readFileSync(
  resolve(REPO, "supabase/migrations/20260926023410_exams_pillar_entity_type_check.sql"),
  "utf8",
);
const PAGE_SOURCE = readFileSync(
  resolve(REPO, "src/pages/exams/ExamEditorPage.tsx"),
  "utf8",
);
const PROMPT_SOURCE = readFileSync(
  resolve(REPO, "src/lib/ai/autofill.ts"),
  "utf8",
);

/** The (pillar → legal entity_type[s]) map exactly as the database states it. */
function pairsFromMigration(): Map<string, string[]> {
  const map = new Map<string, string[]>();
  const re = /\(\s*pillar\s*=\s*'([^']+)'\s*and\s+entity_type\s+(?:=\s*'([^']+)'|in\s*\(([^)]*)\))/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(MIGRATION)) !== null) {
    const entities = m[2]
      ? [m[2]]
      : (m[3].match(/'([^']+)'/g) ?? []).map((s) => s.replace(/'/g, ""));
    map.set(m[1], entities.sort());
  }
  return map;
}

const DB_PAIRS = pairsFromMigration();
if (DB_PAIRS.size === 0) {
  throw new Error(
    "exams_pillar_entity_type_valid could not be parsed out of the migration - the database " +
    "rule changed shape and every CMS pillar list must be re-checked against it.",
  );
}

describe("the legal exam pillars, read from the migration", () => {
  it("EXAM_PILLARS is exactly the CHECK's pillar list", () => {
    expect([...EXAM_PILLARS].sort()).toEqual([...DB_PAIRS.keys()].sort());
  });

  it("every pillar option the picker can fall back to is a legal pillar", () => {
    expect(EXAM_PILLAR_OPTIONS).toHaveLength(EXAM_PILLARS.length);
    for (const o of EXAM_PILLAR_OPTIONS) {
      expect(isExamPillar(o.value)).toBe(true);
      expect(o.label.trim().length).toBeGreaterThan(0);
    }
  });

  it("resolveEntityType produces the entity the CHECK pairs with each pillar", () => {
    for (const [pillar, entities] of DB_PAIRS) {
      const written = resolveEntityType(pillar, "anything-a-user-might-have-picked");
      expect(entities, `pillar ${pillar} must pair with ${entities.join("/")}`).toContain(written);
    }
  });

  it("entrance-exam is the only pillar with a genuine choice", () => {
    expect(DB_PAIRS.get("entrance-exam")).toEqual(["exam", "university-admission"]);
    expect(resolveEntityType("entrance-exam", "university-admission")).toBe("university-admission");
    expect(resolveEntityType("entrance-exam", null)).toBe("exam");
  });
});

describe("canonicalExamPillar", () => {
  it("passes a legal pillar through unchanged", () => {
    for (const p of EXAM_PILLARS) expect(canonicalExamPillar(` ${p} `)).toBe(p);
  });

  it("maps each legacy label onto a pillar the CHECK accepts", () => {
    const legacy = ["sarkari-naukri", "sarkari-bharti", "board-university", "university-admission"];
    for (const l of legacy) {
      const c = canonicalExamPillar(l);
      expect(c, `${l} must canonicalize`).not.toBeNull();
      expect(DB_PAIRS.has(c as string), `${l} -> ${c} is not a legal pillar`).toBe(true);
    }
  });

  it("refuses to invent a pillar: unknown, empty and null all give null", () => {
    expect(canonicalExamPillar("news")).toBeNull();
    expect(canonicalExamPillar("totally-new-pillar")).toBeNull();
    expect(canonicalExamPillar("")).toBeNull();
    expect(canonicalExamPillar(undefined)).toBeNull();
    expect(canonicalExamPillar(null)).toBeNull();
  });
});

describe("ExamEditorPage no longer holds the retired vocabulary", () => {
  it("the create default is a pillar the CHECK accepts", () => {
    const def = PAGE_SOURCE.match(/pillar:\s*canonicalExamPillar\([^)]*\)\s*\?\?\s*"([^"]+)"/);
    expect(def, "the pillar default must go through canonicalExamPillar").not.toBeNull();
    expect(DB_PAIRS.has(def![1]), `default pillar "${def![1]}" is rejected by the CHECK`).toBe(true);
  });

  it("the Pillar select builds its options from legal lists only, never a literal", () => {
    // Scoped to the pillar <select>: the ENTITY TYPE select legitimately offers
    // "university-admission", which is an entity_type but not a pillar.
    const start = PAGE_SOURCE.indexOf('form.register("pillar")');
    const end = PAGE_SOURCE.indexOf("</select>", start);
    expect(start).toBeGreaterThan(-1);
    const select = PAGE_SOURCE.slice(start, end);
    const literals = [...select.matchAll(/<option value="([^"]+)"/g)].map((m) => m[1]);
    expect(literals).toEqual([]);
    expect(select).toContain("pillars.map");
    expect(select).toContain("EXAM_PILLAR_OPTIONS.map");
  });

  it("the AI apply path canonicalizes the proposed pillar instead of writing it raw", () => {
    expect(PAGE_SOURCE).toMatch(/const pillar = canonicalExamPillar\(g\.pillar \?\? d\.pillar\);/);
    expect(PAGE_SOURCE).not.toMatch(/if \(pillar && pillar\.length > 0\) form\.setValue\("pillar", pillar/);
  });
});

describe("the auto-fill prompt asks for what the database accepts", () => {
  it("the required pillar list comes from EXAM_PILLARS, not a literal", () => {
    expect(PROMPT_SOURCE).toMatch(/pillar MUST be one of: \$\{EXAM_PILLARS\.map/);
    expect(PROMPT_SOURCE).toMatch(/"pillar": "\$\{EXAM_PILLARS\.join\("\|"\)\}",/);
  });

  it("never instructs the model to answer with a retired label", () => {
    expect(PROMPT_SOURCE).not.toMatch(/pillar MUST be one of: "sarkari-naukri"/);
    expect(PROMPT_SOURCE).not.toMatch(/"pillar": "entrance-exam\|sarkari-naukri/);
  });
});
