import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/client", () => ({
  db: { from: vi.fn(), auth: { getUser: vi.fn(async () => ({ data: { user: { id: "u1" } } })) } },
}));
vi.mock("@/config/site", () => ({ SITE: { frontendUrl: "https://www.indianexaminfo.com" } }));

import { db } from "@/lib/supabase/client";
import { createPublicBulletinTelegramDraft, savePublicBulletin } from "./publicBulletinService";
import type { PublicBulletinInput, PublicBulletinRow } from "@/lib/bulletin/publicBulletinModel";

function chain(result: unknown): any {
  const c: any = { then: (f: any, r: any) => Promise.resolve(result).then(f, r) };
  for (const m of ["select", "eq", "order", "limit", "insert", "update", "upsert", "maybeSingle", "single"]) c[m] = vi.fn(() => c);
  return c;
}

const input: PublicBulletinInput = {
  title: "Result declared", excerpt: "The official result is available.", kind: "result",
  date: "2026-11-27", link: { type: "official", value: "https://official.example/result" }, status: "draft",
};
const row: PublicBulletinRow = {
  id: "b1", slug: "bulletin-1", title: input.title, excerpt: input.excerpt, content: input.excerpt,
  status: "published", published_at: "2026-11-27T10:00:00Z", updated_at: "2026-11-27T10:00:00Z",
  exam_id: null, exam_entity_name: "", source_link: input.link.value,
  content_type_data: { bulletin: { kind: input.kind, date: input.date, link: input.link } },
};

beforeEach(() => {
  vi.useFakeTimers(); vi.setSystemTime(new Date("2026-11-27T10:00:00Z"));
  vi.mocked(db.from).mockReset();
});

describe("public bulletin service", () => {
  it("validates before any write", async () => {
    await expect(savePublicBulletin(null, { ...input, title: "" })).rejects.toThrow("BULLETIN-VALIDATE-BULLETIN");
    expect(db.from).not.toHaveBeenCalled();
  });

  it("stores structured bulletin metadata instead of a second table", async () => {
    const write = chain({ data: row, error: null });
    vi.mocked(db.from).mockReturnValue(write);
    const saved = await savePublicBulletin(null, input);
    expect(saved.id).toBe("b1");
    const payload = write.insert.mock.calls[0][0];
    expect(payload).toMatchObject({ pillar: "news", content_type: "news", section: "bulletin", post_type: "notification-update", status: "draft" });
    expect(payload.content_type_data.bulletin).toEqual({ kind: "result", date: "2026-11-27", link: input.link });
  });

  it("refuses a missing related vacancy before creating content", async () => {
    const vacancy = chain({ data: null, error: null });
    vi.mocked(db.from).mockReturnValue(vacancy);
    await expect(savePublicBulletin(null, { ...input, link: { type: "vacancy", value: "missing-vacancy" } })).rejects.toThrow("BULLETIN-READ-LINKED-VACANCY");
    expect(vacancy.insert).not.toHaveBeenCalled();
  });

  it("creates an idempotent Telegram draft only for a published bulletin", async () => {
    const read = chain({ data: row, error: null });
    const write = chain({ data: null, error: null });
    vi.mocked(db.from).mockImplementation((table: string) => table === "social_posts" ? write : read);
    await expect(createPublicBulletinTelegramDraft("b1")).resolves.toEqual({ idempotency_key: "telegram|bulletin|b1|published" });
    expect(write.upsert.mock.calls[0][0]).toMatchObject({ status: "draft", source_type: "bulletin", source_id: "b1", idempotency_key: "telegram|bulletin|b1|published" });
    expect(write.upsert.mock.calls[0][0].caption).toContain("Result declared");
  });
});
