import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/client", () => ({ db: { from: vi.fn() } }));

import { db } from "@/lib/supabase/client";
import { getAuditLogs } from "./auditService";

function chain(result: unknown): any {
  const c: any = { then: (f: any, r: any) => Promise.resolve(result).then(f, r) };
  for (const method of ["select", "eq", "or", "gte", "lte", "limit", "range", "order"]) {
    c[method] = vi.fn(() => c);
  }
  return c;
}

beforeEach(() => {
  vi.mocked(db.from).mockReset();
});

describe("Batch 17 audit trail search", () => {
  it("searches user, record, entity and action with a sanitized term", async () => {
    const query = chain({ data: [], error: null, count: 0 });
    vi.mocked(db.from).mockReturnValue(query);
    await getAuditLogs({ search: "Alice, (record)", limit: 50, offset: 0 });
    expect(query.or).toHaveBeenCalledWith([
      "user_name.ilike.%Alice record%",
      "entity_name.ilike.%Alice record%",
      "entity_id.ilike.%Alice record%",
      "entity_type.ilike.%Alice record%",
      "action.ilike.%Alice record%",
    ].join(","));
  });

  it("filters by exact record id and action", async () => {
    const query = chain({ data: [], error: null, count: 0 });
    vi.mocked(db.from).mockReturnValue(query);
    await getAuditLogs({ entityId: "record-1", action: "publish" });
    expect(query.eq).toHaveBeenCalledWith("entity_id", "record-1");
    expect(query.eq).toHaveBeenCalledWith("action", "publish");
  });
});
