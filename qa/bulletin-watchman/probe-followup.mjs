/** follow-up to probe-anon-live.mjs — the two exact comparisons (read-only GETs). */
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
const get = async (t, q) => {
  const r = await fetch(`${url}/rest/v1/${t}?${q}`, { headers: { ...H, Prefer: "count=exact", Range: "0-9999" } });
  return { status: r.status, total: r.headers.get("content-range")?.split("/")[1], data: r.status < 300 ? await r.json() : null };
};

// A) 121 vs 123: in-scope trailing-year rows split by stored seo_title (anon-visible only).
const LOSERS = new Set(["cds", "nda", "nta-ugc-net", "rpf-constable-si-recruitment", "upsc-cms-examination-2026"]);
const ex = await get("exams", "select=slug,name,seo_title&order=slug&limit=1000");
const yr = ex.data.filter((r) => /(20[0-9]{2})$/.test(r.name) && !r.slug.startsWith("zz-test") && r.slug !== "upsssc-pet-notification" && !LOSERS.has(r.slug));
const pinned = yr.filter((r) => (r.seo_title ?? "").trim() !== "");
const unpinned = yr.filter((r) => (r.seo_title ?? "").trim() === "");
console.log(`in_scope=${yr.length} with_seo_title=${pinned.length} without_seo_title=${unpinned.length} -> [${unpinned.map((r) => r.slug).join(", ")}]`);

// B) which four exams hold the 2027 editions?
const e27 = await get("exam_editions", "select=exam_id&id=not.is.null&year=eq.2027");
const ids = [...new Set(e27.data.map((e) => e.exam_id))].join(",");
const who = await get("exams", `select=slug,name&id=in.(${ids})`);
console.log(`2027 edition owners: ${who.data.map((w) => w.slug).join(", ")}`);

// C) NDA holder check: does nda-exam have a 2027 edition row yet?
const nda = await get("exams", "select=id,slug&slug=eq.nda-exam");
const eds = await get("exam_editions", `select=year,edition_label,is_current&exam_id=eq.${nda.data[0].id}&order=year`);
console.log(`nda-exam editions: ${eds.data.map((e) => `${e.year}/${e.edition_label}/current=${e.is_current}`).join("  ")}`);
