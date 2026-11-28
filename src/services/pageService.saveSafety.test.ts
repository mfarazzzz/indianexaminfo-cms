import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/client", () => ({ db: { from: vi.fn() } }));

import { db } from "@/lib/supabase/client";
import { SaveConflictError } from "@/lib/editor/saveSafety";
import { updatePage } from "./pageService";

function chain(result: unknown): any {
  const c: any = { then: (f: any, r: any) => Promise.resolve(result).then(f, r) };
  for (const method of ["select", "eq", "update", "maybeSingle"]) c[method] = vi.fn(() => c);
  return c;
}

const row = {
  id: "p1", slug: "about", title: "About", content: "<p>Body</p>",
  meta_title: null, meta_description: null, is_system: true, status: "published",
  order_index: 0, created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-11-27T10:00:00Z", updated_by: "u1",
};

beforeEach(() => vi.mocked(db.from).mockReset());

describe("page save conflict guard", () => {
  it("includes the loaded updated_at in the UPDATE predicate", async () => {
    const write = chain({ data: row, error: null });
    vi.mocked(db.from).mockReturnValue(write);
    await updatePage("p1", { title: "New title" }, "u1", row.updated_at);
    expect(write.eq).toHaveBeenCalledWith("id", "p1");
    expect(write.eq).toHaveBeenCalledWith("updated_at", row.updated_at);
  });

  it("refuses a stale save instead of reporting success", async () => {
    const write = chain({ data: null, error: null });
    vi.mocked(db.from).mockReturnValue(write);
    await expect(updatePage("p1", { title: "Stale" }, "u1", "2026-01-01T00:00:00Z"))
      .rejects.toBeInstanceOf(SaveConflictError);
  });

  it("preserves the database error when the write itself fails", async () => {
    const failure = { code: "42501", message: "permission denied" };
    const write = chain({ data: null, error: failure });
    vi.mocked(db.from).mockReturnValue(write);
    await expect(updatePage("p1", { title: "Nope" }, "u1", row.updated_at)).rejects.toBe(failure);
  });
});
