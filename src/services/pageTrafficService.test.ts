import { beforeEach, describe, expect, it, vi } from "vitest";

const mockFrom = vi.fn();
const upsert = vi.fn(async () => ({ error: null }));
vi.mock("@/lib/supabase/client", () => ({ db: { from: (...args: unknown[]) => mockFrom(...args) } }));
vi.mock("@/lib/auth/permissionGuard", () => ({ assertPermission: vi.fn() }));

import { importPageTraffic } from "./pageTrafficService";

const rows = [{ url: "https://www.indianexaminfo.com/", clicks: 10, impressions: 100 }];

beforeEach(() => {
  vi.clearAllMocks();
  mockFrom.mockReturnValue({ upsert });
});

describe("page traffic import confirmation", () => {
  it("writes nothing until an explicit confirmation is supplied", async () => {
    await expect(importPageTraffic(rows, "2026-09-01", "2026-09-27", { confirmed: false })).rejects.toThrow(/confirm/i);
    expect(mockFrom).not.toHaveBeenCalled();
    expect(upsert).not.toHaveBeenCalled();
  });

  it("upserts the confirmed rows for the exact period", async () => {
    const result = await importPageTraffic(rows, "2026-09-01", "2026-09-27", { confirmed: true });
    expect(result).toEqual({ upserted: 1, periodStart: "2026-09-01", periodEnd: "2026-09-27" });
    expect(upsert).toHaveBeenCalledWith([
      expect.objectContaining({ url: rows[0].url, clicks: 10, impressions: 100, period_start: "2026-09-01", period_end: "2026-09-27" }),
    ], { onConflict: "url,period_start,period_end" });
  });

  it("rejects impossible dates before writing", async () => {
    await expect(importPageTraffic(rows, "2026-02-31", "2026-09-27", { confirmed: true })).rejects.toThrow(/invalid calendar date/i);
    expect(mockFrom).not.toHaveBeenCalled();
  });
});
