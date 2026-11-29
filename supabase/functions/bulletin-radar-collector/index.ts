import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { collectSources, watchPages } from "./collector.mjs";
import { officialLabel } from "./core.mjs";
import type {
  ExistingPage,
  RadarChange,
  RadarCollectResult,
  RadarItem,
  RadarItemStatus,
  RadarMatch,
  RadarPageSnapshot,
  RadarSettings,
  RadarSource,
  RadarWatchResult,
} from "./types";

const UA = "IndianExamInfoBulletinRadar/0.1 (official-source collector; https://www.indianexaminfo.com/contact)";
const MAX_BODY_BYTES = 4096;
const MAX_DRY_RUN_SOURCES = 3;

type Row = Record<string, unknown>;
type QueryResult<T> = { data: T | null; error: { code?: string; message?: string } | null };
// The Edge client is intentionally untyped: the radar proposal is not applied yet.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

interface RawRadarState {
  items: Row[];
  occurrences: Row[];
  dismissals: Row[];
  matches: Row[];
}

export interface RadarStore {
  settings(): Promise<Row | null>;
  sources(): Promise<Row[]>;
  requestsUsedToday(startOfDay: string): Promise<number>;
  previousState(): Promise<RawRadarState>;
  existingPages(): Promise<ExistingPage[]>;
  snapshots(): Promise<RadarPageSnapshot[]>;
  saveCollection(input: {
    sourceResult: RadarCollectResult;
    watchResult: RadarWatchResult;
    baselineCompleted: boolean;
    completedAt: string;
  }): Promise<void>;
}

export interface HandlerOptions {
  env?: { get(name: string): string | undefined };
  createClient?: typeof createClient;
  fetchImpl?: typeof fetch;
  store?: RadarStore;
  now?: () => string;
  logger?: (entry: Row) => void;
}

class RadarStoreError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

function envValue(env: { get(name: string): string | undefined }, name: string) {
  return env.get(name) ?? "";
}

function allowedOrigins(env: { get(name: string): string | undefined }) {
  return envValue(env, "ALLOWED_ORIGINS").split(",").map((value) => value.trim()).filter(Boolean);
}

function corsFor(origin: string | null, allowed: readonly string[]) {
  const permitted = !origin || allowed.includes(origin);
  return {
    permitted,
    headers: {
      ...(permitted && origin ? { "Access-Control-Allow-Origin": origin, Vary: "Origin" } : {}),
      "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
    },
  };
}

function json(body: unknown, status: number, headers: Record<string, string>) {
  return new Response(JSON.stringify(body), { status, headers: { ...headers, "Content-Type": "application/json" } });
}

function storeError(error: unknown): RadarStoreError {
  const code = String((error as { code?: string } | null)?.code ?? "");
  const message = String((error as { message?: string } | null)?.message ?? "");
  if (code === "42P01" || code === "PGRST205" || code === "PGRST202" || /does not exist|schema cache/i.test(message)) {
    return new RadarStoreError("TABLES_ABSENT", "Radar tables are absent. Apply the approved proposal first.");
  }
  return new RadarStoreError("RADAR_STORE", "The radar store could not complete the operation.");
}

function unwrap<T>(result: QueryResult<T>): T {
  if (result.error) throw storeError(result.error);
  return (result.data ?? []) as T;
}

function bool(value: unknown, fallback: boolean) {
  return typeof value === "boolean" ? value : fallback;
}

function int(value: unknown, fallback: number) {
  return Number.isSafeInteger(value) && (value as number) > 0 ? value as number : fallback;
}

function mapSettings(row: Row | null): RadarSettings {
  if (!row || Array.isArray(row)) throw new RadarStoreError("SETTINGS_MISSING", "Radar settings are missing.");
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

function mapItems(state: RawRadarState, sources: RadarSource[]): RadarItem[] {
  const sourceMap = new Map(sources.map((source) => [source.id, source]));
  const matches = new Map<string, RadarMatch>();
  for (const row of state.matches) {
    const key = String(row.item_id);
    if (!matches.has(key)) {
      matches.set(key, {
        pageId: String(row.page_id),
        pageKind: row.page_kind as RadarMatch["pageKind"],
        confidence: Number(row.confidence),
        reasons: Array.isArray(row.reasons) ? row.reasons.map(String) : [],
      });
    }
  }
  return state.items.map((row) => {
    const id = String(row.id);
    const occurrences = state.occurrences.filter((entry) => String(entry.item_id) === id).map((entry) => {
      const source = sourceMap.get(String(entry.source_id));
      return {
        sourceId: String(entry.source_id),
        sourceKind: source?.kind ?? "aggregator",
        sourceName: source?.name ?? String(entry.source_id),
        sourceBody: source?.body ?? "",
        sourceRegion: source?.region ?? "",
        title: String(entry.source_title),
        link: String(entry.source_link),
        publishedAt: entry.source_date ? String(entry.source_date) : null,
        isOfficial: bool(entry.is_official, false),
      };
    });
    return {
      id,
      fingerprint: String(row.fingerprint),
      title: String(row.title),
      link: String(row.link),
      publishedAt: row.published_at ? String(row.published_at) : null,
      deadline: row.deadline ? String(row.deadline) : null,
      type: row.detected_type as RadarItem["type"],
      bodyName: row.body_name ? String(row.body_name) : null,
      pillar: String(row.pillar ?? "government-exam"),
      official: bool(row.official, false),
      usefulnessScore: Number(row.usefulness_score ?? 0),
      status: row.status as RadarItemStatus,
      firstSeenAt: String(row.first_seen_at),
      lastSeenAt: String(row.last_seen_at),
      sources: occurrences,
      match: matches.get(id) ?? null,
    };
  });
}

function mapSnapshot(row: Row): RadarPageSnapshot {
  return {
    pageKind: row.page_kind as RadarPageSnapshot["pageKind"],
    pageId: String(row.page_id),
    officialUrl: String(row.official_url),
    factsHash: String(row.facts_hash),
    facts: row.facts as RadarPageSnapshot["facts"],
    httpStatus: row.http_status == null ? null : Number(row.http_status),
    checkedAt: String(row.checked_at),
  };
}

async function queryRows<T>(db: Db, table: string, build: (query: Db) => Promise<QueryResult<T>>): Promise<T> {
  try {
    return unwrap(await build(db.from(table)));
  } catch (error) {
    if (error instanceof RadarStoreError) throw error;
    throw storeError(error);
  }
}

async function writeRows(db: Db, table: string, rows: Row[], onConflict?: string) {
  if (rows.length === 0) return;
  try {
    const result = await db.from(table).upsert(rows, onConflict ? { onConflict } : undefined);
    if (result.error) throw result.error;
  } catch (error) {
    throw storeError(error);
  }
}

function supabaseStore(db: Db): RadarStore {
  return {
    async settings() {
      return await queryRows<Row | null>(db, "radar_settings", (query) => query.select("*").eq("singleton", true).maybeSingle());
    },
    async sources() {
      return await queryRows<Row[]>(db, "radar_sources", (query) => query.select("*").order("id"));
    },
    async requestsUsedToday(startOfDay) {
      const rows = await queryRows<Row[]>(db, "radar_runs", (query) => query.select("request_count").gte("started_at", startOfDay));
      return rows.reduce((sum, row) => sum + Number(row.request_count ?? 0), 0);
    },
    async previousState() {
      const [items, occurrences, dismissals, matches] = await Promise.all([
        queryRows<Row[]>(db, "radar_items", (query) => query.select("*").order("last_seen_at", { ascending: false }).limit(5000)),
        queryRows<Row[]>(db, "radar_item_sources", (query) => query.select("*").limit(20000)),
        queryRows<Row[]>(db, "radar_dismissals", (query) => query.select("fingerprint").limit(5000)),
        queryRows<Row[]>(db, "radar_matches", (query) => query.select("*").limit(5000)),
      ]);
      return { items, occurrences, dismissals, matches };
    },
    async existingPages() {
      const [exams, vacancies, traffic] = await Promise.all([
        queryRows<Row[]>(db, "exams", (query) => query.select("id,name,slug,pillar,official_website,is_published,verified_at").eq("is_published", true).limit(2000)),
        queryRows<Row[]>(db, "sarkari_naukri", (query) => query.select("id,title,slug,official_notification_url,workflow_status,verified_at").eq("workflow_status", "published").limit(2000)),
        queryRows<Row[]>(db, "page_traffic", (query) => query.select("url,clicks,period_end").order("period_end", { ascending: false }).limit(5000)),
      ]);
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
    },
    async snapshots() {
      const rows = await queryRows<Row[]>(db, "radar_page_snapshots", (query) => query.select("*"));
      return rows.map(mapSnapshot);
    },
    async saveCollection({ sourceResult, watchResult, baselineCompleted, completedAt }) {
      for (const run of [sourceResult.run, watchResult.run]) {
        await writeRows(db, "radar_runs", [{
          id: run.id, started_at: run.startedAt, finished_at: run.finishedAt, status: run.status,
          dry_run: run.dryRun, kill_switch: run.killSwitch, baseline: run.baseline,
          request_count: run.requestCount, item_count: run.itemCount, baseline_item_count: run.baselineItemCount,
          error_count: run.errorCount, budget_exhausted: run.budgetExhausted,
        }], "id");
        await writeRows(db, "radar_run_sources", run.sources.map((source) => ({
          run_id: run.id, source_id: source.sourceId, status: source.status, http_status: source.httpStatus ?? null,
          request_count: source.requestCount, item_count: source.itemCount, error_code: source.errorCode ?? null,
          error_message: source.errorMessage ?? null, duration_ms: source.durationMs,
        })), "run_id,source_id");
      }
      await writeRows(db, "radar_items", sourceResult.items.map((item) => ({
        id: item.id, fingerprint: item.fingerprint, title: item.title, link: item.link,
        published_at: item.publishedAt ?? null, deadline: item.deadline ?? null, detected_type: item.type,
        body_name: item.bodyName ?? null, pillar: item.pillar, official: item.official,
        usefulness_score: item.usefulnessScore, status: item.status,
        first_seen_at: item.firstSeenAt, last_seen_at: item.lastSeenAt,
      })), "fingerprint");
      await writeRows(db, "radar_item_sources", sourceResult.items.flatMap((item) => item.sources.map((source) => ({
        item_id: item.id, source_id: source.sourceId, source_title: source.title, source_link: source.link,
        source_date: source.publishedAt ?? null, is_official: source.isOfficial,
      }))), "item_id,source_id,source_link");
      await writeRows(db, "radar_matches", sourceResult.items.filter((item) => item.match).map((item) => ({
        item_id: item.id, page_kind: item.match!.pageKind, page_id: item.match!.pageId,
        confidence: item.match!.confidence, reasons: item.match!.reasons,
      })), "item_id,page_kind,page_id");
      await writeRows(db, "radar_changes", watchResult.changes.map((change: RadarChange) => ({
        id: change.id, item_id: change.itemId ?? null, page_kind: change.pageKind, page_id: change.pageId,
        change_type: change.type, field_name: change.fieldName, previous_value: change.previousValue ?? null,
        next_value: change.nextValue ?? null, evidence_url: change.evidenceUrl, official: change.official,
        status: change.status, created_at: change.createdAt,
      })), "id");
      await writeRows(db, "radar_page_snapshots", watchResult.snapshots.map((snapshot) => ({
        page_kind: snapshot.pageKind, page_id: snapshot.pageId, official_url: snapshot.officialUrl,
        facts_hash: snapshot.factsHash, facts: snapshot.facts, http_status: snapshot.httpStatus, checked_at: snapshot.checkedAt,
      })), "page_kind,page_id");
      for (const source of sourceResult.run.sources.filter((entry) => !entry.sourceId.startsWith("page:"))) {
        try {
          const result = await db.from("radar_sources").update({
            last_http_status: source.httpStatus ?? null,
            last_checked_at: sourceResult.run.finishedAt,
            ...(source.status === "ok" ? { last_success_at: sourceResult.run.finishedAt } : {}),
            updated_at: sourceResult.run.finishedAt,
          }).eq("id", source.sourceId);
          if (result.error) throw result.error;
        } catch (error) {
          throw storeError(error);
        }
      }
      if (baselineCompleted) {
        try {
          const result = await db.from("radar_settings").update({ baseline_completed_at: completedAt, updated_at: completedAt }).eq("singleton", true);
          if (result.error) throw result.error;
        } catch (error) {
          throw storeError(error);
        }
      }
    },
  };
}

function jwtRole(token: string) {
  try {
    const payload = token.split(".")[1];
    return JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/"))).role;
  } catch {
    return "";
  }
}

function safeLog(logger: (entry: Row) => void, entry: Row) {
  try { logger(entry); } catch { /* logging never breaks collection */ }
}

export function createHandler(options: HandlerOptions = {}) {
  const env = options.env ?? (typeof Deno !== "undefined" ? Deno.env : { get: () => undefined });
  const clientFactory = options.createClient ?? createClient;
  const fetchImpl = options.fetchImpl ?? fetch;
  const now = options.now ?? (() => new Date().toISOString());
  const logger = options.logger ?? ((entry) => console.log(JSON.stringify(entry)));
  const origins = allowedOrigins(env);

  return async (req: Request): Promise<Response> => {
    const cors = corsFor(req.headers.get("Origin"), origins);
    if (!cors.permitted) return json({ ok: false, error: "Origin not allowed" }, 403, cors.headers);
    if (req.method === "OPTIONS") return new Response("ok", { headers: cors.headers });
    if (req.method !== "POST") return json({ ok: false, error: "Method not allowed" }, 405, cors.headers);

    const supabaseUrl = envValue(env, "SUPABASE_URL");
    const anonKey = envValue(env, "SUPABASE_ANON_KEY");
    const serviceKey = envValue(env, "SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !anonKey || !serviceKey) return json({ ok: false, error: "Radar server configuration is incomplete." }, 503, cors.headers);

    const authHeader = req.headers.get("Authorization") ?? "";
    if (!authHeader.startsWith("Bearer ")) return json({ ok: false, error: "Please sign in to the CMS first." }, 401, cors.headers);
    const token = authHeader.slice(7);
    const caller = clientFactory(supabaseUrl, anonKey, { global: { headers: { Authorization: authHeader } }, auth: { persistSession: false } });
    const { data: userData, error: userError } = await caller.auth.getUser();
    let serviceCaller = false;
    if (userError || !userData.user) {
      serviceCaller = jwtRole(token) === "service_role";
      if (!serviceCaller) return json({ ok: false, error: "Your session expired. Sign in again." }, 401, cors.headers);
    } else {
      const { data: role, error: roleError } = await caller.rpc("current_user_role");
      if (roleError || role !== "super-admin") return json({ ok: false, error: "Only a super-admin may run the radar." }, 403, cors.headers);
    }

    let body: { action?: unknown; sourceIds?: unknown };
    try {
      const raw = await req.text();
      if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) return json({ ok: false, error: "Request body is too large." }, 413, cors.headers);
      body = JSON.parse(raw);
      if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("bad body");
    } catch {
      return json({ ok: false, error: "Invalid JSON body." }, 400, cors.headers);
    }
    const action = body.action === "dry-run" ? "dry-run" : body.action === "collect" ? "collect" : "";
    if (!action) return json({ ok: false, error: "Action must be dry-run or collect." }, 400, cors.headers);
    const named = Array.isArray(body.sourceIds)
      ? [...new Set(body.sourceIds.filter((value): value is string => typeof value === "string" && value.trim().length > 0).map((value) => value.trim()))]
      : [];
    if (named.length > MAX_DRY_RUN_SOURCES) return json({ ok: false, error: `A dry run may name at most ${MAX_DRY_RUN_SOURCES} sources.` }, 400, cors.headers);

    const admin = clientFactory(supabaseUrl, serviceKey, { auth: { persistSession: false } });
    const store = options.store ?? supabaseStore(admin);
    let settingsRow: Row | null;
    let sourceRows: Row[];
    try {
      settingsRow = await store.settings();
      sourceRows = await store.sources();
    } catch (error) {
      const safe = error instanceof RadarStoreError ? error : storeError(error);
      return json({ ok: false, wrote: false, error: safe.message, code: safe.code }, safe.code === "TABLES_ABSENT" ? 503 : 500, cors.headers);
    }
    const settings = mapSettings(settingsRow);
    if (settings.killSwitch) return json({ ok: true, killed: true, wrote: false, requestCount: 0, items: [], sources: [] }, 200, cors.headers);
    if (!settings.dryRun && !settings.collectionEnabled) return json({ ok: false, killed: true, wrote: false, error: "Collection and dry-run are both OFF." }, 200, cors.headers);

    const sources = sourceRows.map(mapSource);
    const namedSet = new Set(named);
    if (named.some((id) => !sources.some((source) => source.id === id))) {
      return json({ ok: false, error: "One or more named sources do not exist." }, 400, cors.headers);
    }
    const selected = action === "dry-run"
      ? (named.length > 0
        ? sources.filter((source) => namedSet.has(source.id)).slice(0, MAX_DRY_RUN_SOURCES).map((source) => ({ ...source, enabled: true, usability: "usable" as const }))
        : sources.filter((source) => source.enabled && source.usability !== "unusable"))
      : sources;

    const startedAt = now();
    const startOfDay = `${startedAt.slice(0, 10)}T00:00:00.000Z`;
    let requestsUsedToday = 0;
    let previousItems: RadarItem[] = [];
    let dismissedFingerprints: string[] = [];
    let pages: ExistingPage[] = [];
    let snapshots: RadarPageSnapshot[] = [];
    try {
      requestsUsedToday = await store.requestsUsedToday(startOfDay);
      if (action === "collect") {
        const state = await store.previousState();
        previousItems = mapItems(state, sources);
        dismissedFingerprints = state.dismissals.map((row) => String(row.fingerprint));
        pages = await store.existingPages();
        snapshots = await store.snapshots();
      }
    } catch (error) {
      const safe = error instanceof RadarStoreError ? error : storeError(error);
      return json({ ok: false, wrote: false, error: safe.message, code: safe.code }, 500, cors.headers);
    }

    const baseline = Boolean((settingsRow as Row | null)?.baseline_completed_at == null);
    const fetchWithPolicy: typeof fetch = async (input, init) => {
      const response = await fetchImpl(input, {
        ...init,
        headers: { ...(init?.headers ?? {}), "User-Agent": UA, Accept: "text/html,application/rss+xml,application/xml;q=0.9,*/*;q=0.5" },
        signal: AbortSignal.timeout(25_000),
      });
      return response;
    };

    let writeAttempted = false;
    let killed = false;
    let killPoll: ReturnType<typeof setInterval> | null = null;
    try {
      killPoll = setInterval(() => {
        void store.settings().then((row) => { if (row && !Array.isArray(row) && row.kill_switch === true) killed = true; }).catch(() => undefined);
      }, 5000);
      const sourceResult = await collectSources({
        sources: selected,
        fetchImpl: fetchWithPolicy,
        settings: {
          ...settings,
          dryRun: action === "dry-run" ? true : settings.dryRun,
          collectionEnabled: action === "dry-run" ? false : settings.collectionEnabled,
          maxSourcesPerRun: action === "dry-run" ? MAX_DRY_RUN_SOURCES : settings.maxSourcesPerRun,
        },
        isKillSwitch: () => killed,
        requestsUsedToday,
        existingPages: pages,
        previousItems,
        dismissedFingerprints,
        baseline,
        now: startedAt,
        runId: `radar-${startedAt}-${crypto.randomUUID()}`,
      });
      for (const source of sourceResult.run.sources) {
        safeLog(logger, { event: "radar_source", sourceId: source.sourceId, status: source.status, httpStatus: source.httpStatus ?? null, requestCount: source.requestCount, itemCount: source.itemCount, errorCode: source.errorCode ?? null });
      }

      let watchResult: RadarWatchResult = { run: { ...sourceResult.run, id: `watch-${startedAt}-${crypto.randomUUID()}`, sources: [], requestCount: 0, itemCount: 0, baselineItemCount: 0, errorCount: 0, status: "ok" }, changes: [], snapshots: [] };
      if (action === "collect") {
        const elapsedSeconds = Math.max(0, Math.ceil((Date.parse(sourceResult.run.finishedAt ?? startedAt) - Date.parse(startedAt)) / 1000));
        const remaining = Math.max(0, settings.perRunRequestBudget - sourceResult.run.requestCount);
        watchResult = await watchPages({
          pages,
          kind: "exam",
          fetchImpl: fetchWithPolicy,
          settings: { ...settings, dryRun: settings.dryRun, collectionEnabled: settings.collectionEnabled, perRunRequestBudget: remaining, maxRuntimeSeconds: Math.max(0, settings.maxRuntimeSeconds - elapsedSeconds) },
          requestsUsedToday: requestsUsedToday + sourceResult.run.requestCount,
          previousSnapshots: snapshots,
          isKillSwitch: () => killed,
          limit: 5,
          baseline,
          now: startedAt,
          runId: `watch-${startedAt}-${crypto.randomUUID()}`,
        });
        for (const source of watchResult.run.sources) {
          safeLog(logger, { event: "radar_page", sourceId: source.sourceId, status: source.status, httpStatus: source.httpStatus ?? null, requestCount: source.requestCount, itemCount: source.itemCount, errorCode: source.errorCode ?? null });
        }
      }

      let wrote = action === "collect" && !settings.dryRun && settings.collectionEnabled && !killed && sourceResult.run.status !== "killed" && watchResult.run.status !== "killed";
      if (wrote) {
        const latest = await store.settings();
        if (latest && !Array.isArray(latest) && latest.kill_switch === true) killed = true;
        wrote = !killed && watchResult.run.status !== "killed";
      }
      if (wrote) {
        writeAttempted = true;
        const baselineCompleted = baseline && sourceResult.run.status === "ok";
        await store.saveCollection({ sourceResult, watchResult, baselineCompleted, completedAt: now() });
        if (baselineCompleted) safeLog(logger, { event: "radar_baseline_complete", requestCount: sourceResult.run.requestCount, baselineItemCount: sourceResult.run.baselineItemCount });
      }

      return json({
        ok: true,
        action,
        serviceCaller,
        wrote,
        killed: killed || sourceResult.run.status === "killed",
        dryRun: action === "dry-run" || settings.dryRun,
        baseline,
        requestCount: sourceResult.run.requestCount + watchResult.run.requestCount,
        itemCount: sourceResult.run.itemCount,
        baselineItemCount: sourceResult.run.baselineItemCount,
        changeCount: watchResult.changes.length,
        budgetExhausted: sourceResult.run.budgetExhausted || watchResult.run.budgetExhausted,
        items: sourceResult.items.slice(0, 25).map((item) => ({ title: item.title, link: item.link, type: item.type, official: item.official, trust: officialLabel(item), status: item.status })),
        sources: [...sourceResult.run.sources, ...watchResult.run.sources].map((source) => ({
          sourceId: source.sourceId, status: source.status, httpStatus: source.httpStatus ?? null,
          requestCount: source.requestCount, itemCount: source.itemCount, errorCode: source.errorCode ?? null,
          errorMessage: source.errorMessage ?? null,
        })),
      }, 200, cors.headers);
    } catch (error) {
      const safe = error instanceof RadarStoreError ? error : storeError(error);
      safeLog(logger, { event: "radar_failed", code: safe.code });
      return json({ ok: false, wrote: writeAttempted ? "unknown" : false, error: safe.message, code: safe.code }, 500, cors.headers);
    } finally {
      if (killPoll) clearInterval(killPoll);
    }
  };
}

if (typeof Deno !== "undefined" && typeof Deno.serve === "function") {
  Deno.serve(createHandler());
}
