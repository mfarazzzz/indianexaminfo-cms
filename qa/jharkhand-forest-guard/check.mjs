/**
 * check.mjs — pre-publish validator for the Jharkhand Forest Guard vacancy content
 * package (docs/content-drafts/jharkhand-forest-guard-2026).
 *
 * Same discipline as qa/article-<name>/gen-check.mjs, adapted to a sarkari_naukri
 * UPDATE instead of a `blog_posts` INSERT:
 *   • only tags the frontend sanitizer allows may appear in the Details HTML,
 *   • no invented URL, image, date, phone number or e-mail,
 *   • nothing may assert a fact the row has not been verified for (no verified_at,
 *     no date columns, no official-link column in the payload — the row stays
 *     "Dates Awaited" until the notification is out),
 *   • SEO lengths measured in CODE POINTS (Devanagari is multi-unit in UTF-16).
 *
 * Run:  node qa/jharkhand-forest-guard/check.mjs
 * Writes qa/jharkhand-forest-guard/check-report.txt and exits 1 on any FAIL.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const cmsRoot = resolve(here, '..', '..');
const draftDir = join(cmsRoot, 'docs', 'content-drafts', 'jharkhand-forest-guard-2026');
const html = readFileSync(join(draftDir, 'details-body.html'), 'utf8');
const fields = JSON.parse(readFileSync(join(draftDir, 'fields.json'), 'utf8'));

const results = [];
const pass = (label, extra = '') => results.push(`PASS  ${label}${extra ? `  [${extra}]` : ''}`);
const fail = (label, extra = '') => results.push(`FAIL  ${label}${extra ? `  [${extra}]` : ''}`);
const check = (ok, label, extra = '') => (ok ? pass(label, extra) : fail(label, extra));

/** Code-point length — never .length for Devanagari text. */
const cps = (s) => Array.from(s ?? '').length;

// ── 1. HTML shape ─────────────────────────────────────────────────────────────
// Allowlist mirrored from indianexaminfo-frontend/lib/sanitize.ts ALLOWED_TAGS.
const ALLOWED = new Set([
  'p', 'br', 'hr', 'h2', 'h3', 'h4', 'ul', 'ol', 'li', 'strong', 'em', 'b', 'i', 'u', 's',
  'a', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'caption', 'blockquote',
  'code', 'pre', 'figure', 'figcaption', 'div', 'span', 'section',
]);
const tags = [...html.matchAll(/<\/?([a-zA-Z][a-zA-Z0-9]*)\b/g)].map((m) => m[1].toLowerCase());
const usedTags = [...new Set(tags)].sort();
const disallowed = usedTags.filter((t) => !ALLOWED.has(t));
check(disallowed.length === 0, 'only sanitizer-allowed tags used', disallowed.join(',') || usedTags.join(' '));
check(!/<h1\b/i.test(html), 'no <h1> in body (page supplies exactly one H1)');
check(!/<img\b/i.test(html), 'no <img> in body (no invented images)');
check(!/<(script|style|iframe|form|input)\b/i.test(html), 'no script/style/iframe/form tags');

// Tag balance for the containers we ship.
for (const t of ['table', 'thead', 'tbody', 'ul', 'ol', 'div', 'h2', 'h3', 'p', 'li']) {
  const open = (html.match(new RegExp(`<${t}\\b`, 'gi')) || []).length;
  const close = (html.match(new RegExp(`</${t}>`, 'gi')) || []).length;
  check(open === close, `<${t}> open/close balanced`, `${open}/${close}`);
}

// Headings: ids present, unique, order never skips a level.
const headings = [...html.matchAll(/<h([234])([^>]*)>([\s\S]*?)<\/h\1>/gi)]
  .map((m) => ({ level: Number(m[1]), attrs: m[2], text: m[3].replace(/<[^>]+>/g, '').trim() }));
check(headings.every((h) => /id="[^"]+"/.test(h.attrs)), 'every heading has an id');
const ids = headings.map((h) => (h.attrs.match(/id="([^"]+)"/) || [])[1]).filter(Boolean);
check(new Set(ids).size === ids.length, 'heading ids unique');
let skip = '';
for (let i = 1; i < headings.length; i += 1) {
  if (headings[i].level - headings[i - 1].level > 1) skip += ` ${headings[i - 1].level}->${headings[i].level}`;
}
check(!skip, 'heading order never skips a level', skip.trim());

// ── 2. Links ──────────────────────────────────────────────────────────────────
// The owner's source named exactly one external host, and it was probed live
// (HTTP 200 on 2027-01-01). Everything else must be an internal site route.
const ALLOWED_EXTERNAL = ['https://jssc.jharkhand.gov.in'];
const INTERNAL_ROUTES = ['/sarkari-naukri', '/sarkari-naukri/forest', '/sarkari-naukri/state/jharkhand'];
const hrefs = [...html.matchAll(/<a\b[^>]*href="([^"]+)"/gi)].map((m) => m[1]);
const external = [...new Set(hrefs.filter((h) => /^https?:\/\//i.test(h)))];
const internal = [...new Set(hrefs.filter((h) => h.startsWith('/')))];
check(external.every((h) => ALLOWED_EXTERNAL.includes(h)), 'no invented external links', external.join(' ') || 'none');
check(internal.every((h) => INTERNAL_ROUTES.includes(h)), 'internal links point to real routes', internal.join(' '));
check(!hrefs.some((h) => /^(javascript|data):/i.test(h)), 'no javascript:/data: hrefs');
check(/IndianExamInfo/.test(html) && /सरकारी वेबसाइट नहीं/i.test(html), 'honest non-government line present');
check(/jssc\.jharkhand\.gov\.in/.test(html), 'official portal named in disclaimer');

// ── 3. Claims discipline (unverified row must not read like a confirmed notice) ─
const guaranteed = ['पक्का', 'गारंटी', 'गारान्टी', 'guaranteed selection', 'required by government', 'अवश्य ही जारी'];
check(!guaranteed.some((w) => html.includes(w)), 'no guaranteed-language');
check(/अनुमानित/i.test(html) && /जारी नहीं/i.test(html), 'expected-vs-announced distinction present in body');
check(/आधिकारिक PDF|अधिसूचना मानें/i.test(html), 'reader told to trust only the official PDF');
check(/25 किमी|25 किलोमीटर/i.test(html) && /14 किमी|14 किलोमीटर/i.test(html), 'walking-test distances present');
check(/बेतला/.test(html) && /पलामू/.test(html) && /दलमा/.test(html), 'Jharkhand sanctuary keyword set present');
check(/PYQ|पिछले वर्षों के प्रश्न/i.test(html), 'previous-year-question advice present');
check(/1,600\+/.test(html), 'vacancy figure carried exactly as supplied (1,600+)');

// ── 4. Field-level checks ─────────────────────────────────────────────────────
const FORBIDDEN_COLUMNS = [
  'verified_at', 'notification_date', 'application_start_date', 'application_end_date',
  'exam_date', 'admit_card_date', 'result_date', 'merit_list_date', 'application_url',
  'official_notification_url', 'vacancy_count', 'workflow_status', 'recruitment_type', 'status',
];
const presentForbidden = Object.keys(fields).filter((k) => FORBIDDEN_COLUMNS.includes(k));
check(presentForbidden.length === 0, 'payload touches no date/link/verification/count column', presentForbidden.join(',') || 'clean');

const regionsSql = readFileSync(join(cmsRoot, 'supabase', 'migrations', '20260925161151_regions_table.sql'), 'utf8');
check(new RegExp(`\\('${fields.state}',`).test(regionsSql), 'state is a real regions slug', fields.state);
const catsTs = readFileSync(resolve(cmsRoot, '..', 'indianexaminfo-frontend', 'lib', 'sarkari', 'categories.ts'), 'utf8');
check(catsTs.includes(`"${fields.category}"`), 'category has a display label', fields.category);

check(!/IndianExamInfo/i.test(fields.seo_title), 'seo_title carries no brand suffix (layout template adds it)');
const seoLen = cps(fields.seo_title) + cps(' | IndianExamInfo');
check(seoLen >= 63 && seoLen <= 83, 'rendered meta title length 63-83', seoLen);
const descLen = cps(fields.seo_description);
check(descLen >= 140 && descLen <= 180, 'seo_description length 140-180', descLen);
check(cps(fields.title) <= 80, 'title (H1) length <= 80', cps(fields.title));
check(/वनरक्षी/i.test(fields.title_hindi) && /झारखंड/i.test(fields.title_hindi), 'primary Hindi keyword in title_hindi');
check(/Forest Guard/i.test(fields.title) && /2026/i.test(fields.title), 'primary English keyword + year in title');
check(/Forest Guard/i.test(fields.seo_title) || /Bharti/i.test(fields.seo_title), 'keyword in seo_title');
check(fields.tags.every((t) => /^[a-z0-9-]+$/.test(t)), 'tags are lowercase slugs');
check(fields.search_keywords.length >= 8, 'search_keywords present', fields.search_keywords.length);
check(!/zz-test|TODO|FIXME/i.test(JSON.stringify(fields) + html), 'no test content markers');
check(!/[6-9]\d{9}/.test(html), 'no personal mobile numbers');
check(!/[\w.+-]+@[\w-]+\.[\w.]+/.test(html), 'no email addresses');

// Body must carry the columns the Quick Info table renders, so prose and cells agree.
check(fields.eligibility.includes('10th/12th') && /10वीं और 12वीं/.test(html), 'eligibility cell matches body');
check(/25 km/.test(fields.eligibility) && /25 किमी/.test(html), 'walking test stated in both places');

// ── 5. Report ─────────────────────────────────────────────────────────────────
const words = html.replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length;
const lines = [
  ...results,
  '',
  `word_count=${words}  headings=${headings.length}  ids=${ids.length}  tables=${(html.match(/<table\b/gi) || []).length}`,
  `title_len=${cps(fields.title)}  seo_title_rendered=${seoLen}  seo_description_len=${descLen}`,
  `external_links=${external.length}  internal_links=${internal.length}  tags=${fields.tags.length}  keywords=${fields.search_keywords.length}`,
  results.some((r) => r.startsWith('FAIL')) ? 'CHECKS FAILED' : 'ALL CHECKS PASSED',
];
const out = lines.join('\n') + '\n';
writeFileSync(join(here, 'check-report.txt'), out, 'utf8');
process.stdout.write(out);
process.exit(results.some((r) => r.startsWith('FAIL')) ? 1 : 0);
