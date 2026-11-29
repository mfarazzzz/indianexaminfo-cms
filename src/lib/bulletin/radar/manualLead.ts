import {
  bodyName,
  dedupeCandidates,
  detectType,
  fingerprintFor,
  inferDeadline,
  inferPublishedAt,
  matchExisting,
  normalizeUrl,
  sortRadarItems,
  usefulnessScore,
} from "./core.mjs";
import type { ExistingPage, RadarCandidate, RadarItem, RadarSource } from "./types";

export interface ManualLeadInput {
  sourceId: string;
  title?: string;
  url?: string;
  text?: string;
  officialConfirmed?: boolean;
}

export interface AddManualLeadOptions {
  now?: string;
  pages?: ExistingPage[];
  dismissedFingerprints?: string[];
  matchByLink?: boolean;
}

function fallbackTitle(source: RadarSource, link: string) {
  let pathPart = "";
  try {
    pathPart = decodeURIComponent(new URL(link).pathname)
      .split("/")
      .filter(Boolean)
      .slice(-2)
      .join(" ")
      .replace(/[_-]+/g, " ")
      .trim();
  } catch { /* source URL was already validated */ }
  return `Manual lead from ${source.name}${pathPart ? `: ${pathPart}` : ""}`;
}

/** Build facts only. Pasted prose is read for the first-line title/deadline and then discarded. */
export function manualLeadCandidate(input: ManualLeadInput, sources: RadarSource[]): RadarCandidate {
  const source = sources.find((entry) => entry.id === input.sourceId);
  if (!source) throw new Error("Choose a source for this lead.");

  const rawLink = (input.url ?? "").trim() || source.url;
  let link = "";
  try {
    const parsed = new URL(rawLink);
    if (!["http:", "https:"].includes(parsed.protocol) || parsed.username || parsed.password) throw new Error("unsafe");
    link = normalizeUrl(rawLink);
  } catch {
    throw new Error("Enter a valid http(s) notice link, or leave it blank to use the source page.");
  }

  const firstLine = (input.text ?? "").split(/\r?\n/).map((line) => line.trim()).find(Boolean) ?? "";
  const title = (input.title ?? "").trim() || firstLine || fallbackTitle(source, link);
  if (!title) throw new Error("Add a title or paste the notice text.");
  const publishedAt = inferPublishedAt(title);

  return {
    sourceId: source.id,
    sourceKind: source.kind,
    sourceName: source.name,
    sourceBody: source.body,
    sourceRegion: source.region,
    title: title.slice(0, 240),
    link,
    publishedAt,
    deadline: inferDeadline(`${title} ${input.text ?? ""}`),
    official: source.kind === "official" && input.officialConfirmed === true,
  };
}

/** Merge a manual lead into the same canonical inbox items without storing pasted prose. */
export function addManualLead(
  items: RadarItem[],
  candidate: RadarCandidate,
  options: AddManualLeadOptions = {},
): RadarItem[] {
  const now = options.now ?? new Date().toISOString();
  const proposed = dedupeCandidates([candidate], {
    now,
    dismissedFingerprints: options.dismissedFingerprints ?? [],
  })[0];
  if (!proposed) throw new Error("Lead refused: test content is not allowed.");

  const normalizedLink = normalizeUrl(candidate.link);
  const candidateFingerprint = fingerprintFor(
    detectType(candidate.title),
    bodyName(candidate.title),
    candidate.title,
    normalizedLink,
    candidate.publishedAt ?? "",
  );
  const existing = items.find((item) =>
    item.fingerprint === proposed.fingerprint
    || item.fingerprint === candidateFingerprint
    || (options.matchByLink !== false && item.sources.some((source) => normalizeUrl(source.link) === normalizedLink)),
  );

  if (!existing) {
    const pages = options.pages ?? [];
    const match = matchExisting(proposed, pages);
    return sortRadarItems([...items, { ...proposed, match, usefulnessScore: usefulnessScore(proposed, match, pages, now) }]);
  }

  const occurrence = proposed.sources[0];
  const alreadyPresent = existing.sources.some((source) =>
    source.sourceId === occurrence.sourceId
    && (normalizeUrl(source.link) === normalizeUrl(occurrence.link)
      || (source.title === occurrence.title && source.publishedAt === occurrence.publishedAt)),
  );
  const updated: RadarItem = {
    ...existing,
    official: existing.official || occurrence.isOfficial,
    lastSeenAt: now,
    sources: alreadyPresent ? existing.sources : [...existing.sources, occurrence],
  };
  return sortRadarItems(items.map((item) => item.fingerprint === existing.fingerprint ? updated : item));
}
