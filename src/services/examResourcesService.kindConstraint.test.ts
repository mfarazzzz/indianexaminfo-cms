// @vitest-environment node
/**
 * examResourcesService.kindConstraint.test.ts — the resource library must only offer kinds the
 * LIVE database accepts.
 *
 * WHY THIS EXISTS. Migration 20260920171736_close_exam_resources_to_previous_paper_and_study_
 * material.sql replaced `exam_resources_kind_check` with a three-value CHECK and marked it
 * NOT VALID. NOT VALID grandfathers rows that already existed but still rejects every new
 * insert and every update that re-states a closed kind. The service and the Resources tab were
 * never updated: the add-form still listed five kinds and DEFAULTED to "previous-paper", so an
 * editor who typed a title and a URL and pressed Add got a raw Postgres 23514. Two live rows
 * carry the closed kind, and opening either one in the edit form re-sent it, which would have
 * blocked even a title fix on a row the migration deliberately left alone.
 *
 * These tests do not touch the database. They lock the parity three ways: the writable list is
 * read out of the migration file itself (edit the CHECK, this fails), a closed kind is refused
 * before any network call, and an UNCHANGED closed kind is dropped from an update payload so
 * the grandfathered rows stay editable. Nothing here loosens a rule — it stops the CMS from
 * offering what the rule already forbids.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/client", () => ({
  db: { from: vi.fn(), auth: { getUser: vi.fn(async () => ({ data: { user: { id: "u1" } } })) } },
}));
vi.mock("@/lib/revalidate", () => ({ revalidateExams: vi.fn(() => Promise.resolve()) }));

import { db } from "@/lib/supabase/client";
import {
  ALL_RESOURCE_KINDS, RESOURCE_KINDS, RESOURCE_KIND_LABELS, createResource, updateResource,
} from "./examResourcesService";

const MIGRATION = readFileSync(
  resolve(
    __dirname,
    "../../supabase/migrations/20260920171736_close_exam_resources_to_previous_paper_and_study_material.sql",
  ),
  "utf8",
);

/** The allow-list as the database states it, parsed from the migration that set it. */
const CHECK = MIGRATION.match(/CHECK\s*\(\s*kind\s*=\s*ANY\s*\(\s*ARRAY\[([^\]]*)\]/);
if (!CHECK) {
  throw new Error(
    "exam_resources_kind_check could not be parsed out of the migration - the database rule " +
    "changed shape and the CMS allow-list must be re-checked against it.",
  );
}
const DB_KINDS = CHECK[1]
  .split(",")
  .map((s) => s.trim().replace(/^'/, "").replace(/'::text$/, ""))
  .sort();

/** Every method a chained Supabase query needs, resolving to `result`. */
function chain(result: unknown): any {
  const c: any = { then: (f: any, r: any) => Promise.resolve(result).then(f, r) };
  for (const m of ["select", "eq", "update", "insert", "order", "limit", "single", "maybeSingle"]) {
    c[m] = vi.fn(() => c);
  }
  return c;
}

const row = (over: Record<string, unknown> = {}) => ({
  data: [{ id: "r1", exam_id: "e1", kind: "mock-test", title: "T", url: "https://x.test/a.pdf", ...over }],
  error: null,
});

beforeEach(() => {
  vi.mocked(db.from).mockReset();
});

describe("resource kinds the database accepts", () => {
  it("offers exactly the kinds the live CHECK allows", () => {
    expect([...RESOURCE_KINDS].sort()).toEqual(DB_KINDS);
  });

  it("still knows the closed kinds, so grandfathered rows are labelled and listed", () => {
    expect(ALL_RESOURCE_KINDS).toEqual(expect.arrayContaining(["previous-paper", "study-material"]));
    for (const k of ALL_RESOURCE_KINDS) expect(RESOURCE_KIND_LABELS[k]).toBeTruthy();
  });
});

describe("createResource", () => {
  it("refuses a closed kind before it can reach the database", async () => {
    await expect(
      createResource("e1", { kind: "previous-paper", title: "UPSC 2019", url: "https://x.test/p.pdf" }),
    ).rejects.toThrow(/no longer added to the resource library/);
    expect(db.from).not.toHaveBeenCalled();
  });

  it("writes an allowed kind", async () => {
    const q = chain(row());
    vi.mocked(db.from).mockReturnValue(q);
    await createResource("e1", { kind: "mock-test", title: "Full mock", url: "https://x.test/m.pdf" });
    expect(q.insert).toHaveBeenCalledWith(expect.objectContaining({ kind: "mock-test" }));
  });
});

describe("updateResource", () => {
  it("drops an unchanged closed kind so the grandfathered row stays editable", async () => {
    const stored = chain({ data: { kind: "previous-paper" }, error: null });
    const write = chain(row({ kind: "previous-paper" }));
    vi.mocked(db.from).mockReturnValueOnce(stored).mockReturnValueOnce(write);

    await updateResource("r1", { kind: "previous-paper", title: "Fixed title" }, "2026-11-27T10:00:00Z");

    const payload = write.update.mock.calls[0][0];
    expect(payload.title).toBe("Fixed title");
    expect(payload).not.toHaveProperty("kind");
  });

  it("refuses to switch a row TO a closed kind", async () => {
    const stored = chain({ data: { kind: "mock-test" }, error: null });
    vi.mocked(db.from).mockReturnValueOnce(stored);

    await expect(updateResource("r1", { kind: "study-material" }, "2026-11-27T10:00:00Z"))
      .rejects.toThrow(/no longer added to the resource library/);
  });

  it("still writes a kind change between allowed kinds", async () => {
    const write = chain(row({ kind: "sample-paper" }));
    vi.mocked(db.from).mockReturnValue(write);

    await updateResource("r1", { kind: "sample-paper" }, "2026-11-27T10:00:00Z");
    expect(write.update).toHaveBeenCalledWith(expect.objectContaining({ kind: "sample-paper" }));
  });
});
