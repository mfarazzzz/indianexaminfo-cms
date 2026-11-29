const SENSITIVE_PARAMS = /^(?:utm_|gclid$|fbclid$|msclkid$|dclid$|token$|access_token$|refresh_token$|api_key$|apikey$|auth$|authorization$|password$|secret$|signature$|sig$)/i;
const TYPE_WORDS = [
  "admit card", "answer key", "answer-key", "corrigendum", "notice withdrawn",
  "result", "merit list", "date change", "rescheduled", "extended", "notification",
  "recruitment", "vacancy", "vacancies", "online form", "apply online", "exam date",
];
const STOP_WORDS = new Set([
  "the", "and", "for", "with", "from", "that", "this", "are", "was", "will", "has",
  "have", "not", "notification", "notice", "admit", "card", "answer", "key", "result",
  "corrigendum", "recruitment", "vacancy", "online", "form", "apply", "exam", "exams",
  "government", "govt", "department", "dept", "board", "university", "commission",
]);
const TIER_REGIONS = new Set([
  "uttar pradesh", "bihar", "madhya pradesh", "rajasthan", "chhattisgarh", "odisha",
  "west bengal", "assam", "jharkhand", "uttarakhand", "himachal pradesh", "goa",
]);
const GENERIC_TITLES = new Set([
  "download", "notice", "notification", "result", "admit card", "answer key",
  "corrigendum", "date sheet", "important notice", "latest update", "read more",
  "tender", "tenders", "recruitments", "notices", "miscellaneous notice", "view all",
]);

export function decodeEntities(value) {
  return String(value ?? "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&nbsp;/gi, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)));
}

export function cleanText(value) {
  return decodeEntities(String(value ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim());
}

export function absoluteUrl(base, href) {
  try { return new URL(href, base).toString(); } catch { return ""; }
}

export function normalizeUrl(value) {
  try {
    const url = new URL(value);
    url.hostname = url.hostname.toLowerCase();
    url.username = "";
    url.password = "";
    url.hash = "";
    for (const key of [...url.searchParams.keys()]) {
      if (SENSITIVE_PARAMS.test(key)) url.searchParams.delete(key);
    }
    url.pathname = url.pathname.replace(/\/+$/, "") || "/";
    return url.toString();
  } catch {
    return String(value ?? "").trim();
  }
}

export function normalizeTitle(value) {
  return cleanText(value)
    .normalize("NFC")
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function titleCore(value) {
  return normalizeTitle(value)
    .replace(/\b(?:19|20)\d{2}\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function bodyName(value) {
  let out = normalizeTitle(value).replace(/\b(?:19|20)\d{2}\b/g, " ");
  for (const phrase of TYPE_WORDS) out = out.split(phrase).join(" ");
  out = out
    .replace(/\b\d+\s*(?:posts?|vacancies|seats?)\b/g, " ")
    .replace(/\b(?:phase|session)\s*\d+\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return out;
}

export function guessPillar(sourceBody, title) {
  const text = normalizeTitle(`${sourceBody} ${title}`);
  if (/board|secondary|higher secondary|scholarship board/.test(text)) return "board-exam";
  if (/university|ignou|open university/.test(text)) return "university-exam";
  if (/admission|entrance|neet|jee|cuet|cat|nta|aiims/.test(text)) return "entrance-exam";
  return "government-exam";
}

export function distinctiveTokens(value) {
  return [...new Set(normalizeTitle(value).split(" ").filter((token) =>
    token.length > 2 && !STOP_WORDS.has(token) && !/^(?:19|20)\d{2}$/.test(token),
  ))];
}

export function detectType(value) {
  const text = normalizeTitle(value);
  if (/withdrawn|cancelled|canceled|निरस्त|रद्द/.test(text)) return "notice_withdrawn";
  if (/corrigendum|amendment|addendum|सुधार|शोध/.test(text)) return "corrigendum";
  if (/answer key|उत्तर कुंजी|उत्तरकुंजी/.test(text)) return "answer_key";
  if (/admit card|hall ticket|प्रवेश पत्र|प्रवेशपत्र/.test(text)) return "admit_card";
  if (/date change|rescheduled|extended|postponed|तारीख परिवर्तन|स्थगित/.test(text)) return "date_change";
  if (/result|merit list|scorecard|cut off|परिणाम|फल/.test(text)) return "result";
  if (/vacancy|vacancies|bharti|apply online|online form|recruitment\s+(?:for|of|20\d{2}|\d)|posts?\s+(?:available|open|recruitment)|भर्ती|नियुक्ति|वैकेंसी/.test(text)
      && !/without vacancies|rank lists?|standards?|security|visa/.test(text)) return "new_vacancy";
  if (/notification|notice|exam|admission|date sheet|सूचना|नोटिफिकेशन|परीक्षा/.test(text)) return "exam_notification";
  return "other";
}

export function isTestContent(title, slug = "") {
  return /zz[-_ ]?test|(?:^|[-_ ])test[-_ ](?:content|fixture|record)|qa[-_ ]test|e2e[-_ ]test/i.test(`${title} ${slug}`);
}

export function inferPublishedAt(title) {
  const match = cleanText(title).match(/\b(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})\b/);
  if (match) {
    const day = Number(match[1]);
    const month = Number(match[2]);
    const year = Number(match[3]);
    if (day >= 1 && day <= 31 && month >= 1 && month <= 12) {
      return new Date(Date.UTC(year, month - 1, day)).toISOString();
    }
  }
  const named = cleanText(title).match(/\b(\d{1,2})\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(\d{4})\b/i);
  if (named) {
    const months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
    return new Date(Date.UTC(Number(named[3]), months.indexOf(named[2].toLowerCase().slice(0, 3)), Number(named[1]))).toISOString();
  }
  return null;
}

export function inferDeadline(title) {
  const text = cleanText(title);
  if (!/last date|apply by|closing date|registration (?:ends|closes)|deadline|अंतिम तिथि|आवेदन.*अंतिम/i.test(text)) return null;
  return inferPublishedAt(text);
}

export function isNoiseCandidate(title, link, publishedAt, fromFeed, now = new Date().toISOString()) {
  const core = titleCore(title);
  if (!core || GENERIC_TITLES.has(core) || /dummy|hello world|sample|undefined/i.test(`${title} ${link}`)) return true;
  const date = publishedAt ? Date.parse(publishedAt) : NaN;
  if (fromFeed && Number.isNaN(date)) return true;
  if (!Number.isNaN(date) && Date.parse(now) - date > 45 * 86_400_000) return true;
  return false;
}

function fnv1a(value) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

export function fingerprintFor(type, body, title, link = "", publishedAt = "") {
  const base = `${type}|${body}|${titleCore(title)}`;
  const core = titleCore(title);
  const generic = distinctiveTokens(core).length < 2 || GENERIC_TITLES.has(core);
  const identity = generic ? normalizeUrl(link) : String(publishedAt ?? "").slice(0, 10);
  return fnv1a(`${base}|${identity}`);
}

function parseDate(value) {
  if (!value) return null;
  const timestamp = Date.parse(value);
  return Number.isNaN(timestamp) ? null : new Date(timestamp).toISOString();
}

export function parseFeedItems(xml, finalUrl, limit = 50) {
  const rows = [];
  const blocks = [
    ...[...xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)].map((match) => match[1]),
    ...[...xml.matchAll(/<entry\b[^>]*>([\s\S]*?)<\/entry>/gi)].map((match) => match[1]),
  ];
  for (const block of blocks) {
    const title = cleanText(block.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1]);
    const rawLink = block.match(/<link\b[^>]*>([\s\S]*?)<\/link>/i)?.[1]
      ?? block.match(/<link\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*\/?>/i)?.[1];
    const link = absoluteUrl(finalUrl, cleanText(rawLink));
    const date = parseDate(cleanText(
      block.match(/<pubDate\b[^>]*>([\s\S]*?)<\/pubDate>/i)?.[1]
      ?? block.match(/<dc:date\b[^>]*>([\s\S]*?)<\/dc:date>/i)?.[1]
      ?? block.match(/<updated\b[^>]*>([\s\S]*?)<\/updated>/i)?.[1]
      ?? block.match(/<published\b[^>]*>([\s\S]*?)<\/published>/i)?.[1],
    ));
    if (title && link) rows.push({ title: title.slice(0, 240), link, publishedAt: date });
    if (rows.length >= limit) break;
  }
  return rows;
}

function mainContent(html) {
  const withoutChrome = html
    .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript\b[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<header\b[\s\S]*?<\/header>/gi, " ")
    .replace(/<nav\b[\s\S]*?<\/nav>/gi, " ")
    .replace(/<footer\b[\s\S]*?<\/footer>/gi, " ");
  return withoutChrome.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1]
    ?? withoutChrome.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i)?.[1]
    ?? withoutChrome;
}

export function extractNoticeLinks(html, finalUrl, limit = 50) {
  const rows = [];
  const seen = new Set();
  const main = mainContent(html);
  for (const match of main.matchAll(/<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const title = cleanText(match[2]);
    const link = absoluteUrl(finalUrl, match[1]);
    if (!link || seen.has(link) || title.length < 4) continue;
    if (!/notice|notification|admit|result|answer.?key|corrigendum|vacancy|recruitment|date.?sheet|tender|merit|withdrawn/i.test(`${title} ${link}`)) continue;
    const index = match.index ?? 0;
    const rowStart = html.lastIndexOf("<tr", index);
    const rowEnd = html.indexOf("</tr>", index + match[0].length);
    const context = rowStart >= 0 && rowEnd > rowStart && rowEnd - rowStart < 4000
      ? html.slice(rowStart, rowEnd)
      : html.slice(Math.max(0, index - 250), Math.min(html.length, index + match[0].length + 250));
    const publishedAt = inferPublishedAt(cleanText(context));
    seen.add(link);
    rows.push({ title: title.slice(0, 240), link, publishedAt });
    if (rows.length >= limit) break;
  }
  return rows;
}

const DATE_PATTERN = /\b(?:\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{2,4}|\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{4})\b/i;
const EVENT_PATTERN = /result|admit|answer.?key|corrigendum|withdrawn|date|exam|notification|merit|last date|start date|end date/i;

export function extractPageFacts(html, finalUrl) {
  const main = mainContent(html);
  const links = [];
  const seen = new Set();
  for (const match of main.matchAll(/<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const label = cleanText(match[2]);
    const url = absoluteUrl(finalUrl, match[1]);
    if (!url || seen.has(url) || !EVENT_PATTERN.test(label)) continue;
    seen.add(url);
    links.push({ label: label.slice(0, 160), url: normalizeUrl(url) });
    if (links.length >= 40) break;
  }

  const text = cleanText(main).replace(/([.!?])\s*/g, "$1\n");
  const dates = [];
  const dateSeen = new Set();
  for (const line of text.split("\n")) {
    const date = line.match(DATE_PATTERN)?.[0];
    if (!date || !EVENT_PATTERN.test(line)) continue;
    const label = line.replace(date, "").replace(/[:\-–—]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 160);
    const key = `${label}|${date}`;
    if (!label || dateSeen.has(key)) continue;
    dateSeen.add(key);
    dates.push({ label, value: date });
    if (dates.length >= 40) break;
  }
  return {
    dates: dates.sort((a, b) => `${a.label}|${a.value}`.localeCompare(`${b.label}|${b.value}`)),
    links: links.sort((a, b) => `${a.label}|${a.url}`.localeCompare(`${b.label}|${b.url}`)),
    status: "live",
  };
}

export function factsHash(facts) {
  const normalized = {
    dates: [...(facts.dates ?? [])].sort((a, b) => `${a.label}|${a.value}`.localeCompare(`${b.label}|${b.value}`)),
    links: [...(facts.links ?? [])].sort((a, b) => `${a.label}|${a.url}`.localeCompare(`${b.label}|${b.url}`)),
    status: facts.status ?? "live",
  };
  return fnv1a(JSON.stringify(normalized));
}

function typeFromLabel(label) {
  return detectType(label);
}

export function detectChanges(previous, next, page, evidenceUrl, now = new Date().toISOString()) {
  if (!previous || !next) return [];
  const changes = [];
  if (previous.status === "live" && next.status === "dead") {
    changes.push({ id: `dead-${page.id}`, pageId: page.id, pageKind: page.kind, pageName: page.name, type: "link_dead", fieldName: "official_url", previousValue: evidenceUrl, nextValue: null, evidenceUrl, official: true, status: "new", createdAt: now });
    return changes;
  }
  const previousLinks = new Map((previous.links ?? []).map((link) => [link.url, link]));
  const nextLinks = new Map((next.links ?? []).map((link) => [link.url, link]));
  for (const [url, link] of nextLinks) {
    if (previousLinks.has(url)) continue;
    const type = typeFromLabel(link.label);
    if (type === "other") continue;
    changes.push({ id: `link-${page.id}-${fnv1a(url)}`, pageId: page.id, pageKind: page.kind, pageName: page.name, type, fieldName: `${type}_url`, previousValue: null, nextValue: url, evidenceUrl, official: true, status: "new", createdAt: now });
  }
  const previousDates = new Map((previous.dates ?? []).map((fact) => [fact.label, fact.value]));
  for (const fact of next.dates ?? []) {
    const before = previousDates.get(fact.label);
    if (!before || before === fact.value) continue;
    changes.push({ id: `date-${page.id}-${fnv1a(fact.label)}`, pageId: page.id, pageKind: page.kind, pageName: page.name, type: "date_change", fieldName: fact.label, previousValue: before, nextValue: fact.value, evidenceUrl, official: true, status: "new", createdAt: now });
  }
  return changes;
}

function withinThreeDays(a, b) {
  if (!a || !b) return true;
  const left = Date.parse(a);
  const right = Date.parse(b);
  if (Number.isNaN(left) || Number.isNaN(right)) return true;
  return Math.abs(left - right) <= 3 * 86_400_000;
}

export function dedupeCandidates(candidates, options = {}) {
  const now = options.now ?? new Date().toISOString();
  const dismissed = new Set(options.dismissedFingerprints ?? []);
  const previous = new Map((options.previousItems ?? []).map((item) => [item.fingerprint, item]));
  const groups = [];
  for (const candidate of candidates) {
    if (isTestContent(candidate.title, candidate.link)) continue;
    let type = detectType(candidate.title);
    try {
      const pathType = detectType(new URL(candidate.link).pathname);
      if (["result", "admit_card", "answer_key", "date_change", "corrigendum"].includes(pathType)
          && ["other", "exam_notification", "new_vacancy"].includes(type)) type = pathType;
    } catch { /* keep title-derived type */ }
    const body = bodyName(candidate.title);
    const title = titleCore(candidate.title);
    const strongTitle = distinctiveTokens(title).length >= 2 && !GENERIC_TITLES.has(title);
    const normalizedLink = normalizeUrl(candidate.link);
    let group = groups.find((entry) =>
      entry.normalizedLinks.has(normalizedLink)
      || (strongTitle && entry.strongTitle && entry.type === type && entry.body === body && entry.title === title && withinThreeDays(entry.publishedAt, candidate.publishedAt)),
    );
    if (!group) {
      group = { type, body, title, strongTitle, normalizedLinks: new Set(), candidates: [], publishedAt: candidate.publishedAt ?? null, deadline: candidate.deadline ?? null };
      groups.push(group);
    }
    group.normalizedLinks.add(normalizedLink);
    group.candidates.push(candidate);
    if (candidate.publishedAt && (!group.publishedAt || candidate.publishedAt < group.publishedAt)) {
      group.publishedAt = candidate.publishedAt;
    }
    if (!group.deadline && candidate.deadline) group.deadline = candidate.deadline;
  }

  return groups.map((group) => {
    const ordered = [...group.candidates].sort((a, b) =>
      Number(b.official ?? b.sourceKind === "official") - Number(a.official ?? a.sourceKind === "official")
      || String(a.publishedAt ?? "").localeCompare(String(b.publishedAt ?? "")),
    );
    const primary = ordered[0];
    const fingerprint = fingerprintFor(group.type, group.body, primary.title, primary.link, group.publishedAt);
    const old = previous.get(fingerprint);
    const sources = [];
    const sourceKeys = new Set();
    const sourceTitleKeys = new Set();
    for (const candidate of ordered) {
      const key = `${candidate.sourceId}|${normalizeUrl(candidate.link)}`;
      const titleKey = `${candidate.sourceId}|${titleCore(candidate.title)}|${String(candidate.publishedAt ?? "").slice(0, 10)}`;
      if (sourceKeys.has(key) || sourceTitleKeys.has(titleKey)) continue;
      sourceKeys.add(key);
      sourceTitleKeys.add(titleKey);
      sources.push({
        sourceId: candidate.sourceId,
        sourceKind: candidate.sourceKind,
        sourceName: candidate.sourceName,
        sourceBody: candidate.sourceBody,
        sourceRegion: candidate.sourceRegion,
        title: candidate.title,
        link: normalizeUrl(candidate.link),
        publishedAt: candidate.publishedAt ?? null,
        isOfficial: candidate.official ?? candidate.sourceKind === "official",
      });
    }
    const item = {
      id: old?.id ?? `radar-${fingerprint}`,
      fingerprint,
      title: primary.title,
      link: normalizeUrl(primary.link),
      publishedAt: group.publishedAt,
      deadline: group.deadline,
      type: group.type,
      bodyName: group.body || null,
      pillar: guessPillar(primary.sourceBody, primary.title),
      official: sources.some((source) => source.isOfficial),
      usefulnessScore: 0,
      status: dismissed.has(fingerprint) ? "dismissed" : options.baseline ? "seen" : old?.status ?? "new",
      firstSeenAt: old?.firstSeenAt ?? now,
      lastSeenAt: now,
      sources,
      match: old?.match ?? null,
    };
    return item;
  });
}

function tokenSimilarity(left, right) {
  const a = new Set(distinctiveTokens(left));
  const b = new Set(distinctiveTokens(right));
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  for (const token of a) if (b.has(token)) intersection++;
  return intersection / Math.max(a.size, b.size);
}

export function matchExisting(item, pages) {
  const candidateUrls = new Set([item.link, ...item.sources.map((source) => source.link)].map(normalizeUrl));
  let best = null;
  for (const page of pages) {
    if (page.officialUrl && candidateUrls.has(normalizeUrl(page.officialUrl))) {
      if (!best || best.confidence < 0.98) best = { pageId: page.id, pageKind: page.kind, confidence: 0.98, reasons: ["official URL matches stored page URL"] };
      continue;
    }
    const pageName = titleCore(page.name);
    const itemName = titleCore(item.bodyName || item.title);
    if (pageName && pageName === itemName) {
      if (!best || best.confidence < 0.92) best = { pageId: page.id, pageKind: page.kind, confidence: 0.92, reasons: ["exam/vacancy name core matches"] };
      continue;
    }
    const similarity = tokenSimilarity(`${item.bodyName || ""} ${item.title}`, `${page.name} ${page.slug}`);
    if (similarity < 0.6) continue;
    const confidence = Math.min(0.9, 0.55 + similarity * 0.35);
    if (!best || confidence > best.confidence) {
      best = { pageId: page.id, pageKind: page.kind, confidence: Number(confidence.toFixed(3)), reasons: [`distinctive token overlap ${(similarity * 100).toFixed(0)}%`] };
    }
  }
  return best && best.confidence >= 0.72 ? best : null;
}

export function usefulnessScore(item, match, pages, now = new Date().toISOString()) {
  let score = item.official ? 50 : item.sources.some((source) => source.sourceKind === "news") ? 15 : 5;
  score += {
    new_vacancy: 30, exam_notification: 15, admit_card: 25, answer_key: 20,
    result: 25, date_change: 35, corrigendum: 35, notice_withdrawn: 40, other: 0,
  }[item.type] ?? 0;
  const page = pages.find((entry) => entry.id === match?.pageId && entry.kind === match?.pageKind);
  if (page?.clicks) score += Math.min(30, Math.log10(page.clicks + 1) * 10);
  if (item.sources.some((source) => TIER_REGIONS.has(normalizeTitle(source.sourceRegion)))) score += 10;
  if (item.deadline) {
    const days = Math.ceil((Date.parse(item.deadline) - Date.parse(now)) / 86_400_000);
    if (days >= 0 && days <= 30) score += Math.max(0, 20 - days);
  }
  return Math.round(score);
}

export function sortRadarItems(items) {
  return [...items].sort((a, b) =>
    Number(b.official) - Number(a.official)
    || b.usefulnessScore - a.usefulnessScore
    || String(a.deadline ?? "9999-12-31").localeCompare(String(b.deadline ?? "9999-12-31"))
    || b.firstSeenAt.localeCompare(a.firstSeenAt),
  );
}

export function rankWatchPages(pages, limit = 20) {
  return [...pages]
    .filter((page) => page.published && page.officialUrl)
    .sort((a, b) =>
      (b.clicks ?? 0) - (a.clicks ?? 0)
      || Number(b.verified) - Number(a.verified)
      || a.name.localeCompare(b.name),
    )
    .slice(0, limit);
}

export function officialLabel(item) {
  return item.official ? "official source present" : "unconfirmed - find the official notice";
}

export function safeSourceError(error) {
  const message = error instanceof Error ? error.message : String(error);
  if (/timeout|aborted/i.test(message)) return { code: "TIMEOUT", message: "source timed out" };
  if (/fetch failed|network/i.test(message)) return { code: "NETWORK", message: "source network error" };
  return { code: "SOURCE_ERROR", message: "source request failed" };
}
