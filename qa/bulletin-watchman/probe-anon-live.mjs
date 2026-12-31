/**
 * probe-anon-live.mjs — read-only live re-count using ONLY the anonymous,
 * browser-visible Supabase credentials that the public site ships in its bundle.
 * GET requests with `Prefer: count=exact`; nothing is ever written.
 * Hygiene session 2026-12-31: reproduces the recorded preflight counts of
 *   supabase/proposed/20261201_evergreen_names_PROPOSAL.sql   (121 rows etc.)
 *   supabase/proposed/20261120_nda_2027_edition_PROPOSAL.sql  (412 editions etc.)
 * and probes the radar tables (RLS may legitimately hide them from anon — an
 * empty array there is NOT proof of an empty table; we report count vs status).
 */
const SITE = "https://www.indianexaminfo.com";

// 1) Recover the public URL + anon key from the deployed bundle (they are public).
async function findCreds() {
  const html = await (await fetch(SITE + "/", { headers: { "user-agent": "Mozilla/5.0 probe" } })).text();
  const chunks = [...html.matchAll(/src="(\/_next\/static\/[^"]+\.js)"/g)].map((m) => m[1]).slice(0, 25);
  for (const c of chunks) {
    const js = await (await fetch(SITE + c)).text();
    const url = /https:\/\/[a-z0-9]+\.supabase\.co/.exec(js)?.[0];
    const key = /eyJ[A-Za-z0-9_-]{40,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+|sb_publishable_[A-Za-z0-9_-]+/.exec(js)?.[0];
    if (url && key) return { url, key, chunk: c };
  }
  // also try the app-layout chunk list from buildManifest if page chunks missed
  throw new Error("anon creds not found in first " + chunks.length + " chunks");
}

const { url, key, chunk } = await findCreds();
console.log(`creds found in chunk ${chunk} (url ${url.replace(/https:\/\/([a-z0-9]{6})[a-z0-9-]*/, "https://$1…")}, key <redacted ${key.length} chars>)`);

const H = { apikey: key, Authorization: `Bearer ${key}` };
async function rows(table, params, { headOnly = false } = {}) {
  const q = new URLSearchParams(params);
  const res = await fetch(`${url}/rest/v1/${table}?${q}`, {
    method: "GET",
    headers: { ...H, Prefer: headOnly ? "count=exact" : "count=exact", Range: headOnly ? "0-0" : "0-9999" },
  });
  const cr = res.headers.get("content-range"); // "<range>/<count>"
  const total = cr ? Number(cr.split("/")[1]) : null;
  if (headOnly) return { status: res.status, total };
  if (res.status !== 200) return { status: res.status, body: (await res.text()).slice(0, 200), total };
  return { status: res.status, data: await res.json(), total };
}

// 2) Evergreen re-count — same filters as the proposal.
const LOSERS = new Set(["cds", "nda", "nta-ugc-net", "rpf-constable-si-recruitment", "upsc-cms-examination-2026"]);
const ex = await rows("exams", { select: "slug,name,pillar,current_edition_id", "order": "slug", limit: "1000" });
console.log(`\nexams: HTTP ${ex.status} total=${ex.total}`);
if (ex.data) {
  const yearRe = /(20[0-9]{2})$/;
  const all = ex.data.filter((r) => !r.slug.startsWith("zz-test") && r.slug !== "upsssc-pet-notification");
  const withYear = all.filter((r) => yearRe.test(r.name));
  const losers = withYear.filter((r) => LOSERS.has(r.slug));
  const inScope = withYear.filter((r) => !LOSERS.has(r.slug));
  // collisions on proposed name within pillar
  const strip = (n) => n.replace(/\s*(20[0-9]{2})\s*$/, "");
  const seen = new Map();
  for (const r of inScope) { const k = r.pillar + "|" + strip(r.name); seen.set(k, (seen.get(k) || 0) + 1); }
  const collisions = [...seen.values()].filter((n) => n > 1).length;
  const noEdition = inScope.filter((r) => !r.current_edition_id).length;
  console.log(`evergreen: rows_with_trailing_year(all real)=${withYear.length} retire_losers=${losers.length} in_scope=${inScope.length} collisions=${collisions} missing_current_edition=${noEdition}`);
  // reassembly: need edition years for inScope
  const edIds = [...new Set(inScope.map((r) => r.current_edition_id).filter(Boolean))];
  const yearById = new Map();
  for (let i = 0; i < edIds.length; i += 500) {
    const chunkIds = edIds.slice(i, i + 500).map((v) => `"${v}"`).join(",");
    const eds = await rows("exam_editions", { select: "id,year", id: `in.(${chunkIds})`, limit: "1000" });
    if (eds.data) for (const e of eds.data) yearById.set(e.id, e.year);
  }
  let mismatch = 0, missing = 0;
  for (const r of inScope) {
    const y = yearById.get(r.current_edition_id);
    if (y === undefined) { missing++; continue; }
    if (strip(r.name) + " " + y !== r.name.trim()) mismatch++;
  }
  console.log(`reassembly: mismatch=${mismatch} edition_row_missing=${missing} (proposal expected 0/0)`);
}

// 3) NDA preflight — whole-table edition stats + the three NDA slugs.
const edHead = await rows("exam_editions", { select: "id" }, { headOnly: true });
console.log(`\nexam_editions total rows: HTTP ${edHead.status} count=${edHead.total}`);
const e2027 = await rows("exam_editions", { select: "exam_id,year,session,edition_label,is_current", year: "eq.2027", limit: "100" });
console.log(`2027 editions: HTTP ${e2027.status} count=${e2027.total}`);
if (e2027.data) for (const e of e2027.data) console.log(`  exam_id=${e.exam_id} year=${e.year} session=${e.session} label="${e.edition_label}" current=${e.is_current}`);
const ndaSlugs = await rows("exams", { select: "id,slug,workflow_status,current_edition_id", slug: "in.(nda,nda-exam,upsc-nda)" });
console.log(`NDA slug rows: HTTP ${ndaSlugs.status}`);
if (ndaSlugs.data) for (const r of ndaSlugs.data) {
  console.log(`  ${r.slug} status=${r.workflow_status} editions:`);
  const eds = await rows("exam_editions", { select: "year,session,edition_label,is_current,status", exam_id: `eq.${r.id}` });
  if (eds.data) for (const e of eds.data) console.log(`    year=${e.year} session=${e.session} label="${e.edition_label}" current=${e.is_current} status=${e.status}`);
}

// 4) Radar tables — anon may be RLS-hidden; report status honestly.
for (const t of ["radar_settings", "radar_sources", "radar_runs"]) {
  const r = await rows(t, { select: "id" }, { headOnly: true });
  const full = r.status === 200 ? await rows(t, { select: "id", limit: "1" }) : null;
  console.log(`radar ${t}: HTTP ${r.status} anon_visible_count=${r.total}${full?.data ? ` sample=${JSON.stringify(full.data).length > 2 ? "rows" : "[]"}` : ""}`);
  if (r.status !== 200 && r.status !== 206 && r.status !== 404) console.log(`  body: ${r.body ?? ""}`);
}
console.log("\nPROBE DONE (read-only; no writes issued)");
