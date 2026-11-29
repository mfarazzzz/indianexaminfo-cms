import {
  dedupeCandidates,
  detectChanges,
  extractNoticeLinks,
  extractPageFacts,
  factsHash,
  inferDeadline,
  inferPublishedAt,
  isNoiseCandidate,
  matchExisting,
  parseFeedItems,
  rankWatchPages,
  safeSourceError,
  sortRadarItems,
  usefulnessScore,
} from "./core.mjs";

const DEFAULT_SETTINGS = {
  killSwitch: false,
  dryRun: true,
  collectionEnabled: false,
  dailyRequestBudget: 2500,
  perRunRequestBudget: 150,
  dailyItemCap: 25,
  maxSourcesPerRun: 8,
  maxRuntimeSeconds: 120,
  minIntervalMs: 750,
};

function makeRun(now, settings, runId, baseline = false) {
  return {
    id: runId ?? `radar-${Date.now()}`,
    startedAt: now,
    finishedAt: null,
    status: "running",
    dryRun: settings.dryRun,
    killSwitch: settings.killSwitch,
    baseline,
    requestCount: 0,
    itemCount: 0,
    baselineItemCount: 0,
    errorCount: 0,
    budgetExhausted: false,
    sources: [],
  };
}

function isFeedResponse(response, source) {
  return /rss|atom|xml/i.test(response.contentType)
    || /\/feed\/?$|rss|atom/i.test(new URL(response.url).pathname)
    || Boolean(source.feedUrl);
}

function dueSources(sources, now) {
  return [...sources].filter((source) => {
    if (!source.lastCheckedAt) return true;
    const elapsed = Date.parse(now) - Date.parse(source.lastCheckedAt);
    return Number.isNaN(elapsed) || elapsed >= source.checkEveryHours * 3_600_000;
  }).sort((a, b) => {
    const left = Date.parse(a.lastCheckedAt ?? "") || 0;
    const right = Date.parse(b.lastCheckedAt ?? "") || 0;
    return left - right;
  });
}

export async function collectSources(options) {
  const settings = { ...DEFAULT_SETTINGS, ...options.settings };
  const isKilled = () => settings.killSwitch || Boolean(options.isKillSwitch?.());
  const now = options.now ?? new Date().toISOString();
  const run = makeRun(now, settings, options.runId, options.baseline ?? false);
  const runtimeStarted = Date.now();
  const fetchImpl = options.fetchImpl ?? fetch;
  const sleepImpl = options.sleepImpl ?? ((ms) => new Promise((done) => setTimeout(done, ms)));
  const requestsUsedToday = options.requestsUsedToday ?? 0;
  const candidates = [];
  const enabledSources = dueSources(options.sources.filter((source) => source.enabled && source.usability !== "unusable"), now);

  if (isKilled()) {
    run.killSwitch = true;
    run.status = "killed";
    run.finishedAt = new Date().toISOString();
    return { run, items: [], dismissedFingerprints: options.dismissedFingerprints ?? [] };
  }
  if (!settings.dryRun && !settings.collectionEnabled) {
    run.status = "killed";
    run.finishedAt = new Date().toISOString();
    return { run, items: [], dismissedFingerprints: options.dismissedFingerprints ?? [] };
  }

  let stopped = false;
  for (const source of enabledSources.slice(0, settings.maxSourcesPerRun)) {
    if (isKilled()) {
      run.killSwitch = true;
      run.sources.push({ sourceId: source.id, status: "killed", requestCount: 0, itemCount: 0, durationMs: 0 });
      run.status = "killed";
      stopped = true;
      break;
    }
    if (run.requestCount >= settings.perRunRequestBudget || requestsUsedToday + run.requestCount >= settings.dailyRequestBudget) {
      run.sources.push({ sourceId: source.id, status: "budget_exhausted", requestCount: 0, itemCount: 0, durationMs: 0 });
      run.budgetExhausted = true;
      run.status = "budget_exhausted";
      stopped = true;
      break;
    }
    if (Date.now() - runtimeStarted >= settings.maxRuntimeSeconds * 1000) {
      run.sources.push({ sourceId: source.id, status: "skipped", requestCount: 0, itemCount: 0, errorCode: "RUNTIME_BUDGET", errorMessage: "run time budget reached", durationMs: 0 });
      run.errorCount++;
      run.status = "partial";
      stopped = true;
      break;
    }
    if (source.robots?.disallowAll || source.terms?.explicitProhibition) {
      run.sources.push({ sourceId: source.id, status: "skipped", requestCount: 0, itemCount: 0, errorCode: "SOURCE_POLICY", errorMessage: "source policy blocks collection", durationMs: 0 });
      continue;
    }

    const started = Date.now();
    run.requestCount++;
    try {
      const response = await fetchImpl(source.feedUrl || source.url);
      const sourceRun = {
        sourceId: source.id,
        status: "ok",
        httpStatus: response.status,
        requestCount: 1,
        itemCount: 0,
        errorCode: null,
        errorMessage: null,
        durationMs: 0,
      };
      if (!response.ok) {
        sourceRun.status = "http_error";
        sourceRun.errorCode = `HTTP_${response.status}`;
        sourceRun.errorMessage = `source returned HTTP ${response.status}`;
        run.errorCount++;
      } else {
        const fromFeed = isFeedResponse(response, source);
        const rows = fromFeed
          ? parseFeedItems(response.text, response.url)
          : extractNoticeLinks(response.text, response.url);
        let added = 0;
        for (const row of rows) {
          const publishedAt = row.publishedAt ?? inferPublishedAt(row.title);
          if (isNoiseCandidate(row.title, row.link, publishedAt, fromFeed, now)) continue;
          candidates.push({
            sourceId: source.id,
            sourceKind: source.kind,
            sourceName: source.name,
            sourceBody: source.body,
            sourceRegion: source.region,
            title: row.title,
            link: row.link,
            publishedAt,
            deadline: inferDeadline(row.title),
          });
          added++;
        }
        sourceRun.itemCount = added;
      }
      sourceRun.durationMs = Date.now() - started;
      run.sources.push(sourceRun);
    } catch (error) {
      const safe = safeSourceError(error);
      run.errorCount++;
      run.sources.push({
        sourceId: source.id,
        status: safe.code === "TIMEOUT" ? "timeout" : "http_error",
        httpStatus: null,
        requestCount: 1,
        itemCount: 0,
        errorCode: safe.code,
        errorMessage: safe.message,
        durationMs: Date.now() - started,
      });
    }
    if (settings.minIntervalMs > 0) await sleepImpl(settings.minIntervalMs);
  }

  if (!stopped && run.sources.length < enabledSources.length && enabledSources.length > settings.maxSourcesPerRun) {
    run.budgetExhausted = true;
    run.status = "budget_exhausted";
  }

  const pages = options.existingPages ?? [];
  const deduped = dedupeCandidates(candidates, {
    now,
    dismissedFingerprints: options.dismissedFingerprints ?? [],
    previousItems: options.previousItems ?? [],
    baseline: options.baseline ?? false,
  }).map((item) => {
    const match = matchExisting(item, pages);
    return { ...item, match, usefulnessScore: usefulnessScore(item, match, pages, now) };
  });
  const sorted = sortRadarItems(deduped);
  const fresh = sorted.filter((item) => item.status === "new").slice(0, settings.dailyItemCap);
  const freshFingerprints = new Set(fresh.map((item) => item.fingerprint));
  const items = sorted.filter((item) => item.status !== "new" || freshFingerprints.has(item.fingerprint));
  run.itemCount = fresh.length;
  run.baselineItemCount = sorted.filter((item) => item.status === "seen").length;
  if (run.status === "running") run.status = run.errorCount > 0 ? "partial" : "ok";
  run.finishedAt = new Date().toISOString();
  return { run, items, dismissedFingerprints: options.dismissedFingerprints ?? [] };
}

export async function watchPages(options) {
  const settings = { ...DEFAULT_SETTINGS, ...options.settings };
  const isKilled = () => settings.killSwitch || Boolean(options.isKillSwitch?.());
  const now = options.now ?? new Date().toISOString();
  const run = makeRun(now, settings, options.runId ?? `watch-${Date.now()}`, options.baseline ?? false);
  const runtimeStarted = Date.now();
  const fetchImpl = options.fetchImpl ?? fetch;
  const sleepImpl = options.sleepImpl ?? ((ms) => new Promise((done) => setTimeout(done, ms)));
  const previous = new Map();
  for (const snapshot of options.previousSnapshots ?? []) {
    const key = `${snapshot.pageKind}:${snapshot.pageId}`;
    const current = previous.get(key);
    if (!current || Date.parse(snapshot.checkedAt) > Date.parse(current.checkedAt)) previous.set(key, snapshot);
  }
  const pageCheckEveryHours = options.pageCheckEveryHours ?? 24;
  const pages = rankWatchPages(options.pages.filter((page) => {
    if (options.kind && page.kind !== options.kind) return false;
    if (!page.published || !page.officialUrl) return false;
    const snapshot = previous.get(`${page.kind}:${page.id}`);
    if (!snapshot) return true;
    const elapsed = Date.parse(now) - Date.parse(snapshot.checkedAt);
    return Number.isNaN(elapsed) || elapsed >= pageCheckEveryHours * 3_600_000;
  }), options.limit ?? 20);
  const changes = [];
  const snapshots = [];

  if (isKilled() || (!settings.dryRun && !settings.collectionEnabled)) {
    run.killSwitch = isKilled();
    run.status = "killed";
    run.finishedAt = new Date().toISOString();
    return { run, changes, snapshots };
  }

  for (const page of pages) {
    if (isKilled()) {
      run.killSwitch = true;
      run.sources.push({ sourceId: `page:${page.id}`, status: "killed", requestCount: 0, itemCount: 0, durationMs: 0 });
      run.status = "killed";
      break;
    }
    if (run.requestCount >= settings.perRunRequestBudget || (options.requestsUsedToday ?? 0) + run.requestCount >= settings.dailyRequestBudget) {
      run.sources.push({ sourceId: `page:${page.id}`, status: "budget_exhausted", requestCount: 0, itemCount: 0, durationMs: 0 });
      run.budgetExhausted = true;
      run.status = "budget_exhausted";
      break;
    }
    if (Date.now() - runtimeStarted >= settings.maxRuntimeSeconds * 1000) {
      run.sources.push({ sourceId: `page:${page.id}`, status: "skipped", requestCount: 0, itemCount: 0, errorCode: "RUNTIME_BUDGET", errorMessage: "run time budget reached", durationMs: 0 });
      run.errorCount++;
      run.status = "partial";
      break;
    }
    const started = Date.now();
    run.requestCount++;
    try {
      const response = await fetchImpl(page.officialUrl);
      const facts = response.ok
        ? extractPageFacts(response.text, response.url)
        : { dates: [], links: [], status: "dead" };
      const snapshot = {
        pageKind: page.kind,
        pageId: page.id,
        officialUrl: page.officialUrl,
        factsHash: factsHash(facts),
        facts,
        httpStatus: response.status,
        checkedAt: now,
      };
      snapshots.push(snapshot);
      const before = previous.get(`${page.kind}:${page.id}`);
      if (before && before.factsHash !== snapshot.factsHash) {
        changes.push(...detectChanges(before.facts, facts, page, page.officialUrl, now));
      }
      run.sources.push({
        sourceId: `page:${page.id}`,
        status: response.ok ? "ok" : "http_error",
        httpStatus: response.status,
        requestCount: 1,
        itemCount: before && before.factsHash !== snapshot.factsHash ? 1 : 0,
        errorCode: response.ok ? null : `HTTP_${response.status}`,
        errorMessage: response.ok ? null : `official page returned HTTP ${response.status}`,
        durationMs: Date.now() - started,
      });
      if (!response.ok) run.errorCount++;
    } catch (error) {
      const safe = safeSourceError(error);
      run.errorCount++;
      run.sources.push({
        sourceId: `page:${page.id}`,
        status: safe.code === "TIMEOUT" ? "timeout" : "http_error",
        httpStatus: null,
        requestCount: 1,
        itemCount: 0,
        errorCode: safe.code,
        errorMessage: safe.message,
        durationMs: Date.now() - started,
      });
    }
    if (settings.minIntervalMs > 0) await sleepImpl(settings.minIntervalMs);
  }

  run.itemCount = changes.length;
  if (run.status === "running") run.status = run.errorCount > 0 ? "partial" : "ok";
  run.finishedAt = new Date().toISOString();
  return { run, changes, snapshots };
}
