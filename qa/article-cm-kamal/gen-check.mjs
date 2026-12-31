/** gen-check.mjs — PART B package generator + validator.
 *  Reads docs/content-drafts/up-cm-kamal-yojana/{article-body.html,faqs.json},
 *  applies the site's own rules (lib/sanitize.ts allowlist, sectionRegistry
 *  meaningfulFaqs parity, measured field-length style from live blog_posts,
 *  structured-data.ts schema shape) and writes fields.json + schema-preview.json
 *  + prints a PASS/FAIL report. Read-only against the live site. */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const PKG = dirname(fileURLToPath(import.meta.url)).replace(/[\\/]qa[\\/]+article-cm-kamal$/, "")
  + "/docs/content-drafts/up-cm-kamal-yojana";
const body = readFileSync(join(PKG, "article-body.html"), "utf8");
const faqs = JSON.parse(readFileSync(join(PKG, "faqs.json"), "utf8"));

const results = [];
const check = (name, ok, detail = "") => results.push({ name, ok, detail });

/* ---------- field values (single source of truth for the package) ---------- */
const TITLE = "यूपी सीएम कमल योजना (CM Kamal Yojana): ₹20,000 अनुदान और ₹10 लाख बिना ब्याज लोन की पूरी गाइड";
const SEO_TITLE = "CM Kamal Yojana: ₹20,000 अनुदान व ₹10 लाख ब्याज-मुक्त लोन गाइड | IndianExamInfo";
const SEO_DESCRIPTION = "यूपी सीएम कमल योजना में ₹20,000 अनुदान दो किस्तों में, ₹10 लाख तक ब्याज-मुक्त बिना गारंटी लोन। जानें पात्रता, निःशुल्क आवेदन, ट्रैकिंग, चरण, DBT व NPCI मैपिंग चेक।";
const EXCERPT = "सीएम कमल योजना: UP की महिलाओं को ₹20,000 अनुदान दो किस्तों में, ₹10 लाख तक ब्याज-मुक्त लोन, निःशुल्क आवेदन। पात्रता, प्रक्रिया, ट्रैकिंग और DBT चेकिंग की आसान गाइड।";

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
const ALLOWED_EXT = new Set(["https://cmkamal.up.gov.in"]); // owner-supplied portal only
const ALLOWED_INT = ["/blog/career-guidance", "/blog/scholarship"]; // live section pages
check("internal links point to real section pages", hrefs.filter((h) => h.startsWith("/")).every((h) => ALLOWED_INT.includes(h)), hrefs.filter((h) => h.startsWith("/")).join(" "));
check("no invented external links", hrefs.filter((h) => h.startsWith("http")).every((h) => ALLOWED_EXT.has(h)), hrefs.filter((h) => h.startsWith("http")).join(" "));

/* ---------- 4. keyword / brand / disclaimer presence ---------- */
check("primary keyword (Hindi) in title", TITLE.includes("सीएम कमल योजना"));
check("primary keyword (English spelling) in title", TITLE.includes("CM Kamal Yojana"));
check("brand suffix exactly once in seo_title", (SEO_TITLE.match(/\| *IndianExamInfo/g) || []).length === 1);
check("honest non-government line present", body.includes("यह किसी सरकार की वेबसाइट नहीं है"));
check("official portal named in disclaimer", textOf(body.slice(body.indexOf("disclaimer"))).includes("cmkamal.up.gov.in"));
check("no guaranteed-language", !/पक्का|गारंटीड|guarantee/i.test(body + TITLE + SEO_DESCRIPTION));

/* ---------- 5. length rules (style measured from 12 live blog_posts) ---------- */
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
const FACT_TOKENS = ["₹20,000","₹10,000","दो किस्त","₹10 लाख","₹5 लाख","ब्याज","गारंटी","निःशुल्क","CSC","1 जनवरी 2027","18 से 60","मतदाता सूची","एक परिवार","SHG","निराश्रित","बीसी सखी","विद्युत सखी","सरकारी कर्मचारी","इनकम टैक्स","जनप्रतिनिधि","ग्राम पंचायत","आधार","EPIC","Form-6","NPCI"];
const DROP = FACT_TOKENS.filter((t) => !bodyText.includes(t));
check("all owner-fact spot tokens present", DROP.length === 0, DROP.join(" | "));
for (const t of ["cmkamal.up.gov.in","nvsp.in","myaadhaar.uidai.gov.in","npci.org.in","pfms.gov.in","1800 118 111","2 से 7","eSign","Family ID","कैप्चा","महिला कल्याण विभाग","ट्रांजैक्शन रेफरेंस","सिम","व्हाट्सएप","रिश्वत","गणित"]) {
  check(`fact present: ${t}`, bodyText.includes(t));
}

/* ---------- 9. computed blog_posts fields ---------- */
const wordCount = bodyText.split(/\s+/).filter(Boolean).length;
const readingTime = Math.max(1, Math.round(wordCount / 200));
const toc = headings.filter((h) => h.level >= 2).map((h) => ({ id: h.id, title: textOf(h.title), level: h.level }));

const fields = {
  table: "blog_posts",
  values: {
    slug: "up-cm-kamal-yojana",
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
    tags: ["cm-kamal-yojana", "up-women-scheme", "women-empowerment", "interest-free-loan", "dbt-payment", "npci-mapping"],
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
const ARTICLE_URL = `${SITE}/blog/career-guidance/up-cm-kamal-yojana`;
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
console.log(fail === 0 ? "ALL CHECKS PASSED" : `${fail} CHECK(S) FAILED`);
process.exit(fail === 0 ? 0 : 1);
