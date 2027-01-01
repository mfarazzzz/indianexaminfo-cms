import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/client", () => ({
  db: { from: vi.fn(), auth: { getUser: vi.fn(async () => ({ data: { user: { id: "u1" } } })) } },
}));
vi.mock("@/lib/revalidate", () => ({ revalidateExams: vi.fn() }));
vi.mock("@/lib/revalidation/revalidationService", () => ({ revalidateAfterSarkariNaukriSave: vi.fn() }));
vi.mock("@/services/social/socialQueueService", () => ({ createCandidate: vi.fn() }));

import { db } from "@/lib/supabase/client";
import { SaveConflictError } from "@/lib/editor/saveSafety";
import { updateResource } from "./examResourcesService";
import { updateSubject } from "./syllabusService";
import { updateSarkariNaukri } from "./sarkariNaukriService";
import { savePublicBulletin, setPublicBulletinStatus } from "./bulletin/publicBulletinService";
import { updateUnifiedContent } from "./unifiedContentService";

function chain(result: unknown): any {
  const c: any = { then: (f: any, r: any) => Promise.resolve(result).then(f, r) };
  for (const method of ["select", "eq", "update", "insert", "upsert", "order", "limit", "single", "maybeSingle"]) {
    c[method] = vi.fn(() => c);
  }
  return c;
}

const expected = "2026-11-27T10:00:00Z";

beforeEach(() => {
  vi.mocked(db.from).mockReset();
});

describe("Batch 16 stale-write guards", () => {
  it("rejects a stale resource update before it can overwrite a newer row", async () => {
    const query = chain({ data: [], error: null });
    vi.mocked(db.from).mockReturnValue(query);
    await expect(updateResource("r1", { title: "Stale" }, expected)).rejects.toBeInstanceOf(SaveConflictError);
    expect(query.eq).toHaveBeenCalledWith("updated_at", expected);
  });

  it("rejects a stale syllabus subject update", async () => {
    const query = chain({ data: [], error: null });
    vi.mocked(db.from).mockReturnValue(query);
    await expect(updateSubject("s1", { subject: "Stale" }, expected)).rejects.toBeInstanceOf(SaveConflictError);
    expect(query.eq).toHaveBeenCalledWith("updated_at", expected);
  });

  it("rejects a stale vacancy update", async () => {
    const query = chain({ data: [], error: null });
    vi.mocked(db.from).mockReturnValue(query);
    await expect(updateSarkariNaukri("v1", { title: "Stale" }, expected)).rejects.toBeInstanceOf(SaveConflictError);
    expect(query.eq).toHaveBeenCalledWith("updated_at", expected);
  });

  it("rejects stale bulletin content and status writes", async () => {
    const query = chain({ data: [], error: null });
    vi.mocked(db.from).mockReturnValue(query);
    const input = {
      title: "Result declared", excerpt: "The official result is available.", kind: "result" as const,
      date: "2026-11-27", link: { type: "official" as const, value: "https://official.example/result" }, status: "draft" as const,
    };
    await expect(savePublicBulletin("b1", input, expected)).rejects.toBeInstanceOf(SaveConflictError);
    await expect(setPublicBulletinStatus("b1", "review", expected)).rejects.toBeInstanceOf(SaveConflictError);
    expect(query.eq).toHaveBeenCalledWith("updated_at", expected);
  });

  /**
   * Phase 2 step 1b: /content/:id joins the guarded set. Same house pattern, same error type, so
   * `formatSaveFailure` on the page reads a conflict the same words it reads in the vacancy editor.
   */
  it("rejects a stale content post update", async () => {
    const query = chain({ data: [], error: null });
    vi.mocked(db.from).mockReturnValue(query);
    await expect(updateUnifiedContent("c1", { title: "Stale" }, expected)).rejects.toBeInstanceOf(SaveConflictError);
    expect(query.eq).toHaveBeenCalledWith("updated_at", expected);
  });

  it("sends no precondition when the screen never saw a timestamp (a brand-new record)", async () => {
    const query = chain({ data: [{ id: "c1", updated_at: "2026-11-27T12:00:00Z" }], error: null });
    vi.mocked(db.from).mockReturnValue(query);
    await updateUnifiedContent("c1", { title: "Fresh" });
    expect(query.eq).not.toHaveBeenCalledWith("updated_at", expect.anything());
    expect(query.eq).toHaveBeenCalledWith("id", "c1");
  });

  it("keeps a real database error ahead of the conflict reading", async () => {
    const failure = { code: "23505", message: "duplicate key value violates unique constraint" };
    const query = chain({ data: null, error: failure });
    vi.mocked(db.from).mockReturnValue(query);
    await expect(updateUnifiedContent("c1", { slug: "taken" }, expected)).rejects.toBe(failure);
  });
});
