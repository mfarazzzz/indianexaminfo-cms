/** probe-titles.mjs — read-only: list ALL blog_posts slugs/titles/statuses so the
 *  duplicate-title check can be done exactly (the earlier `or=` filter 400'd).
 *  Anonymous bundle creds only. */
const SITE = "https://www.indianexaminfo.com";

async function findCreds() {
  const html = await (await fetch(SITE + "/", { headers: { "user-agent": "Mozilla/5.0 probe" } })).text();
  const chunks = [...html.matchAll(/src="(\/_next\/static\/[^"]+\.js)"/g)].map((m) => m[1]).slice(0, 25);
  for (const c of chunks) {
    const js = await (await fetch(SITE + c)).text();
    const url = /https:\/\/[a-z0-9]+\.supabase\.co/.exec(js)?.[0];
    const key = /eyJ[A-Za-z0-9_-]{40,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+|sb_publishable_[A-Za-z0-9_-]+/.exec(js)?.[0];
    if (url && key) return { url, key };
  }
  throw new Error("no creds");
}
const { url, key } = await findCreds();
const H = { apikey: key, Authorization: `Bearer ${key}` };

const r = await fetch(`${url}/rest/v1/blog_posts?select=slug,title,status,section,post_type,author_id,published_at,created_at&order=created_at.desc`, { headers: H });
const rows = await r.json();
console.log("HTTP", r.status, "rows:", Array.isArray(rows) ? rows.length : JSON.stringify(rows).slice(0, 200));
for (const p of rows) {
  console.log(`- [${p.status}] ${p.section}/${p.slug} | ${p.title} | type=${p.post_type} author=${p.author_id} pub=${p.published_at}`);
}

const wanted = "उत्तर प्रदेश सीएम कमल योजना: ₹20,000 अनुदान और ₹10 लाख बिना ब्याज लोन — आवेदन, ट्रैकिंग और DBT गाइड";
const flat = (s) => s.toLowerCase().replace(/\s+/g, " ").trim();
const dupTitle = rows.filter((p) => flat(p.title) === flat(wanted));
console.log("exact duplicate of planned title:", dupTitle.length);
const near = rows.filter((p) => /kamal|कमल|कर्मशील/i.test(p.title + " " + p.slug));
console.log("near-duplicates (kamal/कमल/कर्मशील in title or slug):", JSON.stringify(near.map((p) => p.slug)));
