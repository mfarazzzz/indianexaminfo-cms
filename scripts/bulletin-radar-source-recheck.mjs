import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { cleanText, parseFeedItems } from "../src/lib/bulletin/radar/core.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");
const outDir = resolve(root, "qa/bulletin-radar");
mkdirSync(outDir, { recursive: true });

const UA = "IndianExamInfoBulletinRadar/0.1 (read-only source recheck; https://www.indianexaminfo.com/contact)";
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const audit = JSON.parse(readFileSync(resolve(outDir, "source-audit.json"), "utf8"));
const wanted = new Set(["upsc", "cbse", "upsssc", "rsmssb", "mpbse", "employment-news", "up-police"]);
const blocked = audit.sources.filter((source) => wanted.has(source.id));

async function get(url) {
  const started = Date.now();
  try {
    const response = await fetch(url, {
      headers: { "User-Agent": UA, Accept: "text/html,application/xhtml+xml,application/xml,text/xml;q=0.9,*/*;q=0.5" },
      redirect: "follow",
      signal: AbortSignal.timeout(25_000),
    });
    const text = await response.text();
    return { ok: response.ok, status: response.status, finalUrl: response.url, contentType: response.headers.get("content-type") ?? "", text, ms: Date.now() - started, error: null, causeCode: "" };
  } catch (error) {
    const causeCode = String(error?.cause?.code ?? error?.code ?? "");
    const safe = /timeout|abort/i.test(`${error?.name ?? ""} ${causeCode}`) ? "request timed out" : "network request failed";
    return { ok: false, status: 0, finalUrl: url, contentType: "", text: "", ms: Date.now() - started, error: safe, causeCode };
  }
}

function robotsPosition(text) {
  const groups = [];
  let current = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    const agent = line.match(/^user-agent\s*:\s*(.+)$/i);
    if (agent) {
      current = { agents: [agent[1].toLowerCase()], rules: [] };
      groups.push(current);
      continue;
    }
    const rule = line.match(/^(allow|disallow|crawl-delay)\s*:\s*(.*)$/i);
    if (rule && current) current.rules.push(`${rule[1]}: ${rule[2]}`);
  }
  const ua = UA.toLowerCase();
  const applicableRules = groups
    .filter((group) => group.agents.some((agent) => agent === "*" || ua.includes(agent)))
    .flatMap((group) => group.rules);
  const allowsRoot = applicableRules.some((rule) => /^allow\s*:\s*\/\s*$/i.test(rule));
  const disallowsRoot = applicableRules.some((rule) => /^disallow\s*:\s*\/\s*$/i.test(rule));
  return { applicableRules, disallowAll: disallowsRoot && !allowsRoot };
}

function termsLink(html, finalUrl) {
  for (const match of html.matchAll(/<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const href = match[1].toLowerCase();
    const text = cleanText(match[2]).toLowerCase();
    if (/terms|privacy/.test(href) || /^(terms(?: and conditions)?|privacy policy)$/.test(text)) {
      try { return new URL(match[1], finalUrl).toString(); } catch { /* ignore malformed link */ }
    }
  }
  return "";
}

function termsPosition(text) {
  const plain = cleanText(text.replace(/<script\b[\s\S]*?<\/script>/gi, " ").replace(/<style\b[\s\S]*?<\/style>/gi, " "));
  const keywords = ["automated", "automatic", "scrap", "crawler", "robot", "data mining", "bulk"].filter((word) => plain.toLowerCase().includes(word));
  return { keywords, explicitProhibition: /automated (?:means|access)|scrap|crawler|robot|data mining/i.test(plain) };
}

function classify(root, robots) {
  if (root.ok) return { classification: "reachable", proven: true, note: "Root fetched successfully." };
  if (root.status === 403) {
    if (robots.ok && robots.disallowAll) return { classification: "robots_disallow", proven: true, note: "Applicable robots rules disallow the audited path." };
    return { classification: "edge_or_datacenter_block_suspected", proven: false, note: "HTTP 403 without an applicable robots disallow; WAF/geolocation/datacenter blocking is consistent with the result but not proven from one environment." };
  }
  if (root.status === 429) return { classification: "rate_limited", proven: true, note: "Source returned HTTP 429." };
  if (root.status >= 500) return { classification: "upstream_server_error", proven: true, note: `Source returned HTTP ${root.status}.` };
  if (root.causeCode === "ENOTFOUND") return { classification: "dns_failure", proven: true, note: "DNS lookup failed in the audit environment." };
  if (/ETIMEDOUT|ABORT_ERR|TimeoutError/i.test(root.causeCode) || /timed out/i.test(root.error ?? "")) {
    return { classification: "timeout_outage_or_network_unknown", proven: false, note: "Request timed out; outage, route failure and datacenter blocking cannot be distinguished from one environment." };
  }
  return { classification: "network_failure_unknown", proven: false, note: `Network/TLS failure (${root.causeCode || "no cause code"}); outage and datacenter blocking remain unproven.` };
}

const officialRows = [];
for (const source of blocked) {
  const page = await get(source.url);
  await sleep(750);
  const robots = await get(new URL("/robots.txt", page.finalUrl).toString());
  const robotsRules = robots.ok ? robotsPosition(robots.text) : { applicableRules: [], disallowAll: false };
  const diagnosis = classify(page, robots);
  const row = {
    id: source.id,
    name: source.label,
    url: source.url,
    checkedAt: new Date().toISOString(),
    status: page.status,
    finalUrl: page.finalUrl,
    contentType: page.contentType,
    durationMs: page.ms,
    error: page.error,
    causeCode: page.causeCode,
    robots: { status: robots.status, url: robots.finalUrl, ...robotsRules },
    diagnosis,
    snapshotItems: page.ok ? [] : [],
  };
  officialRows.push(row);
  console.log(`${source.id}\tHTTP ${page.status || 0}\t${diagnosis.classification}\trobots=${robots.status}\tcause=${page.causeCode || "none"}`);
  await sleep(750);
}

writeFileSync(resolve(outDir, "blocked-source-recheck-20261129.json"), JSON.stringify({ capturedAt: new Date().toISOString(), userAgent: UA, sources: officialRows }, null, 2) + "\n");

const queries = [
  { id: "upsc-notification", query: "UPSC exam notification" },
  { id: "cbse-result", query: "CBSE board result" },
  { id: "upsssc-vacancy", query: "UPSSSC vacancy" },
  { id: "rsmssb-result", query: "RSMSSB result" },
  { id: "mpbse-result", query: "MPBSE result" },
  { id: "employment-news-vacancy", query: "Employment News vacancy" },
  { id: "up-police-recruitment", query: "UP Police recruitment" },
  { id: "entrance-category", query: "India entrance exam notification" },
  { id: "vacancy-category", query: "India government vacancy notification" },
];

const robots = await get("https://news.google.com/robots.txt");
await sleep(750);
const home = await get("https://news.google.com/");
await sleep(750);
const foundTerms = home.ok ? termsLink(home.text, home.finalUrl) : "";
const terms = foundTerms ? await get(foundTerms) : await get("https://policies.google.com/terms");
const robotsRules = robots.ok ? robotsPosition(robots.text) : { applicableRules: [], disallowAll: false };
const termsSummary = terms?.ok ? termsPosition(terms.text) : { keywords: [], explicitProhibition: false };

const feedRows = [];
for (const entry of queries) {
  const url = new URL("https://news.google.com/rss/search");
  url.searchParams.set("q", entry.query);
  url.searchParams.set("hl", "en-IN");
  url.searchParams.set("gl", "IN");
  url.searchParams.set("ceid", "IN:en");
  const feed = await get(url.toString());
  const items = feed.ok ? parseFeedItems(feed.text, feed.finalUrl, 5) : [];
  feedRows.push({
    id: entry.id,
    query: entry.query,
    url: url.toString(),
    checkedAt: new Date().toISOString(),
    status: feed.status,
    finalUrl: feed.finalUrl,
    contentType: feed.contentType,
    error: feed.error,
    causeCode: feed.causeCode,
    sampleItems: items.map((item) => ({ title: item.title, link: item.link, date: item.publishedAt })),
    discoveryOnly: true,
    officialProof: false,
  });
  console.log(`google-news:${entry.id}\tHTTP ${feed.status || 0}\titems=${items.length}`);
  await sleep(750);
}

const googleReport = {
  capturedAt: new Date().toISOString(),
  userAgent: UA,
  service: "Google News RSS search",
  robots: { status: robots.status, url: robots.finalUrl, ...robotsRules },
  terms: { status: terms?.status ?? null, url: terms?.finalUrl ?? "", ...termsSummary },
  use: robotsRules.disallowAll || termsSummary.explicitProhibition
    ? "not usable for automated collection: applicable robots rules block the RSS path and/or Google terms contain automated-access restrictions; explicit Google permission and owner approval would be required"
    : "conditional discovery only; never official proof; owner approval required before any collector is built",
  feeds: feedRows,
};
writeFileSync(resolve(outDir, "google-news-discovery-20261129.json"), JSON.stringify(googleReport, null, 2) + "\n");
console.log(`RECHECK_DONE blocked=${officialRows.length} google_feeds=${feedRows.length} google_terms=${terms?.status ?? "not-found"}`);
