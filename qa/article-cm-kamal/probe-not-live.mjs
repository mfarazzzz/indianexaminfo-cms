/** probe-not-live.mjs — read-only: confirm the draft is NOT live yet: URL 404,
 *  no sitemap entry, no duplicate title in listings. */
const SITE = "https://www.indianexaminfo.com";
const URL_ART = `${SITE}/blog/career-guidance/up-cm-kamal-yojana`;

const r = await fetch(URL_ART, { headers: { "user-agent": "Mozilla/5.0 probe" }, redirect: "manual" });
console.log("article URL status:", r.status, "(expect 404 until published)");

const sm = await (await fetch(`${SITE}/sitemap.xml`, { headers: { "user-agent": "Mozilla/5.0 probe" } })).text();
console.log("sitemap contains 'kamal':", /kamal/i.test(sm));
console.log("sitemap url count:", (sm.match(/<loc>/g) || []).length);
