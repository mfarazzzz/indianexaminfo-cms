import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/client", () => ({ db: { from: vi.fn() } }));
vi.mock("@/lib/revalidate", () => ({ revalidateExams: vi.fn(async () => undefined) }));

import { db } from "@/lib/supabase/client";
import { SaveConflictError } from "@/lib/editor/saveSafety";
import { saveModuleConfig, saveModuleContent } from "./moduleContentService";

function chain(result: unknown): any {
  const c: any = { then: (f: any, r: any) => Promise.resolve(result).then(f, r) };
  for (const method of ["select", "eq", "update", "single"]) c[method] = vi.fn(() => c);
  return c;
}

const existing = {
  _config: { moduleOrder: ["overview"], enabledModules: ["overview"] },
  overview: { summary: "Server", _meta: { updatedAt: "2026-11-27T09:00:00Z", updatedBy: "u1" } },
};

beforeEach(() => vi.mocked(db.from).mockReset());

describe("module autosave conflict guards", () => {
  it("refuses a module version newer than the editor loaded", async () => {
    const read = chain({ data: { content_modules: existing }, error: null });
    const write = chain({ data: [{ id: "ed1" }], error: null });
    vi.mocked(db.from).mockReturnValueOnce(read).mockReturnValueOnce(write);
    await expect(saveModuleContent("ed1", "overview", { summary: "Stale" }, "u2", "2026-11-27T08:00:00Z"))
      .rejects.toBeInstanceOf(SaveConflictError);
    expect(write.update).not.toHaveBeenCalled();
  });

  it("writes only if the whole JSONB snapshot is unchanged", async () => {
    const read = chain({ data: { content_modules: existing }, error: null });
    const write = chain({ data: [{ id: "ed1" }], error: null });
    vi.mocked(db.from).mockReturnValueOnce(read).mockReturnValueOnce(write);
    const savedAt = await saveModuleContent("ed1", "overview", { summary: "Mine" }, "u2", "2026-11-27T09:00:00Z");
    expect(savedAt).toEqual(expect.any(String));
    expect(write.eq).toHaveBeenCalledWith("content_modules", existing);
    expect(write.update.mock.calls[0][0].content_modules.overview.summary).toBe("Mine");
  });

  it("reports a conflict when another write lands between read and update", async () => {
    const read = chain({ data: { content_modules: existing }, error: null });
    const write = chain({ data: [], error: null });
    vi.mocked(db.from).mockReturnValueOnce(read).mockReturnValueOnce(write);
    await expect(saveModuleContent("ed1", "overview", { summary: "Mine" }, "u2", "2026-11-27T09:00:00Z"))
      .rejects.toBeInstanceOf(SaveConflictError);
  });

  it("also refuses a stale module-configuration snapshot", async () => {
    const read = chain({ data: { content_modules: existing }, error: null });
    const write = chain({ data: [], error: null });
    vi.mocked(db.from).mockReturnValueOnce(read).mockReturnValueOnce(write);
    await expect(saveModuleConfig("ed1", { moduleOrder: [], enabledModules: [] }))
      .rejects.toBeInstanceOf(SaveConflictError);
  });
});
