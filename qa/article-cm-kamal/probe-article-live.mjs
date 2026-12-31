/**
 * probe-article-live.mjs — read-only live reads for the CM-KAMAL article
 * package (2026-12-31). Uses ONLY the anonymous, browser-visible Supabase
 * credentials shipped in the public site bundle; GET requests with
 * `Prefer: count=exact`; nothing is ever written.
 *
 * Collects the pre-publish preflight the approval requires:
 *  - blog_posts current counts (total, by status)  — the target table
 *  - slug/title duplicate checks for the new article
 *  - blog_authors rows (the author id the row will reference)
 *  - field values of recently published articles (style/field parity)
 */
const SITE = "https://www.indianexaminfo.com";

async function findCreds() {
  const html = await (await fetch(SITE + "/", { headers: { "user-agent": "Mozilla/5.0 probe" } })).text();
  const chunks = [...html.matchAll(/src="(\/_next\/static\/[^"]+\.js)"/g)].map((m) => m[1]).slice(0, 25);
  for (const c of chunks) {
    const js = await (await fetch(SITE + c)).text();
    const url = /https:\/\/[a-z0-9]+\.supabase\.co/.exec(js)?.[0];
    const key = /eyJ[A-Za-z0-9_-]{40,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+|sb_publishable_[A-Za-z0-9_-]+/.exec(js)?.[0];
    if (url && key) return { url, key, chunk: c };
  }
  throw new Error("anon creds not found in first " + chunks.length + " chunks");
}

const { url, key, chunk } = await findCreds();
console.log(`creds found in chunk ${chunk} (url ${url.replace(/https:\/\/([a-z0-9]{6})[a-z0-9-]*/, "https://$1…")}, key <redacted ${key.length} chars>)`);

const H = { apikey: key, Authorization: `Bearer ${key}` };
async function rows(table, params, { headOnly = false } = {}) {
  const q = new URLSearchParams(params);
  const res = await fetch(`${url}/rest/v1/${table}?${q}`, {
    method: "GET",
    headers: { ...H, Prefer: "count=exact", Range: headOnly ? "0-0" : "0-999" },
  });
  const cr = res.headers.get("content-range");
  const total = cr ? Number(cr.split("/")[1]) : null;
  if (headOnly) return { status: res.status, total };
  if (res.status !== 200 && res.status !== 206) return { status: res.status, body: (await res.text()).slice(0, 300), total };
  return { status: res.status, data: await res.json(), total };
}

// 1) Target-table counts (blog_posts — what /blog/[section]/[slug] and the sitemap read).
for (const [label, params] of [
  ["blog_posts TOTAL", { select: "id" }],
  ["status=published", { select: "id", status: "eq.published" }],
  ["status=draft", { select: "id", status: "eq.draft" }],
  ["status=review", { select: "id", status: "eq.review" }],
  ["status=unpublished", { select: "id", status: "eq.unpublished" }],
]) {
  const r = await rows("blog_posts", params, { headOnly: true });
  console.log(`blog_posts ${label}: HTTP ${r.status} count=${r.total}`);
}

// 2) Duplicate checks for the exact slug + keyword-ish title collisions.
const slugCheck = await rows("blog_posts", { select: "id,slug,title,status", slug: "eq.up-cm-kamal-yojana" });
console.log(`\nslug up-cm-kamal-yojana rows: HTTP ${slugCheck.status} → ${JSON.stringify(slugCheck.data ?? slugCheck.body)}`);
const titleCheck = await rows("blog_posts", { select: "id,slug,status", or: "title.ilike.%kamal%,title.ilike.%कमल%" });
console.log(`title contains kamal/कमल: HTTP ${titleCheck.status} → ${JSON.stringify(titleCheck.data ?? titleCheck.body)}`);
const slugLike = await rows("blog_posts", { select: "id,slug,status", slug: "ilike.*kamal*" });
console.log(`slug ilike *kamal*: HTTP ${slugLike.status} → ${JSON.stringify(slugLike.data ?? slugLike.body)}`);

// 3) Authors the row may reference.
const authors = await rows("blog_authors", { select: "id,slug,name,designation,is_active,total_posts", order: "slug" });
console.log(`\nblog_authors: HTTP ${authors.status} count=${authors.total}`);
for (const a of authors.data ?? []) console.log(`  ${a.id}  ${a.slug}  "${a.name}" active=${a.is_active} posts=${a.total_posts}`);

// 4) Style parity — the 5 newest published posts, full fields.
const posts = await rows("blog_posts", {
  select: "id,slug,title,excerpt,section,post_type,author_id,featured_image,featured_image_caption,reading_time,word_count,tags,related_exam_slugs,seo_title,seo_description,canonical_url,faqs,table_of_contents,status,published_at,updated_at,is_featured,is_breaking,is_pinned",
  status: "eq.published", order: "published_at.desc", limit: "5",
});
console.log(`\nnewest published posts: HTTP ${posts.status} count=${posts.total}`);
for (const p of posts.data ?? []) {
  console.log("----");
  console.log(`slug=${p.slug}`);
  console.log(`  title(${p.title.length})="${p.title}"`);
  console.log(`  excerpt(${(p.excerpt || "").length})="${(p.excerpt || "").slice(0, 90)}…"`);
  console.log(`  section=${p.section} post_type=${p.post_type} author=${p.author_id} featured_image=${JSON.stringify(p.featured_image)} caption=${JSON.stringify(p.featured_image_caption)}`);
  console.log(`  seo_title(${(p.seo_title || "").length})="${p.seo_title}"`);
  console.log(`  seo_description(${(p.seo_description || "").length})="${p.seo_description}"`);
  console.log(`  canonical=${p.canonical_url} tags=${JSON.stringify(p.tags)} related=${JSON.stringify(p.related_exam_slugs)}`);
  console.log(`  faqs=${(p.faqs || []).length} toc=${(p.table_of_contents || []).length} reading_time=${p.reading_time} word_count=${p.word_count}`);
  console.log(`  published=${p.published_at} updated=${p.updated_at} flags f/b/p=${p.is_featured}/${p.is_breaking}/${p.is_pinned}`);
}
console.log("\nPROBE DONE (read-only; no writes issued)");
