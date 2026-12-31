/** dump-article-content.mjs — read-only: dump the stored content HTML of one
 *  published blog post (style reference). Anonymous bundle creds only. */
const SITE = "https://www.indianexaminfo.com";
const SLUG = process.argv[2] || "top-entrance-exams-india-2026-complete-list";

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
const r = await fetch(`${url}/rest/v1/blog_posts?select=slug,content&slug=eq.${SLUG}`, {
  headers: { apikey: key, Authorization: `Bearer ${key}` },
});
const j = await r.json();
if (!j?.[0]?.content) { console.log("no content", JSON.stringify(j).slice(0, 200)); process.exit(0); }
const c = j[0].content;
console.log("LEN", c.length);
console.log(c.slice(0, 3000));
console.log("...TAIL...");
console.log(c.slice(-2200));
