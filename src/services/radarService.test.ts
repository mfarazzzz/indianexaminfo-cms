// @vitest-environment node
/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockFrom = vi.fn();
const mockRpc = vi.fn();
const mockInvoke = vi.fn();
vi.mock("@/lib/supabase/client", () => ({
  db: {
    from: (...args: unknown[]) => mockFrom(...args),
    rpc: (...args: unknown[]) => mockRpc(...args),
    functions: { invoke: (...args: unknown[]) => mockInvoke(...args) },
  },
}));

import {
  addRadarManualLead,
  dismissRadarItem,
  dryRunRadarNow,
  loadRadarInboxData,
  RadarTablesAbsentError,
  setRadarKillSwitch,
} from "./radarService";
import { RADAR_SOURCES } from "@/lib/bulletin/radar/fixtures";

function chain(result: unknown): any {
  const value = { data: result, error: null };
  const query: any = {
    then: (ok: any, fail: any) => Promise.resolve(value).then(ok, fail),
  };
  for (const method of ["select", "eq", "gte", "order", "limit", "maybeSingle", "single"]) query[method] = vi.fn(() => query);
  return query;
}

const now = new Date().toISOString();
const tables: Record<string, unknown> = {
  radar_settings: { singleton: true, kill_switch: false, dry_run: true, collection_enabled: false, daily_request_budget: 2500, per_run_request_budget: 150, daily_item_cap: 25, max_sources_per_run: 8, max_runtime_seconds: 120, min_interval_ms: 750, baseline_completed_at: now },
  radar_sources: [{ id: "nta", name: "NTA", kind: "official", region: "India", body: "NTA", entry_url: "https://nta.ac.in/", feed_url: null, check_every_hours: 6, enabled: false, usability: "usable" }],
  radar_items: [{ id: "item-1", fingerprint: "fp-1", title: "NTA notice", link: "https://nta.ac.in/notice.pdf", published_at: now, deadline: null, detected_type: "exam_notification", body_name: "nta", pillar: "entrance-exam", official: false, usefulness_score: 40, status: "new", first_seen_at: now, last_seen_at: now }],
  radar_item_sources: [{ item_id: "item-1", source_id: "nta", source_title: "NTA notice", source_link: "https://nta.ac.in/notice.pdf", source_date: now, is_official: false }],
  radar_matches: [],
  radar_changes: [{ id: "change-1", page_kind: "exam", page_id: "exam-1", change_type: "result", field_name: "result_url", next_value: "https://nta.ac.in/result.pdf", evidence_url: "https://nta.ac.in/", official: true, status: "new", created_at: now }],
  radar_runs: [{ id: "run-1", started_at: now, finished_at: now, status: "partial", dry_run: true, kill_switch: false, baseline: false, request_count: 7, item_count: 1, baseline_item_count: 0, error_count: 1, budget_exhausted: false }],
  radar_run_sources: [{ run_id: "run-1", source_id: "nta", status: "http_error", http_status: 403, request_count: 1, item_count: 0, error_code: "HTTP_403", error_message: "source returned HTTP 403", duration_ms: 10 }],
  radar_dismissals: [],
  exams: [{ id: "exam-1", name: "UGC NET", slug: "ugc-net", pillar: "entrance-exam", official_website: "https://nta.ac.in/", verified_at: now }],
  sarkari_naukri: [],
  page_traffic: [{ url: "https://nta.ac.in/", clicks: 100, period_end: "2026-09-27" }],
};

beforeEach(() => {
  vi.clearAllMocks();
  mockFrom.mockImplementation((table: string) => chain(table === "radar_settings" ? tables[table] : tables[table] ?? []));
  mockRpc.mockResolvedValue({ data: null, error: null });
  mockInvoke.mockResolvedValue({ data: { ok: true, wrote: false, requestCount: 0, itemCount: 0, items: [], sources: [] }, error: null });
});

describe("radar live service", () => {
  it("maps real radar tables into the inbox contract", async () => {
    const data = await loadRadarInboxData();
    expect(data.settings).toMatchObject({ dryRun: true, collectionEnabled: false, dailyRequestBudget: 2500 });
    expect(data.items[0]).toMatchObject({ title: "NTA notice", official: false, sources: [expect.objectContaining({ sourceId: "nta", isOfficial: false })] });
    expect(data.changes[0].pageName).toBe("UGC NET");
    expect(data.runs[0].sources[0]).toMatchObject({ errorCode: "HTTP_403", requestCount: 1 });
    expect(data.requestsUsedToday).toBe(7);
    expect(data.trafficAvailable).toBe(true);
    expect(data.existingPages[0]).toMatchObject({ id: "exam-1", clicks: 100 });
  });

  it("treats a missing radar relation as a fixture fallback, not a generic failure", async () => {
    mockFrom.mockImplementation((table: string) => table === "radar_settings"
      ? { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: { code: "PGRST205", message: "missing schema cache" } }) }) }) }
      : chain([]));
    await expect(loadRadarInboxData()).rejects.toBeInstanceOf(RadarTablesAbsentError);
  });

  it("uses controlled RPCs for human controls", async () => {
    await setRadarKillSwitch(true);
    await dismissRadarItem("item-1", "duplicate");
    expect(mockRpc).toHaveBeenCalledWith("radar_set_kill_switch", { p_enabled: true });
    expect(mockRpc).toHaveBeenCalledWith("radar_dismiss_item", { p_item_id: "item-1", p_reason: "duplicate" });
  });

  it("sends manual lead facts without prose and requires explicit official confirmation", async () => {
    mockRpc.mockResolvedValue({ data: "item-1", error: null });
    await addRadarManualLead({ sourceId: "upsc", title: "UPSC notice", text: "UPSC notice\nDiscarded body prose.", officialConfirmed: false }, RADAR_SOURCES);
    const args = mockRpc.mock.calls[0][1];
    expect(args.p_title).toBe("UPSC notice");
    expect(args.p_official_confirmed).toBe(false);
    expect(JSON.stringify(args)).not.toContain("Discarded body prose");
  });

  it("invokes the collector dry-run action without a write flag", async () => {
    await dryRunRadarNow(["upsc", "cbse"]);
    expect(mockInvoke).toHaveBeenCalledWith("bulletin-radar-collector", { body: { action: "dry-run", sourceIds: ["upsc", "cbse"] } });
  });
});
