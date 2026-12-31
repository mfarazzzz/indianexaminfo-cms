/** probe-author.mjs — read-only: blog_authors rows (name/designation/slug). */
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
const r = await fetch(`${url}/rest/v1/blog_authors?select=*`, { headers: { apikey: key, Authorization: `Bearer ${key}` } });
const j = await r.json();
console.log("HTTP", r.status);
for (const a of j) console.log(JSON.stringify(a));
