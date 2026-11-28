import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const outDir = resolve(here, "../qa/bulletin-radar");
const sourcesDir = resolve(outDir, "sources");
mkdirSync(sourcesDir, { recursive: true });

const UA = "IndianExamInfoBulletinRadar/0.1 (read-only source audit; https://www.indianexaminfo.com/contact)";
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

const candidates = [
  { id: "upsc", label: "UPSC", kind: "official", region: "India", body: "Union Public Service Commission", url: "https://upsc.gov.in/", checkEveryHours: 6 },
  { id: "ssc", label: "SSC", kind: "official", region: "India", body: "Staff Selection Commission", url: "https://ssc.gov.in/", checkEveryHours: 6 },
  { id: "upsssc", label: "UPSSSC", kind: "official", region: "Uttar Pradesh", body: "Uttar Pradesh Subordinate Services Selection Commission", url: "https://upsssc.gov.in/", checkEveryHours: 6 },
  { id: "rsmssb", label: "RSMSSB", kind: "official", region: "Rajasthan", body: "Rajasthan Staff Selection Board", url: "https://rsmssb.rajasthan.gov.in/", checkEveryHours: 6 },
  { id: "aiims-exams", label: "AIIMS Exams", kind: "official", region: "India", body: "All India Institute of Medical Sciences", url: "https://www.aiimsexams.ac.in/", checkEveryHours: 12 },
  { id: "ibps", label: "IBPS", kind: "official", region: "India", body: "Institute of Banking Personnel Selection", url: "https://www.ibps.in/", checkEveryHours: 12 },
  { id: "nta", label: "NTA", kind: "official", region: "India", body: "National Testing Agency", url: "https://nta.ac.in/", checkEveryHours: 6 },
  { id: "cbse", label: "CBSE", kind: "official", region: "India", body: "Central Board of Secondary Education", url: "https://www.cbse.gov.in/", checkEveryHours: 12 },
  { id: "upmsp", label: "UP Board", kind: "official", region: "Uttar Pradesh", body: "Uttar Pradesh Madhyamik Shiksha Parishad", url: "https://upmsp.edu.in/", checkEveryHours: 12 },
  { id: "mpbse", label: "MPBSE", kind: "official", region: "Madhya Pradesh", body: "Madhya Pradesh Board of Secondary Education", url: "https://mpbse.nic.in/", checkEveryHours: 12 },
  { id: "cgbse", label: "CGBSE", kind: "official", region: "Chhattisgarh", body: "Chhattisgarh Board of Secondary Education", url: "https://cgbse.nic.in/", checkEveryHours: 12 },
  { id: "raj-board", label: "Rajasthan Board", kind: "official", region: "Rajasthan", body: "Board of Secondary Education, Rajasthan", url: "https://rajeduboard.rajasthan.gov.in/", checkEveryHours: 12 },
  { id: "gseb", label: "GSEB", kind: "official", region: "Gujarat", body: "Gujarat Secondary and Higher Secondary Education Board", url: "https://www.gseb.org/", checkEveryHours: 12 },
  { id: "ignou", label: "IGNOU", kind: "official", region: "India", body: "Indira Gandhi National Open University", url: "https://www.ignou.ac.in/", checkEveryHours: 12 },
  { id: "up-police", label: "UP Police", kind: "official", region: "Uttar Pradesh", body: "Uttar Pradesh Police", url: "https://uppolice.gov.in/", checkEveryHours: 6 },
  { id: "indian-express-education", label: "Indian Express Education", kind: "news", region: "India", body: "Indian Express", url: "https://indianexpress.com/section/education/feed/", checkEveryHours: 6 },
  { id: "the-hindu-education", label: "The Hindu Education", kind: "news", region: "India", body: "The Hindu", url: "https://www.thehindu.com/education/feeds/default.aspx", checkEveryHours: 6 },
  { id: "employment-news", label: "Employment News", kind: "official", region: "India", body: "Employment News, Ministry of Information and Broadcasting", url: "https://employmentnews.gov.in/", checkEveryHours: 12 },
  { id: "sarkariresult", label: "SarkariResult", kind: "aggregator", region: "India", body: "SarkariResult", url: "https://www.sarkariresult.com/", checkEveryHours: 0 },
  { id: "freejobalert", label: "Free Job Alert", kind: "aggregator", region: "India", body: "FreeJobAlert", url: "https://www.freejobalert.com/", checkEveryHours: 0 },
];

function decodeEntities(value) {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)));
}

function cleanText(value) {
  return decodeEntities(String(value ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim());
}

function absoluteUrl(base, href) {
  try { return new URL(href, base).toString(); } catch { return ""; }
}

function extractFeeds(html, finalUrl) {
  const found = new Set();
  for (const match of html.matchAll(/<link\b[^>]*>/gi)) {
    const tag = match[0];
    if (!/rss|atom|xml/i.test(tag) || !/href\s*=/i.test(tag)) continue;
    const href = tag.match(/href\s*=\s*["']([^"']+)["']/i)?.[1];
    if (href) found.add(absoluteUrl(finalUrl, href));
  }
  for (const match of html.matchAll(/<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    if (/rss|feed|xml/i.test(match[1]) || /rss|feed/i.test(cleanText(match[2]))) {
      found.add(absoluteUrl(finalUrl, match[1]));
    }
  }
  return [...found].filter(Boolean).slice(0, 8);
}

function extractTermsLink(html, finalUrl) {
  for (const match of html.matchAll(/<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const href = match[1].toLowerCase();
    const text = cleanText(match[2]).toLowerCase();
    if (/terms|privacy|copyright|disclaimer/.test(href) || /^(terms(?: and conditions)?|privacy policy|copyright|disclaimer)$/.test(text)) {
      return absoluteUrl(finalUrl, match[1]);
    }
  }
  return "";
}

function extractNoticeLinks(html, finalUrl) {
  const rows = [];
  const seen = new Set();
  for (const match of html.matchAll(/<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const title = cleanText(match[2]);
    const href = absoluteUrl(finalUrl, match[1]);
    if (!href || seen.has(href) || title.length < 4) continue;
    if (!/notice|notification|admit|result|answer.?key|corrigendum|vacancy|recruitment|date.?sheet|tender/i.test(`${title} ${href}`)) continue;
    seen.add(href);
    rows.push({ title: title.slice(0, 180), link: href });
    if (rows.length >= 12) break;
  }
  return rows;
}

function extractFeedItems(xml, finalUrl) {
  const rows = [];
  for (const match of xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)) {
    const block = match[1];
    const title = cleanText(block.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1]);
    const link = cleanText(block.match(/<link\b[^>]*>([\s\S]*?)<\/link>/i)?.[1]);
    const date = cleanText(block.match(/<pubDate\b[^>]*>([\s\S]*?)<\/pubDate>/i)?.[1] ?? block.match(/<dc:date\b[^>]*>([\s\S]*?)<\/dc:date>/i)?.[1]);
    if (title && link) rows.push({ title: title.slice(0, 180), link: absoluteUrl(finalUrl, link) || link, date });
    if (rows.length >= 8) break;
  }
  return rows;
}

async function get(url) {
  const started = Date.now();
  try {
    const response = await fetch(url, {
      headers: { "User-Agent": UA, Accept: "text/html,application/xhtml+xml,application/xml,text/xml;q=0.9,*/*;q=0.5" },
      redirect: "follow",
      signal: AbortSignal.timeout(25_000),
    });
    const text = await response.text();
    return { ok: response.ok, status: response.status, finalUrl: response.url, contentType: response.headers.get("content-type") ?? "", text, ms: Date.now() - started };
  } catch (error) {
    return { ok: false, status: 0, finalUrl: url, contentType: "", text: "", ms: Date.now() - started, error: error instanceof Error ? error.message : String(error) };
  }
}

function robotsPosition(text, userAgent) {
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const relevant = lines.filter((line) => /^(user-agent|allow|disallow|crawl-delay)\s*:/i.test(line)).slice(0, 60);
  const groups = [];
  let current = null;
  for (const line of lines) {
    const agent = line.match(/^user-agent\s*:\s*(.+)$/i);
    if (agent) {
      current = { agents: [agent[1].toLowerCase()], rules: [] };
      groups.push(current);
      continue;
    }
    const rule = line.match(/^(allow|disallow|crawl-delay)\s*:\s*(.*)$/i);
    if (rule && current) current.rules.push(`${rule[1]}: ${rule[2]}`);
  }
  const ua = userAgent.toLowerCase();
  const applicable = groups.filter((group) => group.agents.some((agent) => agent === "*" || ua.includes(agent)));
  const applicableRules = applicable.flatMap((group) => group.rules);
  const allowsRoot = applicableRules.some((rule) => /^allow\s*:\s*\/\s*$/i.test(rule));
  const disallowsRoot = applicableRules.some((rule) => /^disallow\s*:\s*\/\s*$/i.test(rule));
  return { relevant, applicableRules, disallowAll: disallowsRoot && !allowsRoot };
}

function termsPosition(text) {
  const lines = text.replace(/<script\b[\s\S]*?<\/script>/gi, " ").replace(/<style\b[\s\S]*?<\/style>/gi, " ").split(/\r?\n/);
  const matches = [];
  lines.forEach((line, index) => {
    const plain = cleanText(line);
    const keywords = ["automated", "automatic", "scrap", "crawler", "robot", "data mining", "bulk", "commercial"].filter((word) => plain.toLowerCase().includes(word));
    if (keywords.length) matches.push({ line: index + 1, keywords });
  });
  return matches.slice(0, 20);
}

const report = [];
for (const candidate of candidates) {
  const root = await get(candidate.url);
  const origin = new URL(root.finalUrl).origin;
  const robots = await get(`${origin}/robots.txt`);
  const contentType = root.contentType.toLowerCase();
  const directFeed = /rss|atom|xml/i.test(contentType) || /\/feed\/?$|rss|atom/i.test(new URL(root.finalUrl).pathname);
  const feeds = directFeed ? [root.finalUrl] : extractFeeds(root.text, root.finalUrl);
  let feedSnapshot = [];
  let feedStatus = null;
  if (directFeed) {
    feedSnapshot = extractFeedItems(root.text, root.finalUrl);
    feedStatus = root.status;
  } else if (feeds.length) {
    const feed = await get(feeds[0]);
    feedStatus = feed.status;
    if (feed.ok) feedSnapshot = extractFeedItems(feed.text, feed.finalUrl);
  }
  const termsUrl = directFeed ? "" : extractTermsLink(root.text, root.finalUrl);
  const terms = termsUrl ? await get(termsUrl) : null;
  const robotsRules = robots.ok ? robotsPosition(robots.text, UA) : { relevant: [], applicableRules: [], disallowAll: false };
  const termMatches = terms?.ok ? termsPosition(terms.text) : [];
  const explicitProhibition = termMatches.some((match) => /scrap|crawler|robot|data mining/i.test(match.keywords.join(" ")));
  const unusableReason = !root.ok
    ? `source returned ${root.status || "network error"}`
    : robots.status === 200 && robotsRules.disallowAll
      ? "robots.txt disallows all paths"
      : explicitProhibition
        ? "terms page contains automated-access/scraping language; manual review required"
        : "";
  const usable = !unusableReason;
  const offers = directFeed || feedSnapshot.length ? "feed" : root.ok && /html/i.test(contentType) ? "page" : "none";
  const row = {
    ...candidate,
    enabled: false,
    capturedAt: new Date().toISOString(),
    status: root.status,
    finalUrl: root.finalUrl,
    contentType: root.contentType,
    offers,
    discoveredFeeds: feeds,
    feedStatus,
    snapshotItems: directFeed || feedSnapshot.length ? feedSnapshot : extractNoticeLinks(root.text, root.finalUrl),
    robots: { status: robots.status, url: robots.finalUrl, ...robotsRules },
    terms: { status: terms?.status ?? null, url: terms?.finalUrl ?? "", matches: termMatches, explicitProhibition },
    usable,
    usabilityReason: unusableReason || (offers === "none" ? "reachable but no readable feed/page items found" : "reachable; robots.txt does not block the audited path; no explicit automated-access prohibition found"),
    error: root.error ?? null,
  };
  report.push(row);
  writeFileSync(resolve(sourcesDir, `${candidate.id}.json`), JSON.stringify(row, null, 2) + "\n");
  console.log(`${candidate.id}\t${root.status}\t${offers}\tusable=${usable}\trobots=${robots.status}\tterms=${terms?.status ?? "none"}\titems=${row.snapshotItems.length}`);
  await sleep(750);
}
writeFileSync(resolve(outDir, "source-audit.json"), JSON.stringify({ capturedAt: new Date().toISOString(), userAgent: UA, sources: report }, null, 2) + "\n");
console.log(`AUDIT_DONE sources=${report.length} usable=${report.filter((row) => row.usable).length}`);
