// Owner-lead intake helpers (batch 21). Facts only: a lead is title + link + chosen body.
// Kept as plain .mjs so the same code path is runnable outside the browser (qa harness) and
// covered by vitest, exactly like core.mjs.
import { dedupeCandidates, normalizeUrl } from "./core.mjs";

const LEADS_TODAY_KEY = "bulletin-radar-leads-today";

function dayKey(date) {
  const d = date instanceof Date ? date : new Date(date);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function storageOr(fallback) {
  try {
    return globalThis.localStorage ?? fallback;
  } catch {
    return fallback;
  }
}

/** True when this candidate would merge into an existing inbox item instead of creating a row. */
export function isDuplicateLead(items, candidate, options = {}) {
  const proposed = dedupeCandidates([candidate], { now: options.now })[0];
  if (!proposed) return true;
  const link = normalizeUrl(candidate.link ?? "");
  const matchByLink = options.matchByLink !== false && Boolean(link);
  return (items ?? []).some((item) =>
    item.fingerprint === proposed.fingerprint
    || normalizeUrl(item.link ?? "") === link
    || (matchByLink && (item.sources ?? []).some((source) => normalizeUrl(source.link ?? "") === link)),
  );
}

/** Count of owner leads that created a new inbox row today (browser-local; see README note). */
export function readLeadsToday(now = new Date(), storage = storageOr(null)) {
  try {
    const parsed = JSON.parse(storage?.getItem?.(LEADS_TODAY_KEY) ?? "null");
    return parsed && parsed.date === dayKey(now) ? Number(parsed.count) || 0 : 0;
  } catch {
    return 0;
  }
}

/** Increment after a lead created a NEW row. Merged duplicates must not call this. */
export function bumpLeadsToday(now = new Date(), storage = storageOr(null)) {
  const count = readLeadsToday(now, storage) + 1;
  try {
    storage?.setItem?.(LEADS_TODAY_KEY, JSON.stringify({ date: dayKey(now), count }));
  } catch { /* private mode: count is non-blocking */ }
  return count;
}
