// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { createHandler, type RadarStore } from "./index";

const NOW = "2026-11-29T06:00:00.000Z";
const settingsRow = {
  singleton: true,
  collection_enabled: false,
  dry_run: true,
  kill_switch: false,
  daily_request_budget: 2500,
  per_run_request_budget: 150,
  daily_item_cap: 25,
  max_sources_per_run: 8,
  max_runtime_seconds: 120,
  min_interval_ms: 0,
  baseline_completed_at: null,
};
const sourceRows = [
  { id: "upsc", name: "UPSC", kind: "official", region: "India", body: "UPSC", entry_url: "https://www.upsc.gov.in/", feed_url: null, check_every_hours: 6, enabled: false, usability: "unusable", last_checked_at: null },
  { id: "nta", name: "NTA", kind: "official", region: "India", body: "NTA", entry_url: "https://nta.ac.in/", feed_url: null, check_every_hours: 6, enabled: true, usability: "usable", last_checked_at: null },
];

function store(overrides: Partial<RadarStore> = {}) {
  return {
    settings: vi.fn(async () => settingsRow),
    sources: vi.fn(async () => sourceRows),
    requestsUsedToday: vi.fn(async () => 0),
    previousState: vi.fn(async () => ({ items: [], occurrences: [], dismissals: [], matches: [] })),
    existingPages: vi.fn(async () => []),
    snapshots: vi.fn(async () => []),
    saveCollection: vi.fn(async () => undefined),
    ...overrides,
  };
}

function caller(role: "super-admin" | "editor" = "super-admin", user: { id: string } | null = { id: "user-1" }) {
  return {
    auth: { getUser: vi.fn(async () => ({ data: { user }, error: null })) },
    rpc: vi.fn(async () => ({ data: role, error: null })),
  };
}

function handler(options: Parameters<typeof createHandler>[0] = {}) {
  const fakeCaller = caller();
  return createHandler({
    env: { get: (name) => ({
      SUPABASE_URL: "https://project.supabase.co",
      SUPABASE_ANON_KEY: "anon",
      SUPABASE_SERVICE_ROLE_KEY: "service",
      ALLOWED_ORIGINS: "https://admincms1.indianexaminfo.com",
    })[name] },
    createClient: (() => fakeCaller) as unknown as Parameters<typeof createHandler>[0]["createClient"],
    now: () => NOW,
    logger: () => undefined,
    ...options,
  });
}

function request(body: unknown, auth = "Bearer user-jwt", origin = "https://admincms1.indianexaminfo.com") {
  return new Request("https://project.supabase.co/functions/v1/bulletin-radar-collector", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: auth, Origin: origin },
    body: JSON.stringify(body),
  });
}

function response(url: string, status: number, text: string, contentType = "application/rss+xml") {
  return { ok: status >= 200 && status < 300, status, url, contentType, text } as Response;
}

const rss = (title: string, link: string) => `<rss><channel><item><title>${title}</title><link>${link}</link><pubDate>Sat, 28 Nov 2026 10:00:00 +0000</pubDate></item></channel></rss>`;

describe("bulletin radar collector wrapper", () => {
  it("answers CMS preflight before authentication", async () => {
    const res = await handler()(new Request("https://project.supabase.co/functions/v1/bulletin-radar-collector", {
      method: "OPTIONS",
      headers: { Origin: "https://admincms1.indianexaminfo.com", "Access-Control-Request-Method": "POST" },
    }));
    expect(res.status).toBe(200);
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe("https://admincms1.indianexaminfo.com");
  });

  it("refuses a foreign origin and an unauthenticated call", async () => {
    expect((await handler()(request({ action: "dry-run" }, "Bearer x", "https://evil.example"))).status).toBe(403);
    expect((await handler()(request({ action: "dry-run" }, ""))).status).toBe(401);
  });

  it("requires super-admin, not merely a valid user", async () => {
    const fakeCaller = caller("editor");
    const fakeStore = store();
    const run = handler({ createClient: (() => fakeCaller) as unknown as Parameters<typeof createHandler>[0]["createClient"], store: fakeStore });
    const res = await run(request({ action: "dry-run" }));
    expect(res.status).toBe(403);
    expect(fakeStore.settings).not.toHaveBeenCalled();
  });

  it("dry-runs at most three enabled or named sources and writes nothing", async () => {
    const fakeStore = store();
    const fetchImpl = vi.fn(async (url: string) => url.includes("upsc")
      ? response(url, 403, "blocked", "text/html")
      : response(url, 200, rss("NTA UGC NET Corrigendum 2026", "https://nta.ac.in/corrigendum.pdf")));
    const logs: Record<string, unknown>[] = [];
    const res = await handler({ store: fakeStore, fetchImpl: fetchImpl as unknown as typeof fetch, logger: (entry) => logs.push(entry) })(request({ action: "dry-run", sourceIds: ["upsc", "nta"] }));
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.wrote).toBe(false);
    expect(body.requestCount).toBe(2);
    expect(body.sources).toEqual(expect.arrayContaining([
      expect.objectContaining({ sourceId: "upsc", status: "http_error", httpStatus: 403, errorCode: "HTTP_403" }),
      expect.objectContaining({ sourceId: "nta", status: "ok", httpStatus: 200 }),
    ]));
    expect(body.items[0]).toMatchObject({ title: "NTA UGC NET Corrigendum 2026", official: true });
    expect(fakeStore.saveCollection).not.toHaveBeenCalled();
    expect(JSON.stringify(logs)).not.toContain("corrigendum.pdf");
  });

  it("limits an unnamed dry run to three enabled sources", async () => {
    const rows = Array.from({ length: 4 }, (_, index) => ({
      ...sourceRows[1], id: `nta-${index + 1}`, name: `NTA ${index + 1}`,
      entry_url: `https://nta.ac.in/${index + 1}`,
    }));
    const fakeStore = store({ sources: vi.fn(async () => rows) });
    const fetchImpl = vi.fn(async (url: string) => response(url, 200, rss("NTA Exam Calendar", "https://nta.ac.in/calendar.pdf")));
    const res = await handler({ store: fakeStore, fetchImpl: fetchImpl as unknown as typeof fetch })(request({ action: "dry-run" }));
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    expect(body.sources).toHaveLength(3);
    expect(body.wrote).toBe(false);
  });

  it("honours the kill switch before any fetch", async () => {
    const fakeStore = store({ settings: vi.fn(async () => ({ ...settingsRow, kill_switch: true })) });
    const fetchImpl = vi.fn();
    const res = await handler({ store: fakeStore, fetchImpl })(request({ action: "dry-run", sourceIds: ["nta"] }));
    expect(await res.json()).toMatchObject({ killed: true, wrote: false, requestCount: 0 });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("keeps dry-run collection write-free even when collection is enabled", async () => {
    const fakeStore = store({ settings: vi.fn(async () => ({ ...settingsRow, collection_enabled: true })) });
    const fetchImpl = vi.fn(async (url: string) => response(url, 200, rss("NTA Exam Calendar", "https://nta.ac.in/calendar.pdf")));
    const res = await handler({ store: fakeStore, fetchImpl: fetchImpl as unknown as typeof fetch })(request({ action: "collect" }));
    const body = await res.json();
    expect(body.wrote).toBe(false);
    expect(body.dryRun).toBe(true);
    expect(fakeStore.saveCollection).not.toHaveBeenCalled();
  });

  it("persists a silent baseline only when collection and dry-run flags allow it", async () => {
    const fakeStore = store({ settings: vi.fn(async () => ({ ...settingsRow, collection_enabled: true, dry_run: false })) });
    const fetchImpl = vi.fn(async (url: string) => response(url, 200, rss("NTA UGC NET Notification 2026", "https://nta.ac.in/notification.pdf")));
    const res = await handler({ store: fakeStore, fetchImpl: fetchImpl as unknown as typeof fetch })(request({ action: "collect" }));
    const body = await res.json();
    expect(body.wrote).toBe(true);
    expect(body.baseline).toBe(true);
    expect(body.baselineItemCount).toBe(1);
    expect(body.items[0].status).toBe("seen");
    expect(fakeStore.saveCollection).toHaveBeenCalledWith(expect.objectContaining({ baselineCompleted: true }));
  });

  it("does not persist when the kill switch is raised immediately before writing", async () => {
    let settingsReads = 0;
    const fakeStore = store({ settings: vi.fn(async () => {
      settingsReads += 1;
      return { ...settingsRow, collection_enabled: true, dry_run: false, kill_switch: settingsReads > 1 };
    }) });
    const fetchImpl = vi.fn(async (url: string) => response(url, 200, rss("NTA Exam Calendar", "https://nta.ac.in/calendar.pdf")));
    const res = await handler({ store: fakeStore, fetchImpl: fetchImpl as unknown as typeof fetch })(request({ action: "collect" }));
    const body = await res.json();
    expect(body).toMatchObject({ wrote: false, killed: true });
    expect(fakeStore.saveCollection).not.toHaveBeenCalled();
  });

  it("reports absent radar tables plainly", async () => {
    const fakeStore = store({ settings: vi.fn(async () => { throw Object.assign(new Error("missing"), { code: "42P01" }); }) });
    const res = await handler({ store: fakeStore })(request({ action: "dry-run" }));
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ code: "TABLES_ABSENT", wrote: false });
  });

  it("accepts a scheduled service-role call", async () => {
    const token = `header.${btoa(JSON.stringify({ role: "service_role" }))}.signature`;
    const fakeCaller = caller("editor", null);
    const fakeStore = store();
    const res = await handler({ createClient: (() => fakeCaller) as unknown as Parameters<typeof createHandler>[0]["createClient"], store: fakeStore })(request({ action: "dry-run", sourceIds: ["nta"] }, `Bearer ${token}`, ""));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ serviceCaller: true, wrote: false });
  });

  it("stops before fetching when the daily request budget is spent", async () => {
    const fakeStore = store({ requestsUsedToday: vi.fn(async () => 2500) });
    const fetchImpl = vi.fn();
    const res = await handler({ store: fakeStore, fetchImpl })(request({ action: "dry-run", sourceIds: ["nta"] }));
    const body = await res.json();
    expect(body.budgetExhausted).toBe(true);
    expect(body.requestCount).toBe(0);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
