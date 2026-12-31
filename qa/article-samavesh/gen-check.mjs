/** gen-check.mjs — SAMAVESH Portal package generator + validator (adapted from
 *  qa/article-up-rte/gen-check.mjs). Reads
 *  docs/content-drafts/samavesh-portal/{article-body.html,faqs.json}, applies the
 *  site's own rules (lib/sanitize.ts allowlist, sectionRegistry meaningfulFaqs
 *  parity, measured field-length style from live blog_posts, structured-data.ts
 *  schema shape) and writes fields.json + schema-preview.json + PASS/FAIL report.
 *  Read-only against the live site. */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const PKG = dirname(fileURLToPath(import.meta.url)).replace(/[\\/]qa[\\/]+article-samavesh$/, "")
  + "/docs/content-drafts/samavesh-portal";
const body = readFileSync(join(PKG, "article-body.html"), "utf8");
const faqs = JSON.parse(readFileSync(join(PKG, "faqs.json"), "utf8"));

const results = [];
const check = (name, ok, detail = "") => results.push({ name, ok, detail });

/* ---------- field values (single source of truth for the package) ---------- */
const TITLE = "समावेश पोर्टल (SAMAVESH Portal): DoSJE का AI-सक्षम एकीकृत गेटवे — 22 भाषाएं, E-अनुदान 2.0";
const SEO_TITLE = "SAMAVESH Portal: DoSJE एकीकृत गेटवे, AI चैटबॉट, E-अनुदान 2.0 | IndianExamInfo";
const SEO_DESCRIPTION = "समावेश (SAMAVESH) पोर्टल: DoSJE का AI-सक्षम एकीकृत गेटवे — 20+ पोर्टल, 22 भाषाओं में चैटबॉट, कॉमन लॉगिन, DigiLocker, PFMS व ई-अनुदान 2.0 की पूरी जानकारी।";
const EXCERPT = "समावेश पोर्टल: भारत सरकार के DoSJE का AI-सक्षम एकीकृत डिजिटल गेटवे — 20+ पोर्टल, 22 भाषाओं में चैटबॉट, कॉमन लॉगिन व ई-अनुदान 2.0 की आसान हिंदी गाइड।";

/* ---------- text extraction ---------- */
const textOf = (html) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const bodyText = textOf(body);

/* ---------- 1. heading order & structure ---------- */
const headings = [...body.matchAll(/<h([1-6])(?:\s+id="([^"]*)")?[^>]*>/g)]
  .map((m) => ({ level: +m[1], id: m[2] ?? null, title: textOf(m.input.slice(m.index, m.input.indexOf("</h" + m[1], m.index))) }));
check("no <h1> in body (page supplies exactly one H1)", !headings.some((h) => h.level === 1));
check("body starts with h2", headings[0]?.level === 2, headings[0]?.title);
let orderOk = true, prev = 2;
for (const h of headings) { if (h.level > prev + 1) orderOk = false; prev = h.level; }
check("heading order never skips a level", orderOk);
const ids = headings.map((h) => h.id);
check("every heading has an id", ids.every(Boolean), ids.filter((i) => !i).join(","));
check("heading ids unique", new Set(ids).size === ids.length);

/* ---------- 2. tag allowlist (lib/sanitize.ts ALLOWED_TAGS) ---------- */
const ALLOWED = new Set(["p","br","hr","h2","h3","h4","ul","ol","li","strong","em","b","i","u","s","a","table","thead","tbody","tfoot","tr","th","td","caption","blockquote","code","pre","figure","figcaption","div","span","section"]);
const usedTags = [...new Set([...body.matchAll(/<\/?([a-zA-Z][a-zA-Z0-9]*)/g)].map((m) => m[1].toLowerCase()))];
check("only sanitizer-allowed tags used", usedTags.every((t) => ALLOWED.has(t)), usedTags.filter((t) => !ALLOWED.has(t)).join(","));
check("no <img> in body (no invented images)", !/<img/i.test(body));

/* ---------- 3. links ---------- */
const hrefs = [...body.matchAll(/<a\s[^>]*href="([^"]+)"/g)].map((m) => m[1]);
const ALLOWED_EXT = new Set(["https://dosje.gov.in"]); // owner-supplied portal only
const ALLOWED_INT = ["/blog/career-guidance", "/blog/scholarship"]; // live section pages
check("internal links point to real section pages", hrefs.filter((h) => h.startsWith("/")).every((h) => ALLOWED_INT.includes(h)), hrefs.filter((h) => h.startsWith("/")).join(" "));
check("no invented external links", hrefs.filter((h) => h.startsWith("http")).every((h) => ALLOWED_EXT.has(h)), hrefs.filter((h) => h.startsWith("http")).join(" "));

/* ---------- 4. keyword / brand / disclaimer presence ---------- */
check("primary keyword (Hindi) in title", TITLE.includes("समावेश"));
check("primary keyword (English spelling) in title", TITLE.includes("SAMAVESH"));
check("department keyword in title", TITLE.includes("DoSJE"));
check("brand suffix exactly once in seo_title", (SEO_TITLE.match(/\| *IndianExamInfo/g) || []).length === 1);
check("honest non-government line present", body.includes("यह किसी सरकार की वेबसाइट नहीं है"));
check("official portal named in disclaimer", textOf(body.slice(body.indexOf("disclaimer"))).includes("dosje.gov.in"));
check("no guaranteed-language", !/पक्का|गारंटीड|guarantee/i.test(body + TITLE + SEO_DESCRIPTION));

/* ---------- 5. length rules (style measured from live blog_posts) ---------- */
check("seo_title length 63-83", SEO_TITLE.length >= 63 && SEO_TITLE.length <= 83, String(SEO_TITLE.length));
check("seo_description length 150-175", SEO_DESCRIPTION.length >= 150 && SEO_DESCRIPTION.length <= 175, String(SEO_DESCRIPTION.length));
check("excerpt length 140-170", EXCERPT.length >= 140 && EXCERPT.length <= 170, String(EXCERPT.length));

/* ---------- 6. FAQs (6-8, parity with schema by construction, placeholder rule
     mirrored from lib/sectionRegistry.meaningfulFaqs) ---------- */
const PLACEHOLDERS = new Set(["not specified","n/a","na","-","tba","tbd","none","nil"]);
const meaningful = (f) => { const n = (f?.answer ?? "").trim().toLowerCase().replace(/[.,?!;:\s]+$/, ""); return n.length > 0 && !PLACEHOLDERS.has(n); };
check("FAQ count within 6-8", faqs.length >= 6 && faqs.length <= 8, String(faqs.length));
check("all FAQs meaningful (site parity rule)", faqs.every(meaningful));
check("FAQ questions unique", new Set(faqs.map((f) => f.question)).size === faqs.length);

/* ---------- 7. hygiene: test content / personal data ---------- */
check("no test content markers", !/lorem|ipsum|TODO|FIXME|test article|demo|xyz|\babc\b/i.test(body + TITLE));
const digits = body.replace(/\s/g, "").match(/\b[6-9]\d{9}\b/g) || [];
check("no personal mobile numbers", digits.length === 0, digits.join(","));
check("no email addresses", !/[\w.]+@[\w.]+\.\w{2,}/.test(body));

/* ---------- 8. owner-fact spot checklist (nothing dropped) ---------- */
const FACT_TOKENS = ["Single Access Mechanism for All Verticals of Empowerment and Social Harmony","DoSJE","dosje.gov.in","25 नवंबर 2026","डॉ. अंबेडकर इंटरनेशनल सेंटर","वीरेंद्र कुमार","बी. एल. वर्मा","20 से अधिक","6 प्रमुख","12","Single Sign-On","भाषिनी","BHASHINI","22","DigiLocker","PFMS","DBT","ई-अनुदान 2.0","e-Anudaan 2.0","NAPDDR","SMILE","AVYAY","अटल वयो अभ्युदय","SHRESHTA","NGO दर्पण","UDISE+","जियो-टैग","विकसित भारत@2047","ट्रांसजेंडर","भिक्षा","वरिष्ठ नागरिक","अनुसूचित जाति","अन्य पिछड़ा वर्ग"];
const DROP = FACT_TOKENS.filter((t) => !bodyText.includes(t));
check("all owner-fact spot tokens present", DROP.length === 0, DROP.join(" | "));

/* ---------- 9. computed blog_posts fields ---------- */
const wordCount = bodyText.split(/\s+/).filter(Boolean).length;
const readingTime = Math.max(1, Math.round(wordCount / 200));
const toc = headings.filter((h) => h.level >= 2).map((h) => ({ id: h.id, title: textOf(h.title), level: h.level }));

const fields = {
  table: "blog_posts",
  values: {
    slug: "samavesh-portal",
    title: TITLE,
    excerpt: EXCERPT,
    content: body.replace(/\r?\n/g, ""),
    section: "career-guidance",
    post_type: "guide",
    author_id: "f479b97a-e4ee-4e41-8b07-bf26599c1492",
    featured_image: null,
    featured_image_caption: null,
    reading_time: readingTime,
    word_count: wordCount,
    tags: ["samavesh-portal", "dosje", "e-anudaan-2-0", "social-justice", "bhashini-ai", "dbt-pfms"],
    related_exam_slugs: [],
    table_of_contents: toc,
    faqs,
    seo_title: SEO_TITLE,
    seo_description: SEO_DESCRIPTION,
    canonical_url: null,
    status: "published",
    is_featured: false,
    is_breaking: false,
    is_pinned: false,
    published_at: "now() — set at apply time; updated_at = published_at",
    views: 0,
    shares: 0,
  },
};
writeFileSync(join(PKG, "fields.json"), JSON.stringify(fields, null, 2) + "\n");

/* ---------- 10. schema preview (mirrors lib/seo/structured-data.ts exactly) ---------- */
const SITE = "https://www.indianexaminfo.com";
const ARTICLE_URL = `${SITE}/blog/career-guidance/samavesh-portal`;
const previewDate = "2026-12-31T12:00:00+00:00"; // illustrative; real = apply time (now())
const schemaPreview = {
  note: "Emitted by app/(public)/blog/[section]/[slug]/page.tsx via buildArticleSchema + buildFAQSchema. The blog page emits NO BreadcrumbList JSON-LD (visible breadcrumb component only) and HowTo is a removed stub. inLanguage is hardcoded 'en-IN' by the site code even for Hindi posts (owner decision logged).",
  Article: {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: TITLE,
    description: EXCERPT,
    image: null,
    datePublished: previewDate,
    dateModified: previewDate,
    author: { "@type": "Person", name: "IndianExamInfo Editorial Team", jobTitle: "Senior Education Analyst", url: `${SITE}/blog/author/indianexaminfo-editorial` },
    publisher: { "@type": "Organization", name: "IndianExamInfo", logo: { "@type": "ImageObject", url: `${SITE}/icons/logo.png` } },
    mainEntityOfPage: { "@type": "WebPage", "@id": ARTICLE_URL },
    inLanguage: "en-IN",
    wordCount,
  },
  FAQPage: {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.filter(meaningful).map((f) => ({ "@type": "Question", name: f.question, acceptedAnswer: { "@type": "Answer", text: f.answer } })),
  },
};
writeFileSync(join(PKG, "schema-preview.json"), JSON.stringify(schemaPreview, null, 2) + "\n");

/* ---------- report ---------- */
let fail = 0;
for (const r of results) { if (!r.ok) fail++; console.log(`${r.ok ? "PASS" : "FAIL"}  ${r.name}${r.detail ? "  [" + r.detail + "]" : ""}`); }
console.log(`\nword_count=${wordCount}  reading_time=${readingTime}min  headings=${headings.length}  faqs=${faqs.length}  toc=${toc.length}`);
console.log(`seo_title_len=${SEO_TITLE.length}  seo_description_len=${SEO_DESCRIPTION.length}  excerpt_len=${EXCERPT.length}`);
console.log(fail === 0 ? "ALL CHECKS PASSED" : `${fail} CHECK(S) FAILED`);
process.exit(fail === 0 ? 0 : 1);
