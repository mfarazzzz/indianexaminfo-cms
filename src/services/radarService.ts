import { db } from "@/lib/supabase/client";
import { dedupeCandidates } from "@/lib/bulletin/radar/core.mjs";
import { manualLeadCandidate, type ManualLeadInput } from "@/lib/bulletin/radar/manualLead";
import type {
  ExistingPage,
  RadarChange,
  RadarInboxData,
  RadarItem,
  RadarItemStatus,
  RadarMatch,
  RadarRun,
  RadarSettings,
  RadarSource,
  RadarSourceRun,
} from "@/lib/bulletin/radar/types";

type Row = Record<string, unknown>;
type Result<T> = { data: T | null; error: { code?: string; message?: string } | null };

export class RadarTablesAbsentError extends Error {
  constructor() {
    super("Live radar tables are absent. Showing saved fixtures instead.");
    this.name = "RadarTablesAbsentError";
  }
}

function missingObject(error: unknown) {
  const value = error as { code?: string; message?: string } | null;
  const code = String(value?.code ?? "");
  return code === "42P01" || code === "PGRST205" || code === "PGRST202"
    || /does not exist|schema cache|relation .* not found/i.test(String(value?.message ?? ""));
}

function unwrap<T>(result: Result<T>): T {
  if (result.error) {
    if (missingObject(result.error)) throw new RadarTablesAbsentError();
    throw result.error;
  }
  return result.data as T;
}

// The unapplied radar schema has no generated database types yet.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function rows<T>(table: string, build: (query: any) => Promise<Result<T>>): Promise<T> {
  try {
    return unwrap(await build(db.from(table)));
  } catch (error) {
    if (error instanceof RadarTablesAbsentError) throw error;
    if (missingObject(error)) throw new RadarTablesAbsentError();
    throw error;
  }
}

function bool(value: unknown, fallback: boolean) {
  return typeof value === "boolean" ? value : fallback;
}

function int(value: unknown, fallback: number) {
  return Number.isSafeInteger(value) && (value as number) > 0 ? value as number : fallback;
}

function mapSettings(row: Row): RadarSettings {
  return {
    killSwitch: bool(row.kill_switch, false),
    dryRun: bool(row.dry_run, true),
    collectionEnabled: bool(row.collection_enabled, false),
    dailyRequestBudget: int(row.daily_request_budget, 2500),
    perRunRequestBudget: int(row.per_run_request_budget, 150),
    dailyItemCap: int(row.daily_item_cap, 25),
    maxSourcesPerRun: int(row.max_sources_per_run, 8),
    maxRuntimeSeconds: int(row.max_runtime_seconds, 120),
    minIntervalMs: Number.isSafeInteger(row.min_interval_ms) && (row.min_interval_ms as number) >= 0 ? row.min_interval_ms as number : 750,
  };
}

function mapSource(row: Row): RadarSource {
  return {
    id: String(row.id),
    name: String(row.name),
    kind: row.kind as RadarSource["kind"],
    region: String(row.region),
    body: String(row.body),
    url: String(row.entry_url),
    feedUrl: row.feed_url ? String(row.feed_url) : null,
    checkEveryHours: int(row.check_every_hours, 12),
    enabled: bool(row.enabled, false),
    usability: row.usability as RadarSource["usability"],
    robots: { status: row.last_robots_status == null ? null : Number(row.last_robots_status), disallowAll: false },
    terms: { status: row.last_terms_status == null ? null : Number(row.last_terms_status), explicitProhibition: false },
    lastCheckedAt: row.last_checked_at ? String(row.last_checked_at) : null,
  };
}

function mapPages(exams: Row[], vacancies: Row[], traffic: Row[]): ExistingPage[] {
  const clicks = new Map<string, number>();
  for (const row of traffic) {
    const url = String(row.url);
    if (!clicks.has(url)) clicks.set(url, Number(row.clicks ?? 0));
  }
  return [
    ...exams.map((row) => ({
      id: String(row.id), kind: "exam" as const, slug: String(row.slug), name: String(row.name),
      pillar: String(row.pillar ?? "government-exam"), officialUrl: row.official_website ? String(row.official_website) : null,
      published: true, verified: row.verified_at != null, clicks: clicks.get(String(row.official_website ?? "")) ?? 0,
    })),
    ...vacancies.map((row) => ({
      id: String(row.id), kind: "vacancy" as const, slug: String(row.slug), name: String(row.title),
      pillar: "sarkari-naukri", officialUrl: row.official_notification_url ? String(row.official_notification_url) : null,
      published: true, verified: row.verified_at != null, clicks: clicks.get(String(row.official_notification_url ?? "")) ?? 0,
    })),
  ];
}

export function getRadarLastVisit(): string {
  try {
    const saved = localStorage.getItem("bulletin-radar-last-visit");
    if (saved && !Number.isNaN(Date.parse(saved))) return saved;
  } catch { /* private mode or node test */ }
  return new Date(Date.now() - 86_400_000).toISOString();
}

export function markRadarVisited() {
  try { localStorage.setItem("bulletin-radar-last-visit", new Date().toISOString()); } catch { /* non-blocking */ }
}

export async function loadRadarInboxData(): Promise<RadarInboxData> {
  const settingsRow = await rows<Row | null>("radar_settings", (query) => query.select("*").eq("singleton", true).maybeSingle());
  if (!settingsRow || Array.isArray(settingsRow)) throw new Error("Radar settings row is missing.");
  const today = new Date().toISOString().slice(0, 10);
  const [sourceRows, itemRows, occurrenceRows, matchRows, changeRows, runRows, runSourceRows, dismissalRows, examRows, vacancyRows, trafficRows, todayRequestRows] = await Promise.all([
    rows<Row[]>("radar_sources", (query) => query.select("*").order("id")),
    rows<Row[]>("radar_items", (query) => query.select("*").order("last_seen_at", { ascending: false }).limit(5000)),
    rows<Row[]>("radar_item_sources", (query) => query.select("*").limit(20000)),
    rows<Row[]>("radar_matches", (query) => query.select("*").limit(5000)),
    rows<Row[]>("radar_changes", (query) => query.select("*").order("created_at", { ascending: false }).limit(5000)),
    rows<Row[]>("radar_runs", (query) => query.select("*").order("started_at", { ascending: false }).limit(100)),
    rows<Row[]>("radar_run_sources", (query) => query.select("*").limit(5000)),
    rows<Row[]>("radar_dismissals", (query) => query.select("fingerprint").limit(5000)),
    rows<Row[]>("exams", (query) => query.select("id,name,slug,pillar,official_website,is_published,verified_at").eq("is_published", true).limit(2000)),
    rows<Row[]>("sarkari_naukri", (query) => query.select("id,title,slug,official_notification_url,workflow_status,verified_at").eq("workflow_status", "published").limit(2000)),
    rows<Row[]>("page_traffic", (query) => query.select("url,clicks,period_end").order("period_end", { ascending: false }).limit(5000)),
    rows<Row[]>("radar_runs", (query) => query.select("request_count").gte("started_at", `${today}T00:00:00.000Z`)),
  ]);
  const sources = sourceRows.map(mapSource);
  const sourceMap = new Map(sources.map((source) => [source.id, source]));
  const pages = mapPages(examRows, vacancyRows, trafficRows);
  const pageMap = new Map(pages.map((page) => [`${page.kind}:${page.id}`, page]));
  const matches = new Map<string, RadarMatch>();
  for (const row of matchRows) {
    const key = String(row.item_id);
    if (!matches.has(key)) matches.set(key, {
      pageId: String(row.page_id), pageKind: row.page_kind as RadarMatch["pageKind"],
      confidence: Number(row.confidence), reasons: Array.isArray(row.reasons) ? row.reasons.map(String) : [],
    });
  }
  const items: RadarItem[] = itemRows.map((row) => {
    const id = String(row.id);
    return {
      id, fingerprint: String(row.fingerprint), title: String(row.title), link: String(row.link),
      publishedAt: row.published_at ? String(row.published_at) : null,
      deadline: row.deadline ? String(row.deadline) : null,
      type: row.detected_type as RadarItem["type"], bodyName: row.body_name ? String(row.body_name) : null,
      pillar: String(row.pillar ?? "government-exam"), official: bool(row.official, false),
      usefulnessScore: Number(row.usefulness_score ?? 0), status: row.status as RadarItemStatus,
      firstSeenAt: String(row.first_seen_at), lastSeenAt: String(row.last_seen_at),
      sources: occurrenceRows.filter((entry) => String(entry.item_id) === id).map((entry) => {
        const source = sourceMap.get(String(entry.source_id));
        return {
          sourceId: String(entry.source_id), sourceKind: source?.kind ?? "aggregator",
          sourceName: source?.name ?? String(entry.source_id), sourceBody: source?.body ?? "",
          sourceRegion: source?.region ?? "", title: String(entry.source_title), link: String(entry.source_link),
          publishedAt: entry.source_date ? String(entry.source_date) : null, isOfficial: bool(entry.is_official, false),
        };
      }),
      match: matches.get(id) ?? null,
    };
  });
  const changes: RadarChange[] = changeRows.map((row) => {
    const page = pageMap.get(`${String(row.page_kind)}:${String(row.page_id)}`);
    return {
      id: String(row.id), itemId: row.item_id ? String(row.item_id) : null,
      pageId: String(row.page_id), pageKind: row.page_kind as RadarChange["pageKind"], pageName: page?.name ?? String(row.page_id),
      type: row.change_type as RadarChange["type"], fieldName: String(row.field_name),
      previousValue: row.previous_value ? String(row.previous_value) : null,
      nextValue: row.next_value ? String(row.next_value) : null,
      evidenceUrl: String(row.evidence_url), official: bool(row.official, false),
      status: row.status as RadarChange["status"], createdAt: String(row.created_at),
    };
  });
  const runs: RadarRun[] = runRows.map((row) => ({
    id: String(row.id), startedAt: String(row.started_at), finishedAt: row.finished_at ? String(row.finished_at) : null,
    status: row.status as RadarRun["status"], dryRun: bool(row.dry_run, true), killSwitch: bool(row.kill_switch, false),
    baseline: bool(row.baseline, false), requestCount: Number(row.request_count ?? 0), itemCount: Number(row.item_count ?? 0),
    baselineItemCount: Number(row.baseline_item_count ?? 0), errorCount: Number(row.error_count ?? 0),
    budgetExhausted: bool(row.budget_exhausted, false),
    sources: runSourceRows.filter((entry) => String(entry.run_id) === String(row.id)).map((entry) => ({
      sourceId: String(entry.source_id), status: entry.status as RadarSourceRun["status"],
      httpStatus: entry.http_status == null ? null : Number(entry.http_status), requestCount: Number(entry.request_count ?? 0),
      itemCount: Number(entry.item_count ?? 0), errorCode: entry.error_code ? String(entry.error_code) : null,
      errorMessage: entry.error_message ? String(entry.error_message) : null, durationMs: Number(entry.duration_ms ?? 0),
    })),
  }));
  return {
    items, changes, runs, sources,
    dismissedFingerprints: dismissalRows.map((row) => String(row.fingerprint)),
    lastVisitAt: getRadarLastVisit(), baselineComplete: settingsRow.baseline_completed_at != null,
    existingPages: pages, trafficAvailable: trafficRows.length > 0,
    settings: mapSettings(settingsRow),
    requestsUsedToday: todayRequestRows.reduce((sum, row) => sum + Number(row.request_count ?? 0), 0),
  };
}

async function rpc(name: string, args: Record<string, unknown>) {
  const { error } = await db.rpc(name, args);
  if (error) throw error;
}

export const setRadarKillSwitch = (enabled: boolean) => rpc("radar_set_kill_switch", { p_enabled: enabled });
export const setRadarCollectionEnabled = (enabled: boolean) => rpc("radar_set_collection_enabled", { p_enabled: enabled });
export const setRadarDryRun = (enabled: boolean) => rpc("radar_set_dry_run", { p_enabled: enabled });
export const setRadarSourceEnabled = (sourceId: string, enabled: boolean) => rpc("radar_set_source_enabled", { p_source_id: sourceId, p_enabled: enabled });
export const dismissRadarItem = (itemId: string, reason = "") => rpc("radar_dismiss_item", { p_item_id: itemId, p_reason: reason });
export const reviewRadarChange = (changeId: string, status: "reviewed" | "dismissed" | "applied") => rpc("radar_review_change", { p_change_id: changeId, p_status: status });

export async function addRadarManualLead(input: ManualLeadInput, sources: RadarSource[]): Promise<string> {
  const candidate = manualLeadCandidate(input, sources);
  const proposed = dedupeCandidates([candidate])[0];
  if (!proposed) throw new Error("Lead refused: test content is not allowed.");
  const { data, error } = await db.rpc("radar_add_manual_lead", {
    p_item_id: proposed.id,
    p_fingerprint: proposed.fingerprint,
    p_title: proposed.title,
    p_link: proposed.link,
    p_detected_type: proposed.type,
    p_body_name: proposed.bodyName,
    p_pillar: proposed.pillar,
    p_source_id: proposed.sources[0].sourceId,
    p_published_at: proposed.publishedAt,
    p_deadline: proposed.deadline,
    p_official_confirmed: input.officialConfirmed === true,
  });
  if (error) throw error;
  return String(data);
}

export interface RadarDryRunResponse {
  ok: boolean;
  wrote: boolean;
  killed?: boolean;
  requestCount: number;
  itemCount: number;
  budgetExhausted?: boolean;
  items: Array<{ title: string; link: string; type: string; official: boolean; trust: string; status: string }>;
  sources: RadarSourceRun[];
  error?: string;
  code?: string;
}

export async function dryRunRadarNow(sourceIds: string[] = []): Promise<RadarDryRunResponse> {
  const { data, error } = await db.functions.invoke("bulletin-radar-collector", { body: { action: "dry-run", sourceIds } });
  if (error) throw error;
  const body = data as RadarDryRunResponse | null;
  if (!body || typeof body.ok !== "boolean") throw new Error("The collector returned no readable result.");
  if (!body.ok && body.error) throw new Error(body.error);
  return body;
}
