import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/client", () => ({ db: { from: vi.fn() } }));
vi.mock("@/lib/revalidate", () => ({ revalidateExams: vi.fn(async () => undefined) }));
vi.mock("@/services/moduleRegistryService", () => ({ getModuleRegistry: vi.fn() }));

import { db } from "@/lib/supabase/client";
import { SaveConflictError } from "@/lib/editor/saveSafety";
import { assertExamSnapshotFresh, updateEdition, updateExamIdentity } from "./entranceExamService";

function chain(result: unknown): any {
  const c: any = { then: (f: any, r: any) => Promise.resolve(result).then(f, r) };
  for (const method of ["select", "eq", "update", "maybeSingle"]) c[method] = vi.fn(() => c);
  return c;
}

beforeEach(() => vi.mocked(db.from).mockReset());

describe("exam save conflict guards", () => {
  it("checks both the exam and edition before a split save", async () => {
    const exam = chain({ data: { updated_at: "2026-11-27T10:00:00Z" }, error: null });
    const edition = chain({ data: { updated_at: "2026-11-27T10:00:00.000Z" }, error: null });
    vi.mocked(db.from).mockImplementation((table: string) => table === "exams" ? exam : edition);
    await expect(assertExamSnapshotFresh({
      examId: "e1", examUpdatedAt: "2026-11-27T10:00:00.000Z",
      editionId: "ed1", editionUpdatedAt: "2026-11-27T10:00:00Z",
    })).resolves.toBeUndefined();
    expect(exam.eq).toHaveBeenCalledWith("id", "e1");
    expect(edition.eq).toHaveBeenCalledWith("id", "ed1");
  });

  it("refuses a newer edition before any identity write", async () => {
    const exam = chain({ data: { updated_at: "2026-11-27T10:00:00Z" }, error: null });
    const edition = chain({ data: { updated_at: "2026-11-27T10:01:00Z" }, error: null });
    vi.mocked(db.from).mockImplementation((table: string) => table === "exams" ? exam : edition);
    await expect(assertExamSnapshotFresh({
      examId: "e1", examUpdatedAt: "2026-11-27T10:00:00Z",
      editionId: "ed1", editionUpdatedAt: "2026-11-27T10:00:00Z",
    })).rejects.toBeInstanceOf(SaveConflictError);
    expect(exam.update).not.toHaveBeenCalled();
  });

  it("adds the expected timestamp to identity updates", async () => {
    const write = chain({ data: [{ id: "e1", updated_at: "2026-11-27T10:02:00Z" }], error: null });
    vi.mocked(db.from).mockReturnValue(write);
    await updateExamIdentity("e1", { name: "New" }, "2026-11-27T10:00:00Z");
    expect(write.eq).toHaveBeenCalledWith("updated_at", "2026-11-27T10:00:00Z");
    expect(write.update.mock.calls[0][0].updated_at).toEqual(expect.any(String));
  });

  it("turns a zero-row identity update into a conflict", async () => {
    const write = chain({ data: [], error: null });
    vi.mocked(db.from).mockReturnValue(write);
    await expect(updateExamIdentity("e1", { name: "Stale" }, "2026-11-27T10:00:00Z"))
      .rejects.toBeInstanceOf(SaveConflictError);
  });

  it("adds the expected timestamp to edition updates", async () => {
    const write = chain({ data: [{ id: "ed1", updated_at: "2026-11-27T10:02:00Z" }], error: null });
    vi.mocked(db.from).mockReturnValue(write);
    await updateEdition("ed1", { vacancy: 12 }, "2026-11-27T10:00:00Z");
    expect(write.eq).toHaveBeenCalledWith("updated_at", "2026-11-27T10:00:00Z");
  });

  it("turns a zero-row edition update into a conflict", async () => {
    const write = chain({ data: [], error: null });
    vi.mocked(db.from).mockReturnValue(write);
    await expect(updateEdition("ed1", { vacancy: 12 }, "2026-11-27T10:00:00Z"))
      .rejects.toBeInstanceOf(SaveConflictError);
  });
});
