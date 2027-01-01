# PROJECT_CONTEXT.md — single source of truth

Last verified: **2026-12-31** — pass 1 (DB/live) ~11:41 UTC against CMS commit **9a35881** (HEAD, 2
commits ahead of origin/main **4771c09**) and frontend **12a5178**; pass 2 (2026-12-31, this edit) added
the JSON-LD/discovery audits, CI facts, approval ledger, radar v2 + footer/radar label corrections and
the Article.image frontend fix. All DB figures below are the 11:40:53 UTC snapshot `[SQL @2026-12-31]`.
carries an evidence tag: `[commit]`, `[file]`, `[migration]`, `[SQL @time]`, `[MCP]`, or
`owner-stated (no repo evidence)`, or **UNKNOWN**. If evidence was missing, it says so — it is not
guessed. Update this file at the end of every batch (see "How to keep this file current").

---

## A. What the product is, and who is working on it

- **Product**: IndianExamInfo — an Indian exam/vacancy information site. Two sibling apps share one
  Supabase Postgres: `indianexaminfo-cms` (Vite + React 18 admin SPA) and `indianexaminfo-frontend`
  (Next.js 15 App Router public site). `[file: both repo roots]`
- **Owner**: the human who owns the repo, the Supabase project, and the Hostinger deploys. The owner
  is the only one who pushes and the only one whose explicit words authorise a DB migration.
- **Qoder (implementer agent)**: makes code/doc changes, runs read-only checks, commits locally.
  Never pushes, never deploys, never writes the DB without the owner's exact approval. `[file: AGENTS.md]`
- **Reviewer**: a second party who audits the agent's claims against evidence and history. This
  document exists so the reviewer and any fresh agent session do not have to guess or contradict
  each other. `owner-stated (no repo evidence)`

## B. Live systems

- **Public site**: `https://www.indianexaminfo.com` (apex redirects to www, 308)
  `[commit frontend 8dd9ffa]`, `[file: docs/content-drafts/up-rte-admission-2027-28/README.md]`
- **CMS admin**: `https://admincms1.indianexaminfo.com` `[file: docs/design/bulletin-radar-deploy-kit.md §CMS origin]`
- **Supabase project ref**: `cwbhhcqsrbuoybeaondk`; URL `https://cwbhhcqsrbuoybeaondk.supabase.co`
  `[MCP list_edge_functions]`, `[file: deploy-kit]`
- **Deploy path**: Hostinger auto-deploys `main` on push for both repos; a failed build keeps the
  previous version. Frontend: `github.com/mfarazzzz/indianexaminfo-frontend` branch `main`, Hostinger
  Node.js build (Node 22, `npm run build`, output `.next`). The platform **materializes a `.env` file
  into the checkout** (so a dashboard-only env edit has no effect — the `.env` file wins) and writes
  injected files as **hash-prefixed copies** (e.g. `<hash>.next.config.ts`) that can override the
  committed `next.config.ts` and make the tree DIRTY. No `.env` is committed (only `.env.example`);
  required vars `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` via `config/env.ts`.
  `[verified project note — frontend deploy]` `owner-stated for the failed-build-keeps-previous behaviour`.
- **Does a push-to-main run `supabase/migrations/`?** `UNKNOWN from repo evidence — claim
  WITHDRAWN as a stated fact.` The only source is the owner's `AGENTS.md` L16-20 assertion ("Confirmed
  2026-09-27: the Supabase GitHub integration applies supabase/migrations/ to production on push") —
  that integration is a **hosted dashboard setting with no artifact in either repo**. No repo file
  proves it: the CMS/FE `ci.yml` do **not** deploy or migrate (see next bullet), there is no repo
  script calling `supabase db push`, and the standing rule explicitly forbids the agent from running
  one. What IS proven: the three 2026-12-31 article migrations reached the live DB via **MCP
  `apply_migration`** (each `published_at` equals its version timestamp `[SQL @2026-12-31]`). Treat
  "push applies migrations" as an unverified owner assertion; keep proposals in `supabase/proposed/`
  regardless (the rule is safe under either truth).
- **CI (both `.github/workflows/ci.yml`, read 2026-12-31)** — quality gate ONLY, no deploy, no
  migration step. Triggers: `push` + `pull_request` on branches `["**"]`. Both use Node **20**,
  `actions/checkout@v4`, `setup-node@v4` (npm cache), `npm ci`.
  - CMS `[file: .github/workflows/ci.yml]`: Lint → Typecheck (`npm run typecheck`) → Tests
    (`npm run test:coverage`) → upload coverage → Production build (`npm run build`). Test/build run
    with **placeholder** `VITE_SUPABASE_URL=https://placeholder.supabase.co` + placeholder anon key,
    so CI never connects to the real DB.
  - Frontend `[file: .github/workflows/ci.yml]`: Lint → Typecheck (`npx tsc --noEmit`) → Tests
    (`npm run test`). No build step in CI. **Neither workflow deploys or touches Supabase.**
- **Edge functions live right now** `[MCP list_edge_functions @2026-12-31]`:
  ai-fill v17, revalidate-frontend v10, admin-set-temp-password v9, submit-message v4,
  social-candidate v6, social-publish v6, bulletin-radar-collector **v2** (see §F / PART 4a).

## C. STANDING RULES (verbatim; cross-checked against supabase/migrations/README.md and AGENTS.md)

1. **Never push.** The owner pushes (via GitHub Desktop). `[file: AGENTS.md L22]`
2. **Never ask for, read, print or store tokens/keys** (Supabase PAT, service-role, Telegram bot
   token); **never touch `mcp.json`**. `owner-stated` + consistent with AGENTS.md intent.
3. **Migrations and deletions only on the owner's EXACT approval words**, with live preflight counts
   first. Proposals live only in `supabase/proposed/`; only after approval does a file move to
   `supabase/migrations/<version>_name.sql`. Sequence: SHA-256 recheck → preflight SELECT →
   forced-abort proof (`BEGIN … RAISE EXCEPTION … ROLLBACK`) → `apply_migration` → record version →
   mirror file → read back → compare security advisors before/after.
   `[file: supabase/migrations/README.md L8-27]`, `[file: docs/content-drafts/up-rte.../README.md §How it would go live]`
4. **Every created/replaced function REVOKEs EXECUTE FROM PUBLIC, anon**; read-back must show
   `anon_execute=false`; the anon advisor count (3 at the last baseline) must not rise.
   `[file: supabase/migrations/README.md L16-27]` — a bare `REVOKE … FROM PUBLIC` is NOT enough
   (default privileges can re-grant anon).
5. **Never write to the `auth` schema** via SQL; test accounts only through Supabase Auth itself
   (`qa+<purpose>@indianexaminfo.com`), deleted after the proof. **No CLI command that writes the
   remote DB** (`db push`, `migration up/repair`, `db reset --linked`). `[file: AGENTS.md L12-15, L26-32]`
6. **Do not drive the owner's logged-in CMS session or UI**; `.auth/cms.json` is read-only (screens
   / checks). Any write "as the owner" needs explicit approval in the prompt that uses it.
   `[file: AGENTS.md L36-38]`
7. **Do not touch the live PET record or `ai_providers`.** `social_config` stays `kill_switch=true`,
   `dry_run=true` until the owner flips them. Verified live this batch: `kill_switch=true,
   dry_run=true, telegram_daily_cap=20, updated_at=2026-10-28 17:11:23 UTC` `[SQL @2026-12-31]`.
8. **Edge functions: never deploy from hand-transcribed source.** Prepare an owner-run CLI deploy
   with on-disk SHA-256s, expected version change, read-back comparison, 401 + CMS-origin OPTIONS
   probes, and a rollback. `[file: docs/design/bulletin-radar-deploy-kit.md]`
9. **Every AI path must drop facts without a verbatim source quote**; AI open text is labelled
   "AI draft - not from the source". `[commit CMS 7b796d1 "Require AI source quotes and provider fallback"]`,
   `[file: docs/security/batch16-ai-source-rule.md]`
10. **Real repo paths only; quote real output, never memory; state UNKNOWN instead of guessing.**
    `[file: AGENTS.md L24 "one fact, one place; no silent fallbacks"]`
11. **Every migration file header must quote the owner's approval words verbatim and the date.**
    A data/schema migration is not considered approved until its on-disk file (in
    `supabase/migrations/`) opens with a comment block containing the owner's exact approval sentence
    and the date it was given. This closes the gap found in §F (the 2026-12-31 article migrations
    shipped without a quoted approval string, only a commit-subject "(owner-approved)" tag).
    `new rule — added 2026-12-31`
12. **Gate runs must mimic CI.** Node **20** (the version pinned in both `.github/workflows/ci.yml`),
    or Node 26+ run with `--no-experimental-webstorage` — Node 22+ exposes an experimental global
    `localStorage` that shadows jsdom's and breaks the CMS DOM suites (`Cannot read properties of
    undefined (reading 'clear')`). Tests must also run with the `ci.yml` placeholder env
    (`VITE_SUPABASE_URL=https://placeholder.supabase.co`, `VITE_SUPABASE_ANON_KEY=placeholder-anon-key`,
    `VITE_FRONTEND_URL=https://indianexaminfo.com`) because `src/config/env.ts` throws without it.
    On that basis the **CMS full suite is expected 175 files / 2036 passed / 3 skipped** — matched
    exactly `[vitest run @2026-12-31]`, same numbers as `qa/vitest-after-fix-20261231.txt`. A raw
    Node-26 shell run shows ~31 environmental failures instead; classify them as environmental and
    never weaken a gate to silence them. Frontend: `next build` is not a CI step; offline it only
    completes through the CI-only, build-phase-gated `BUILD_DB_DEGRADE=1`.
    `new rule — added 2026-12-31 (owner-approved after the gates evidence pass)`

**Rule-vs-repo conflicts**: none between rules 1-12 and the repo, EXCEPT rule 3/rule 11 vs the three
2026-12-31 article migrations, which were applied without a verbatim approval string on record (see
§F approval ledger). See §F for two **doc-vs-database label conflicts** (footer gov-jobs and the
radar "NOT applied" comment) — both corrected 2026-12-31.

## D. OWNER DECISIONS (cumulative)

| Decision | Evidence / marker |
|---|---|
| Unverified vacancies/exams stay **published** with an honest "Not yet verified" notice | `owner-stated`; consistent with live counts (vac verified 0 of 361 `[SQL @2026-12-31]`) and `VERIFY_MODE=false` `[file: src/config/featureFlags.ts L31]` |
| GA4 id **G-QDLTQVNWPJ** | `owner-stated (no repo evidence)` — GA4 scaffold is consent-gated, default OFF `[commit frontend b47e952]`; the id itself is not committed (lives in env) |
| Contact email **contact@indianexaminfo.com** | `owner-stated (no repo evidence)` this batch |
| Free tiers only | `owner-stated (no repo evidence)` |
| Telegram only, manual approval for 30 days | `[file: docs/social-queue-runbook.md]`; social_config dry_run/kill_switch ON `[SQL @2026-12-31]` |
| Public verification wording "Verified by IndianExamInfo editorial team · <date>" | `owner-stated`; verify gate applied `[migration 20261022031508 exam_verify_publish_gate]` `[commit CMS a765fbf]` |
| Retire + footer URLs applied | retire duplicate exams `[migration 20261106090649]` APPLIED; footer gov-jobs URLs `[migration 20261108051517]` **APPLIED** — see conflict §F |
| Intern role stays unapplied until an intern exists | proposal only `[file: supabase/proposed/20261201_content_intern_scope_PROPOSAL.sql]` `[commit CMS ed0f2ae, 4b3afe7]`; NOT in schema_migrations |
| Batch 8 commits stay | `[commit frontend f5506e5 "batch 8"]`; `owner-stated` |
| staging-distDir swap + page-route build degrade **cancelled** | `owner-stated (no repo evidence this batch)` |
| Sitemap load marker **not approved** | `owner-stated`; sitemap view applied instead `[migration 20261028165448 sitemap_content_types_view]` |
| **R2.5 frozen** | one-Save editor proposal never built `[commit CMS 84ba560 "R2.5 save_exam_page RPC proposal … (NOT built)"]`; proposal still in `supabase/proposed/20261024_save_exam_page_PROPOSAL.sql` |
| Gemini grounding not usable (not free on Gemini 3+; terms forbid automated link collection) | `owner-stated`; radar leads-only policy `[commit CMS a3ce45b, 37244a2]` |
| Aggregator RSS (SarkariResult, Free Job Alert) stay OFF; aggregators are leads only | `[commit CMS 6ebc517 "aggregator rows stay OFF", 37244a2]`; radar enabled_sources=0 `[SQL @2026-12-31]` |
| Bulletin = web-monitoring "watchman" (official RSS + owner-lead intake, no broad-search automation) | `[file: docs/design/bulletin-radar.md, bulletin-watchman-evaluation.md]` |
| Unverified vacancies have no official links yet | `[SQL @2026-12-31]` vac_with_official=0 |

## E. Per-area status map

Legend: **shipped** = merged & live; **partial** = built, gated/not fully applied; **frozen/cancelled**;
**proposed** = file in `supabase/proposed/`, not applied; **UNKNOWN** = not verified this batch.

### 1. Frontend UI/UX (repo `indianexaminfo-frontend`)
- Home/nav/header/footer: unify canonical header+footer links `[commit 0217a0c]`; on-demand nav trees
  `[e5aa79a]`; shrink initial payloads `[d6872ff]`; nav mega-redesign spec `[file: .kiro/specs/mega-navigation]` — **shipped**.
- Perf (CLS/LCP/fonts): self-hosted subset Inter `[0679898]`; font-display CLS fix 0.179→~0 `[cb30244]`;
  preload serif LCP face `[32519b5]`; deadline-strip CLS reserve `[1071756]` — **shipped**.
- Mobile/a11y/contrast/tap: 44px hit areas `[da840b4, ae8e403, 87526ee]`; 2 contrast fixes on top-20
  vacancy pages `[58d7217]` — **shipped**.
- SEO/canonical/sitemap/JSON-LD: no route inherits home canonical `[00f5855]`; brand suffix once `[44f85b1]`;
  sitemap asks DB with fallback `[b3a5390]`; static fallback if Supabase unreadable `[e687963]`; drop
  retired rich-result types `[6c3f266]`; retire dup exam pages 308 `[1ecdb2a, 27a5e7c]` — **shipped**.
- MoreVacancies / orphans: crawlable "More vacancies" `[ebf22bd]`; orphans 149 → **2** `[b2734ed, 6b8abcc]` —
  **partial** (2 orphans remain, see §G).

### 2. CMS UI/UX (repo `indianexaminfo-cms`)
- Editors: exam editor UX refactor `[5768ce3]`; modules editable `[619bc30]`; completeness panel
  "What readers will see" `[73713a1]`; quick-info LIVE `[4422847]`.
- Stale-write protection + draft recovery: reject stale exam/module saves `[54b78b0]`; extend guards
  to four editors `[add2523]`; browser draft backup `[0369f92]`; R2.5 groundwork dirty-registry/draft
  backup/conflict-map `[f63d467]` — **shipped** (guards) / groundwork **partial**.
- **R2.5 one-Save editor = FROZEN** `[84ba560 (NOT built)]`.
- Error ids / reader reports: report-an-error + submit-message CORS fix `[8092ce3 — needs owner
  redeploy; status UNKNOWN whether redeployed]`.
- Article-creation bug fix: unlinked article save (NULL into NOT NULL pillar/exam_entity_name) fixed by
  `[commit 02deb62]` + regression test `src/services/unifiedContentService.createArticle.test.ts`.
  `git branch -r --contains 02deb62` → **present in origin/main** `[git @2026-12-31]` (so a main-deploy
  pipeline would include it). Whether the **live** CMS build was cut from it: **UNKNOWN from here** —
  `admincms1.indianexaminfo.com` did not resolve on this workstation. Verifiable method (public, no
  token): the CMS build stamps the commit into `<meta name="build">` (`<sha> <sync> <iso-time>`, via
  the Vite `build-stamp` plugin / `src/config/buildStamp.ts`) — view-source the live admin and check that
  sha is `02deb62` or a descendant.

### 3. RBAC & security
- Roles/permissions: RBAC permission slugs, `current_user_has_permission()`. Staff-read RLS applied:
  pages `[migration 20261022084512]`, exams `[migration 20261022185921]`, exam_editions `[d3efde8 / 20261012142358]`.
- Trigger-function EXECUTE revoke `[migration 20261029030406 revoke_trigger_fn_execute]` `[commit 74c5805]` — **shipped**.
- **Intern role — NOT applied** (proposal only) `[file: supabase/proposed/20261201_content_intern_scope_PROPOSAL.sql]`.
- **Audit trail — NOT applied** (proposal + trigger) `[commit 8cbe099]`, `[file: supabase/proposed/20261128_audit_trail_PROPOSAL.sql, au1_audit_triggers.sql]`.
- CSP: report-only behind default-off flag `[frontend 2f40d02]`; inventory `[frontend 11afc80]` — **partial** (not enforced).
- Dependency audits: `[commit CMS 37442e7, frontend 3f01ca9 "zero-vulnerability … verification", 335b782, 75241ff]` — **shipped** (as of those dates; current advisories **UNKNOWN**).

### 4. AI
- ai-fill version line: v8→v9 compact NOTICE_EXTRACT + 2500 cap `[17f158d]`, v10 low-yield fallback
  `[5514350]`, v12 retry logs cause `[4430832]`; **deployed now v17** `[MCP]`.
- Source-quote rule + provider fallback `[7b796d1]`; client-bytes parity `[1044652]`.
- Multi-provider panel + `ai_providers` (openai add) `[file: supabase/proposed/s2_12_ai_providers_add_openai.sql]` —
  **proposed**; live `ai_providers` must not be touched (§C rule 7).

### 5. Verification system
- `exams.is_verified` + publish gate trigger `[migration 20261022031508]` `[commit a765fbf]`;
  per-exam stamp "Verify this exam" `[10e1acd]`; needs-verification triage page `[79156c7]`;
  verify control in editor header `[13d4ac9]`; verify-mode design `[fe958f3]`.
- VERIFY_MODE panel **default OFF** `[file: src/config/featureFlags.ts L31]` — **partial**.
- Public wording "Verified by IndianExamInfo editorial team · <date>" — `owner-stated` (§D).

### 6. Social queue (Telegram only)
- Schema applied `[migration 20261028171123 social_queue — 5 tables, 9 policies, kill_switch/dry_run true]`
  `[file: featureFlags.ts L6-7]`; functions social-candidate/social-publish **v6** `[MCP]`, fail-closed
  `[36c8aa6]`, deploy evidence `[7377b33]`. **SOCIAL_QUEUE=true** but nothing sends while kill_switch/dry_run ON
  `[SQL @2026-12-31]` — **shipped, held closed**.

### 7. Bulletin — two distinct things
- **Public /bulletins feature** (`content_posts` based): editorial workflow `[dd0907c]`; authored date
  shown `[frontend 0af7158]`; D-P1 exam-update columns `[migration 20261013125113]`. **shipped**.
- **Bulletin Radar "watchman"** (collector/inbox/leads/baseline/importer/sources): guarded schema applied
  `[migration 20261129070407 bulletin_radar]` + anon revoke `[migration 20261129093630]`; collector Edge
  **deployed v2** `[MCP]`; **RADAR_LIVE=false** `[file: src/config/featureFlags.ts RADAR_LIVE]`; **OFF**: enabled_sources=0,
  runs=0, items=0, snapshots=0, collection_enabled=false, dry_run=true `[SQL @2026-12-31]`. Why OFF:
  owner has not approved a dry run / RADAR_LIVE flip; aggregators are leads-only (§D).

### 8. Content work
- Published blog articles (all live, `status='published'`) `[SQL @2026-12-31]`:
  up-cm-kamal-yojana `[migration 20261231073532]`, up-rte-admission-2027-28 `[20261231090123]`,
  samavesh-portal `[20261231090212]`. Draft packages `[file: docs/content-drafts/*]`, QA reports
  ALL CHECKS PASSED `[file: qa/article-*/check-report.txt]`.
- Featured images: all three have `featured_image=NULL` `[SQL @2026-12-31]`; worklist `[commit CMS d9793e8]`
  — **to-do: 12 real featured images with alt text.**
- **JSON-LD audit 2026-12-31 (live, 3 URLs)** `[HTTP GET]`: each article renders **5 JSON-LD blocks**,
  no duplicate @type — site-wide **Organization** + **WebSite** (`app/layout.tsx` L174-175),
  article-specific **Article** + **FAQPage** (`blog/[section]/[slug]/page.tsx` L88-89) +
  **BreadcrumbList** (`components/layout/Breadcrumb.tsx` L35). Checks all PASS: one H1; title
  79/76/77 ch; meta 163/167/153 ch; self-canonical correct; datePublished==dateModified (publish time);
  not-official-site disclaimer + visible "Last reviewed:" date present; **FAQPage 8/8 questions exact-match
  the visible FAQ text on all three** (parity by construction via `meaningfulFaqs`). One real defect:
  **`Article.image` was empty** (featured_image NULL → `image: undefined`). **Fixed in CODE** — frontend
  commit adds a `/api/og?…&type=blog` fallback when no featured image, with a test
  (`lib/seo/structured-data.test.ts`; tsc clean, 30/30 tests pass). The real featured images remain an
  owner data to-do (do NOT invent image URLs).
- **Discovery audit 2026-12-31** `[HTTP GET]`: all 3 are in `/sitemap.xml` with correct full URLs; each
  is linked from its section listing (`/blog/career-guidance` shows CM-KAMAL + SAMAVESH; `/blog/scholarship`
  shows UP-RTE); the main `/blog` hub showed CM-KAMAL + UP-RTE (not SAMAVESH — hub lists a recent subset),
  but every article still has ≥1 inbound link, so none is an orphan. No ISR-timing bug — all present in
  the live sitemap.
- **Approval-record gap (2026-12-31)**: the 3 article rows are live and `published`, and each
  `published_at` equals its migration version timestamp (07:35:32=20261231073532, 09:01:23=20261231090123,
  09:02:12=20261231090212) `[SQL @2026-12-31]` — proof they were applied via MCP. Pre-publish checks are
  recorded (`qa/article-*/check-report.txt` ALL CHECKS PASSED; `docs/content-drafts/up-rte.../README.md`
  live preflight) and all 3 live URLs return 200 with correct self-canonical + **5 JSON-LD blocks**
  (Organization, WebSite, Article, FAQPage, BreadcrumbList)
  `[HTTP GET @2026-12-31]`. **But no repo file quotes the owner's actual approval words** — the only
  on-record approval is the commit-subject tag "(owner-approved)" `[commits b3160ce, 9a35881]`. Per §C
  rule 3 the exact approval string should be on record; it is **MISSING** in the repo. (Reviewer was
  not shown 9a35881/f26755b before this task; they are 2 unpushed commits, not yet reviewed by owner push.)

### 9. Data state (live, read-only, `[SQL @2026-12-31 11:40:53 UTC]`)
- exams: total **404**, published **397**, verified **5**, with official link **401**.
- sarkari_naukri (vacancies): total **361**, `workflow_status='published'` **361** (300 completed /
  56 result-declared / 5 application-open), verified **0**, official_notification_url **0**.
- blog_posts: total **15**, published **15**. content_posts: total **141**, published **139**.
- zz-test exams (slug LIKE 'zz-test%'): **5** — the "REMOVE TEST PAGES" target.

**Open items / owner to-dos per area** are collected in §F (parked owner tasks).

## F. Applied vs proposed-not-applied

### Applied (in `supabase_migrations.schema_migrations`, most recent 15 `[SQL @2026-12-31]`)
20261231090212 article_samavesh_portal · 20261231090123 article_up_rte_admission_2027_28 ·
20261231073532 article_up_cm_kamal · 20261129093630 bulletin_radar_anon_revoke ·
20261129070407 bulletin_radar · 20261108051517 footer_gov_jobs_urls ·
20261106090649 retire_duplicate_exams_carry_over_and_archive · 20261029030406 revoke_trigger_fn_execute ·
20261028171123 social_queue · 20261028165448 sitemap_content_types_view · 20261028145655 advisors_safe ·
20261022185921 exams_staff_read_rbac · 20261022084512 pages_staff_read ·
20261022031508 exam_verify_publish_gate · 20261020092758 enable_rls_faq_cleanup_backups.
(Full history is in `supabase/migrations/` — ~197 files.)

### Doc-vs-database CONFLICTS (report; label/comment fixes only, no data change)
1. **footer_gov_jobs_urls** — commit **1d009db** subject labels it "NOT APPLIED", but migration
   **20261108051517 footer_gov_jobs_urls is present in `schema_migrations` (APPLIED)** `[SQL @2026-12-31]`.
   A commit message cannot change DB history; the label is stale. Resolution: **accept as APPLIED**,
   do not re-apply. (Commit message left as-is — history is immutable; this note is the correction.)
2. **bulletin_radar** — the `featureFlags.ts` RADAR_LIVE comment said "Live radar tables … are not
   approved/applied yet", yet **20261129070407 bulletin_radar is APPLIED** (radar_* tables + 20 sources
   exist) `[SQL @2026-12-31]`. **Fixed 2026-12-31**: the comment now states the schema is applied and the
   collector is deployed v2 while all controls remain OFF. No behaviour change (`RADAR_LIVE` stays false).

### Approval ledger — every DB write applied (schema_migrations order) `[SQL @2026-12-31]`
`who approved` = owner unless noted. `approval words on record` = where the verbatim owner approval is
stored in the repo (rule 11 requires this; historical rows mostly lack it).

| Migration version | What it did | Who approved | Approval words recorded where |
|---|---|---|---|
| 20261231090212 article_samavesh_portal | insert 1 published blog_post (SAMAVESH) | owner (claimed) | **owner confirmation pending** — only commit-subject "(owner-approved)" `[9a35881]`; file header has none |
| 20261231090123 article_up_rte_admission_2027_28 | insert 1 published blog_post (UP RTE) | owner (claimed) | **owner confirmation pending** — only commit-subject "(owner-approved)" `[9a35881]`; file header has none |
| 20261231073532 article_up_cm_kamal | insert 1 published blog_post (CM-KAMAL) | owner | quoted in owner's task message: "I approve inserting and publishing exactly ONE article row for the UP CM-KAMAL Yojana article, through a guarded, idempotent data migration…" — **but not yet in the file header** (backfill under rule 11) |
| 20261129093630 bulletin_radar_anon_revoke | REVOKE anon EXECUTE on radar RPCs | owner | `[commit b08fb55]`; words not quoted in header |
| 20261129070407 bulletin_radar | create radar_* schema (guarded) | owner | `[commit c8082c3 "record applied bulletin radar migration"]`; header lacks verbatim words |
| 20261108051517 footer_gov_jobs_urls | footer Gov Jobs URLs | owner | commit 1d009db mislabels "NOT APPLIED" (see conflict 1) |
| 20261106090649 retire_duplicate_exams_carry_over_and_archive | retire dup exams | owner | `[commits]`; header not checked this batch |
| 20261029030406 revoke_trigger_fn_execute | REVOKE EXECUTE on trigger fns | owner | `[commit 74c5805 batch 5 Q]` |
| 20261028171123 social_queue | 5 social tables + policies | owner | `[commit e14fb44 / featureFlags L6-7]` |
| 20261028165448 sitemap_content_types_view | security_invoker sitemap view | owner | `[commit d1c1db1 lineage]` |
| 20261028145655 advisors_safe | security/perf advisor fixes | owner | applied via MCP |
| 20261022185921 exams_staff_read_rbac | exams staff-read RLS | owner | `[commit e706f5d "owner-approved"]` |
| 20261022084512 pages_staff_read | pages staff-read RLS | owner | `[commit 54c839c "owner-approved 22 Oct"]` |
| 20261022031508 exam_verify_publish_gate | verify columns gated on publish_exam | owner | `[commit a765fbf "owner-approved"]` |
| 20261020092758 enable_rls_faq_cleanup_backups | RLS on backup tables | owner | `[commit de5fb35]` |

Older applied migrations (~180 more in `supabase/migrations/`) are **not individually audited for an
approval-string header here**; per rule 11 they are **UNKNOWN** until each header is checked. The
three 2026-12-31 article migrations are the confirmed rule-11 gap.

**CM-KAMAL approval (quoted, from the owner's task message):**
> "I approve inserting and publishing exactly ONE article row for the UP CM-KAMAL Yojana article,
> through a guarded, idempotent data migration…"

**UP RTE / SAMAVESH approval:** **owner confirmation pending** — no repo file and no task message
in this session quotes the owner's approval words for these two; the only marker is the
"(owner-approved)" commit-subject tag. Owner must state where/when they were approved.


### Proposed, NOT applied (`supabase/proposed/` — 49 files; SHA-256 first 16 hex `[file hash @2027-01-01]`)
Owner-relevant pending proposals:
- `20261201_content_intern_scope_PROPOSAL.sql` `7F8A8745BF9F4125` (+ `_PROBE.sql` `F2964CECF7208C61`) — intern role
- `20261128_audit_trail_PROPOSAL.sql` `59C96AA4EFD5E659` (+ `au1_audit_triggers.sql` `5F8DC4DBE9021C0F`) — audit trail
- `20261108_nda_dates_PROPOSAL.sql` `7E085FB34C11DCF7` — **APPLY NDA DATES**
- `20261120_nda_2027_edition_PROPOSAL.sql` `9BB03DCBD25EA95B` — NDA 2027 holder edition
- `20261201_evergreen_names_PROPOSAL.sql` `AC8C69F3A82986B1` (+ `evergreen_names_DRYRUN.sql` `365A2E3ECB64A5F4`) — **APPLY EVERGREEN** (121 rows).
  Hash moved on 2027-01-01 (`678F5625933CF2B0` → this): STEP B0 adds a real backup table
  `evergreen_names_backup_20261201` and the rollback now restores stored before-images
  instead of re-deriving the year from `exam_editions.year`. Still NOT applied.
- `20270101_seo_title_year_mismatch_PROPOSAL.sql` `B6ED58B4120798B9` — **APPLY SEO TITLE FIXES**
  (5 published rows whose stored `seo_title` advertises a year that is not the current edition
  year; 0 overlap with the evergreen population, preflight + guard + forced-abort proof inside).
  Pinned in CI by `src/lib/exams/seoTitleYearProposal.test.ts`, so editing the SQL moves the
  hash and fails the test rather than drifting silently.
- `20261124_footer_resources_PROPOSAL.sql` `B81B7C3EA61FC4C8` — **APPLY FOOTER RESOURCES**
- `remove_test_exam_pages.sql` `A263FED1EED51C4E` — **REMOVE TEST PAGES** (5 zz-test exams).
  Hash moved on 2027-01-01 (`743E11FF7E817711` → this): a refreshed read-only preflight block was
  appended (counts re-measured, FK blast radius, archive alternative). The DELETE itself is unchanged.
- `20261231_radar_upsc_feed_PROPOSAL.sql` `4B149EE038AEF854` — UPSC RSS (leads; nothing enabled)
- `20261231_article_samavesh_portal.sql` `1C122E9D236BFAFE` (+ `.abort-proof.sql`) — **already applied**
  as 20261231090212; the proposed copy is the retained lineage, harmless.
(The remaining ~39 are earlier superseded/foundation proposals; full list via
`Get-ChildItem supabase/proposed`.)

### Parked owner tasks (with repo evidence)
- One real vacancy via Quick add then Save + Verify — **owner action** (UI), evidence of capability
  `[commit CMS d55f24f Quick add, 79156c7 triage]`.
- Real notice `.txt` files in `qa/fixtures/notices/` — **owner to supply**.
- NDA dates → **APPLY NDA DATES** `[proposed 20261108_nda_dates]`.
- Top-20 vacancy dates + official links — **owner** (currently 0 official links `[SQL @2026-12-31]`).
- **APPLY EVERGREEN** (121 rows) `[proposed 20261201_evergreen_names]`.
- NDA 2027 holder edition `[proposed 20261120_nda_2027_edition]`.
- 12 real featured images with alt text `[commit CMS d9793e8 worklist]`.
- **REMOVE TEST PAGES** (5 zz-test exams) `[proposed remove_test_exam_pages.sql]`.
- Search Console import `[commit CMS d2016eb guard/confirm imports]` — owner to run.

### Owner approval words (exact strings expected; none to be said without the owner saying them)
`APPLY FOOTER RESOURCES`, `APPLY NDA DATES`, `APPLY EVERGREEN`, `REMOVE TEST PAGES`, `R2.5 APPROVED`,
`APPLY SEO TITLE FIXES`.
`APPLY INTERN ROLE` is **NOT to be said yet** (no intern exists; §D). Cross-check: R2.5 proposal is
still `NOT built` `[84ba560]`, so `R2.5 APPROVED` would unfreeze a frozen decision — confirm with owner.

## G. Known gaps & risks (from the last live checks)
- **Mobile LCP ≈ 3 s (lab)** — frontend `[file: docs/status … batch 13/17 notes, e981077 Lighthouse baseline]`;
  exact current number **UNKNOWN** (not re-run this batch).
- **2 orphans** remain after the MoreVacancies fix `[frontend 6b8abcc]`.
- **CMS audit findings**: three parallel content systems (`entity`/ELMS abandoned to
  `supabase/_archive/elms-abandoned/` `[file: supabase/migrations/README.md §Archived stale lineage]`);
  `entity` holds ~3 rows, siblings empty — decision still open.
- **Hostinger CSP duplicate/odd headers** — `owner-stated`; not verifiable from repo (edge/proxy layer).
- **submit-message CORS fix may need an owner redeploy** `[8092ce3 says "not applied/pushed"]`;
  live submit-message is **v4** `[MCP]` — whether it carries the fix is **UNKNOWN**.

## H. How to start a session (exact first reading order)
1. `AGENTS.md` (repo root) — binding standing rules.
2. **This file** `docs/PROJECT_CONTEXT.md` — history, decisions, status map, conflicts.
3. The open task prompt from the owner.
4. Area-specific: `docs/design/<feature>.md`, `docs/security/*`, `docs/status/*` as needed.
5. For any DB claim: re-run a read-only SELECT and quote it with a timestamp — never trust the
   numbers in §E/§F as live beyond their stated time.

## How to keep this file current
At the end of **every batch**, update: the header date/commit; §B edge-function versions (`list_edge_functions`);
§E area rows with new commit hashes; §F applied/proposed lists (re-hash proposed files, re-query
`schema_migrations`); and any newly found conflict. One fact, one place. If you cannot verify a
claim, mark it **UNKNOWN** rather than deleting or guessing.
