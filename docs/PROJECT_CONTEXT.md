# PROJECT_CONTEXT.md — single source of truth

Last verified: **2027-01-01** — batch 23 close-out (editor modes phase 2 steps 0 + 1b built; items
1–7 of the batch 23 prompt reported). The **owner** swept both working trees into one commit each and
pushed: CMS **7da9fc3** ("fix", 2027-01-01 18:30:41 +0530, 41 files) and frontend **cfdf106** ("fix",
18:31:01 +0530, 18 files) `[git @2027-01-01]`. Both repos are now clean and **0 commits ahead of
origin/main** — nothing is left for the agent to push. Live build stamps measured the same evening:
CMS `7da9fc3 dirty 2027-01-01T13:02:43Z` (**deployed**, at `admincms.indianexaminfo.com`) vs frontend
`cfa45e0 dirty 2027-01-01T11:26:57Z` (**not yet redeployed** — the `/sarkari-naukri` phantom-year
guard from cfdf106 is therefore committed, pushed and *not* live; `/sarkari-naukri/defence/nda-exam-2027`
still answers 200 with a self-referencing canonical while `/admission/university-entrance/cucet-chandigarh-2027`
already 308s). Previous pass 3 (editor workability audit, read-only) ran against CMS **33eed90** (13
commits ahead of origin/main **4771c09**) and frontend **cfa45e0** (2 ahead of **74bae7c**). New DB
figures are `[SQL @2027-01-01]`: exams 405 (398 published), editions 413 (403×2026, 5×2027),
vacancies 361, content_posts 141, blog_posts 15.
Earlier passes: pass 1 (DB/live) 2026-12-31 ~11:41 UTC against CMS **9a35881**; pass 2 (2026-12-31)
added the JSON-LD/discovery audits, CI facts, approval ledger, radar v2 + footer/radar label
corrections and the Article.image frontend fix. Older §E/§F figures keep their own `[SQL @time]` tag
and are stale where pass 3 did not re-measure them.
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
- **CMS admin**: `https://admincms.indianexaminfo.com` — measured 2027-01-01, the only admin name that
  resolves; `admincms1.indianexaminfo.com` (still written in `src/config/site.ts`, in the edge-function
  `ALLOWED_ORIGINS` examples and in older docs) is **NXDOMAIN** `[DNS 8.8.8.8 @2027-01-01]`. Because the
  functions fail closed on that allow-list, AI Fill / social-publish / revalidate-frontend are CORS-blocked
  from the live host — `OPTIONS` preflight evidence and the two owner options are recorded once, in
  `[file: docs/DEPLOYMENT_GUIDE.md §Which host is canonical]`.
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
  pipeline would include it). **ANSWERED 2027-01-01:** the live admin serves `<meta name="build" content="7da9fc3
  dirty 2027-01-01T13:02:43Z">` `[curl @2027-01-01]` and `git merge-base --is-ancestor 02deb62 HEAD` passes,
  so the deployed CMS does carry the fix. The method that settled it (public, no
  token): the CMS build stamps the commit into `<meta name="build">` (`<sha> <sync> <iso-time>`, via
  the Vite `build-stamp` plugin / `src/config/buildStamp.ts`).
- **Editor workability audit (batch 22, 2027-01-01)** — every editor enumerated and graded
  PASS/CODE/UNTESTED/MISSING, not by reading alone:
  `[file: docs/status/batch22-editor-workability-matrix.md]` (31 editors × 8 capabilities),
  `[file: qa/EDITOR_SMOKE_CHECKLIST.md]` (12 timed owner checks),
  `[file: docs/design/editor-modes.md]` (the three-mode toggle design; **design only, not built** at
  batch 22 — the owner had not yet said `BUILD EDITOR MODES`; steps 0 + 1b were built in batch 23, see
  the next bullet). Three silent breaks found and fixed, one test each,
  all local/unpushed: `[commit e8347e0]` the resource library offered kinds the CHECK rejects
  (`examResourcesService.kindConstraint.test.ts`, 7 tests); `[commit 394e233]` saving a menu deleted it
  instead of updating it (`menuService.saveOrder.test.ts`, 6); `[commit 33eed90]` the legacy `/exams`
  create path always failed because its default pillar violated `exams_pillar_entity_type_valid`
  (`examPillarConstraint.test.ts`, 12). Report-only findings R-1…R-6 in the matrix — R-1 (publish gated
  on INSERT but not UPDATE) has a trigger proposal, not a policy, because RLS cannot see the old row.
- **Editor modes phase 2, steps 0 + 1b BUILT (batch 23, 2027-01-01)** — the owner's word
  `BUILD EDITOR MODES` was said for these two steps only. Step 0: the article editor's payload moved
  into one builder `[file: src/pages/unified-content/contentPayload.ts]` (byte-for-byte the old inline
  object, proven against `git show HEAD:` and pinned by `contentPayload.test.ts`, 11 tests), plus the
  mode vocabulary / per-user storage `[file: src/components/editor/mode/editorMode.ts]` (23 tests),
  `EditorModeContext.tsx` (13) and `ModeSwitch.tsx` (14). Step 1b added the three missing affordances
  to `/content/:id` — stale-write guard (`updateUnifiedContent(id, input, expectedUpdatedAt)`),
  required-field gate (`src/lib/editor/contentRules.ts`, 24 tests) and draft recovery — 16 page tests
  in `UnifiedContentEditorPage.safety.test.tsx` and 3 service tests. **Detailed mode only**; Guided and
  Advanced are not started, R2.5 stays frozen, no DB change. Full state, scope notes and the owner's
  guard ruling: `[file: docs/design/editor-modes.md §6.4, §9.1]`. Gates: CMS tsc clean, eslint 0 errors,
  vitest **186 files / 2178 passed / 3 skipped** (baseline 175/2036/3), `vite build` ok; frontend tsc
  clean, eslint 0 errors, vitest **88 files / 980 passed** `[runs @2027-01-01]`.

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
  shown `[frontend 0af7158]`; D-P1 exam-update columns `[migration 20261013125113]`. **shipped** — but
  `[SQL @2027-01-01]` shows **0 rows** carrying a `bulletin` block in `content_type_data` (a bulletin is
  stored as `content_type='news'`; the enum has no `bulletin` label), i.e. proven by tests, never used
  against the real schema.
- **`/bulletin` work queue — NO STORAGE (finding R-6, batch 22)**: `src/services/bulletinService.ts`
  reads/writes `bulletin_signals` + `bulletin_editor_state`; neither table exists in the live DB
  `[SQL @2027-01-01]` and no file in `supabase/migrations/` mentions them — they are only
  `supabase/proposed/bulletin_rules_and_signals.sql` + `bulletin_editor_state.sql`. Reads degrade to
  `schemaPending` by design; `saveBulletinEditorState` throws. `BulletinPage.test.tsx` mocks the whole
  service, so the suite cannot catch this. **V29 was downgraded done → partial** for this reason.
- **Bulletin Radar "watchman"** (collector/inbox/leads/baseline/importer/sources): guarded schema applied
  `[migration 20261129070407 bulletin_radar]` + anon revoke `[migration 20261129093630]`; collector Edge
  **deployed v2** `[MCP]`; **RADAR_LIVE=false** `[file: src/config/featureFlags.ts RADAR_LIVE]`; **OFF**: enabled_sources=0,
  runs=0, items=0, snapshots=0, collection_enabled=false, dry_run=true `[SQL @2027-01-01, re-measured:
  20 sources / 0 enabled / 0 items / 0 runs / false-true-false]`. Why OFF:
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

### 9. Data state (live, read-only; **re-measured `[SQL @2027-01-01]`**, previous `[SQL @2026-12-31 11:40:53 UTC]`)
- exams: total **405** (was 404), published **398** (was 397), verified **5 — and all 5 are `zz-test-*`**,
  so **0 real records are verified**. The +1 is the CUCET 2027 row (see §F conflict 3).
- exam_editions: total **413**; `year=2026` **403**, `year=2027` **5** (the reviewer's "400 / 4" is wrong).
- sarkari_naukri (vacancies): total **361**, `workflow_status='published'` **361** (300 completed /
  56 result-declared / **5 application-open** — and those 5 carry **no dates and no links at all**),
  verified **0**, official_notification_url **0**, application_url **0**, notification/start/end date **0**.
- Thin content: published exams with `<3` FAQs **370 of 398**; published editions with `<2` important
  dates **312**.
- blog_posts: total **15**, published **15**, published **without** a featured image **15**.
  content_posts: total **141**, published **139**, `content_type='notification'` 23, bulletin blocks **0**;
  `exam_id` set on **29** rows, `related_exam_slugs` non-empty on **12**; `title_hindi` non-empty **100**,
  `content_hindi` non-empty **0**.
- Lookup tables: `regions` **37** (1 national / 28 state / 8 UT), `categories` **56**, `media` **0**,
  `conducting_body` **0**, `audit_log` **0**, `entity` **3**, `pages` **6**, `menu_items` **168**,
  `blog_authors` **5**, `exam_resources` **2** (both the closed kind `previous-paper`),
  `cms_education_news` **100** (no routed editor).
- Roles: **7** (ad-manager, admin, content-intern, editor, super-admin, viewer, writer); `user_profiles`
  **3** rows across **2** roles; **content-intern users 0**.
- zz-test exams (slug LIKE 'zz-test%'): **5** — the "REMOVE TEST PAGES" target, and coincidentally the
  entire verified set.

**Open items / owner to-dos per area** are collected in §F (parked owner tasks).

## F. Applied vs proposed-not-applied

### Applied (in `supabase_migrations.schema_migrations`, most recent 16 `[SQL @2027-01-01]`)
**20270101061453 exam_cucet_chandigarh** (see conflict 3) · 20261231090212 article_samavesh_portal ·
20261231090123 article_up_rte_admission_2027_28 ·
20261231073532 article_up_cm_kamal · 20261129093630 bulletin_radar_anon_revoke ·
20261129070407 bulletin_radar · 20261108051517 footer_gov_jobs_urls ·
20261106090649 retire_duplicate_exams_carry_over_and_archive · 20261029030406 revoke_trigger_fn_execute ·
20261028171123 social_queue · 20261028165448 sitemap_content_types_view · 20261028145655 advisors_safe ·
20261022185921 exams_staff_read_rbac · 20261022084512 pages_staff_read ·
20261022031508 exam_verify_publish_gate · 20261020092758 enable_rls_faq_cleanup_backups.
(Full history is in `supabase/migrations/` — ~198 files.)

### Doc-vs-database CONFLICTS (report; label/comment fixes only, no data change)
1. **footer_gov_jobs_urls** — commit **1d009db** subject labels it "NOT APPLIED", but migration
   **20261108051517 footer_gov_jobs_urls is present in `schema_migrations` (APPLIED)** `[SQL @2026-12-31]`.
   A commit message cannot change DB history; the label is stale. Resolution: **accept as APPLIED**,
   do not re-apply. (Commit message left as-is — history is immutable; this note is the correction.)
2. **bulletin_radar** — the `featureFlags.ts` RADAR_LIVE comment said "Live radar tables … are not
   approved/applied yet", yet **20261129070407 bulletin_radar is APPLIED** (radar_* tables + 20 sources
   exist) `[SQL @2026-12-31]`. **Fixed 2026-12-31**: the comment now states the schema is applied and the
   collector is deployed v2 while all controls remain OFF. No behaviour change (`RADAR_LIVE` stays false).
3. **exam_cucet_chandigarh — CLOSED 2027-01-01 (batch 23 item 1c).**
   `[SQL @2027-01-01]` `supabase_migrations.schema_migrations` contains version
   **20270101061453 exam_cucet_chandigarh**, and the row is live (`exams` 1 CUCET row, published, with
   1 edition for 2027). The file `supabase/migrations/20270101061453_exam_cucet_chandigarh.sql` was
   **untracked** and its header line 8 said "Status: DRAFT — NOT yet approved for publish", which was
   false: the owner confirms in chat on 2027-01-01 that he asked for it (batch 23 prompt, item 1 —
   "owner confirms he asked for it"). Resolution taken, on the owner's written instruction:
   the header now reads **"Approved by the owner in chat on 2027-01-01 (exact words not preserved)"**
   — no approval sentence was invented (rule 11 records the date and the channel, not words nobody
   kept) — and the file is committed, so a fresh checkout contains the migration production has.
   **Still UNKNOWN, and stated in the file header:** whether the applied statement is byte-identical
   to the committed file. The MCP returned `code = 40504 message = call mcp tool timeout` for every
   call in this session, so the applied `statements` array in
   `supabase_migrations.schema_migrations` could not be read back. Only the file's
   **comment lines** were edited (line 1 filename, line 8 status + 7 added note lines); the `DO $$`
   block is byte-for-byte what was on disk before. Re-verify with one read-only SELECT when the MCP
   answers, and re-hash: committed file SHA-256 (first 16) `0B321EAA442A6DFD`, 18,889 bytes.
   The row also failed five no-invented-facts checks — see the guarded correction proposal
   `20270101_cucet_honesty_fixes_PROPOSAL.sql` in the proposed list below (NOT applied).

### Approval ledger — every DB write applied (schema_migrations order) `[SQL @2026-12-31]`
`who approved` = owner unless noted. `approval words on record` = where the verbatim owner approval is
stored in the repo (rule 11 requires this; historical rows mostly lack it).

| Migration version | What it did | Who approved | Approval words recorded where |
|---|---|---|---|
| 20270101061453 exam_cucet_chandigarh | insert 1 published entrance exam (CUCET 2027) + 1 edition | owner — **confirmed in chat 2027-01-01** (batch 23 prompt, item 1) | header of the committed file, worded exactly as the owner instructed: "Approved by the owner in chat on 2027-01-01 (exact words not preserved)". **The verbatim sentence is NOT on record — it was not preserved**; nobody invented one. Byte-equality of the applied statement vs the file: UNKNOWN (MCP `40504` timeout). See conflict 3. |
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


### Proposed, NOT applied (`supabase/proposed/` — **58** `.sql` files `[Get-ChildItem @2027-01-02]`; the
batch-23 note said 56 and was a miscount; SHA-256 first 16 hex `[file hash @2027-01-02]`)
Owner-relevant pending proposals:
- **NEW (batch 23 item 1d):** `20270101_cucet_honesty_fixes_PROPOSAL.sql` `C79F877C4A55A752` — the five
  no-invented-facts corrections on the live CUCET row (D1 day-level dates the source never gave, all
  three visible on the public page; D2 `exam-pattern.totalMarks = 0`; D3 year in `exams.name` vs the
  evergreen rule; D4 `cycle_frequency='annual'`, which prints "Once a year" while the record describes
  two phases; D5 the unsourced `nationality` sentence). One exam + one edition, guarded, idempotent,
  ends in `ROLLBACK;`. Approval word suggested: **APPLY CUCET HONESTY FIXES**.
- **NEW (batch 22, editor-modes design — none applied, every file ends in `ROLLBACK;`):**
  - `20270101_publish_gate_on_update_PROPOSAL.sql` `ED8E63D384AE724E` — finding **R-1**: a `BEFORE UPDATE`
    trigger (`assert_publish_transition`) gating the draft→published transition on `publish_post` /
    `publish_exam`, for `content_posts`, `sarkari_naukri`, `exams`. A policy cannot express it (RLS sees
    only the NEW row). Approval word suggested: **APPLY PUBLISH GATE ON UPDATE**.
  - `20270101_vacancy_exam_link_PROPOSAL.sql` `7B1868DEACDC3C8C` — **P-1**: `vacancy_exam_links`
    join table (PK `(vacancy_id, exam_id)`, kind IN recruits-for/admit-card-for/result-for, RLS, no
    UPDATE policy). Only UI that depends on it: the vacancy Guided "link to exam" picker (§10).
  - `20270101_user_preferences_PROPOSAL.sql` `7255E46431F15A1D` — **P-3**: `user_profiles.preferences jsonb`.
    **The design does not need it** (toggle uses localStorage); it is the documented upgrade path.
  - `20270101_distinct_lookup_PROPOSAL.sql` `FF1886B69004BE7B` — **P-2**: `cms_distinct_values(tbl,col)`,
    SECURITY **INVOKER**, fixed whitelist, because PostgREST cannot return DISTINCT. Optional; the
    fallback is the existing list endpoints + client-side dedupe.
  - `20270101_exam_cucet_chandigarh.sql` + `.abort-proof.sql` (untracked) — the retained proposed copies
    of what conflict 3 says is already live.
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
- `remove_test_exam_pages.sql` `7236B2FCA41E960C` — **REMOVE TEST PAGES** (5 zz-test exams).
  Hash moved twice on this task (`743E11FF7E817711` → `A263FED1EED51C4E` → this): first a refreshed
  read-only preflight block (counts re-measured, FK blast radius, archive alternative), then the
  batch-23 item-4 answer — what archiving alone leaves public, surface by surface, with the companion
  `UPDATE content_posts SET status='draft'` statement for the `/news/[slug]` residue. **The DELETE
  statements themselves are unchanged both times** (comments only).
- `20261231_radar_upsc_feed_PROPOSAL.sql` `4B149EE038AEF854` — UPSC RSS (leads; nothing enabled)
- `20261231_article_samavesh_portal.sql` `1C122E9D236BFAFE` (+ `.abort-proof.sql`) — **already applied**
  as 20261231090212; the proposed copy is the retained lineage, harmless.
(The remainder are earlier superseded/foundation proposals, not individually re-hashed here; full list
via `Get-ChildItem supabase/proposed`.)

### Parked owner tasks (with repo evidence) — **re-ordered by impact, batch 23**
- **Decide the CMS host, then unblock the edge functions** — `admincms1.indianexaminfo.com` is NXDOMAIN
  (measured via 8.8.8.8 `[DNS @2027-01-01]`) while the admin is live on `admincms.indianexaminfo.com`, and
  the functions' `ALLOWED_ORIGINS` still lists only the dead name: an `OPTIONS` preflight from the live
  origin returns **403 with no `Access-Control-Allow-Origin`** `[curl @2027-01-01]`, so AI Fill,
  social-publish and revalidate-frontend are browser-blocked in production. Fix is a secret, not a
  migration: add `https://admincms.indianexaminfo.com` to `ALLOWED_ORIGINS` on the three functions (or
  restore the DNS record). Evidence + both options: `[file: docs/DEPLOYMENT_GUIDE.md §Which host is canonical]`.
- **Trigger the frontend deploy for `cfdf106`** — the push landed 2027-01-01 18:31 IST, but the live stamp
  was still `cfa45e0 dirty 2027-01-01T11:26:57Z` when re-checked ~2.5 h later, while the CMS (pushed one
  minute earlier) had already built `7da9fc3`. So the two hosts do not behave the same: the frontend's
  push trigger either failed, is queued, or is not enabled at all — **UNKNOWN from here** (no access to
  the Hostinger dashboard). Until it builds, `/sarkari-naukri/{category}/{slug}-YYYY` keeps serving the
  base record at the phantom URL (200, self-referencing canonical) instead of 308ing; `/admission/…` is
  already 308ing, which is how the difference was spotted. Action: Hostinger → Web Apps → the frontend →
  Deployments (Redeploy), then re-read `curl.exe -s https://www.indianexaminfo.com/ | Select-String 'name="build"'`.
  `[curl @2027-01-02]`
- **APPLY CUCET HONESTY FIXES** `[proposed 20270101_cucet_honesty_fixes_PROPOSAL.sql]` — the live CUCET
  page currently prints three day-level dates nobody announced, "Once a year", and an unsourced
  nationality line. Conflict 3 itself is closed (file committed with the owner's approval wording).
- **R-1 publish gate** — `APPLY PUBLISH GATE ON UPDATE` `[proposed 20270101_publish_gate_on_update]`, or
  accept that any role with `edit_any_post` (including the planned content-intern) can publish a draft it
  did not create. `[SQL pg_policies @2027-01-01]` proves publish is gated on INSERT only.
- **Editor modes, the rest of the ladder** — `BUILD EDITOR MODES` **was said on 2027-01-01, for steps 0
  and 1b only** (both landed, `[commit CMS 7da9fc3]`). Still unsaid for: step 1 (Guided on the record
  pickers), the Advanced SEO mode, and extending the extraction to the other editors. Nothing here needs
  a DB word; P-1/P-2/P-3/R-1 in the design doc stay proposals.
- **Content to-dos that no code can fix:** top-20 vacancy dates + official links (0 of 361 have any
  `[SQL @2027-01-01]`); 15 real featured images with alt (`media` table is **empty**); FAQ/date depth on
  the 370 thin exam pages. `[commit CMS d9793e8 worklist]`.
- **Radar go-live** — enable sources, flip `collection_enabled`/`dry_run`, decide on a scheduler (pg_cron is
  not installed). Everything is read-only-verified as OFF `[SQL @2027-01-01]`, `[file: docs/design/bulletin-radar-next-live-steps.md]`.
- **R-6 / `APPLY BULLETIN TABLES`** — the `/bulletin` work queue cannot persist until
  `bulletin_signals` + `bulletin_editor_state` are applied.
- **V26 / V28** — retire or surface the four orphan routes (`/exams`, `/entities`, `/taxonomy`,
  `/sarkari-bharti`); `/exams` now actually works, which makes the decision due.
- **R-3** — authorise the frontend allowlist-sanitiser sweep (22 raw `dangerouslySetInnerHTML` sites);
  Mode-3 images depend on it.
- One real vacancy via Quick add then Save + Verify — **owner action** (UI), evidence of capability
  `[commit CMS d55f24f Quick add, 79156c7 triage]`. Run `qa/EDITOR_SMOKE_CHECKLIST.md` after the push.
- Real notice `.txt` files in `qa/fixtures/notices/` — **owner to supply**.
- NDA dates → **APPLY NDA DATES** `[proposed 20261108_nda_dates]`; NDA 2027 holder edition
  `[proposed 20261120_nda_2027_edition]`.
- **APPLY EVERGREEN** (121 rows) `[proposed 20261201_evergreen_names]`; **APPLY SEO TITLE FIXES**
  (5 rows) `[proposed 20270101_seo_title_year_mismatch]`; **REMOVE TEST PAGES** (5 zz-test exams — which
  are also the only "verified" exams) `[proposed remove_test_exam_pages.sql]`.
- Search Console import `[commit CMS d2016eb guard/confirm imports]` — owner to run.

### Owner approval words (exact strings expected; none to be said without the owner saying them)
`APPLY FOOTER RESOURCES`, `APPLY NDA DATES`, `APPLY EVERGREEN`, `REMOVE TEST PAGES`, `R2.5 APPROVED`,
`APPLY SEO TITLE FIXES`.
**Added by batch 22 (do not say them unless you mean the file above them):**
`APPLY PUBLISH GATE ON UPDATE` (R-1), `APPLY VACANCY-EXAM LINK` (P-1), `APPLY LOOKUP RPC` (P-2),
`APPLY USER PREFERENCES` (P-3, not needed for v1), `APPLY BULLETIN TABLES` (R-6),
**`APPLY CUCET HONESTY FIXES`** (batch 23 item 1d — day-level dates, totalMarks 0, year in name,
"Once a year", unsourced nationality),
`BUILD EDITOR MODES` (a build word, not a DB word — **said 2027-01-01 for phase 2 steps 0 and 1b only**,
not for Guided/Advanced).
`APPLY INTERN ROLE` is **NOT to be said yet** (no intern exists; §D). Cross-check: R2.5 proposal is
still `NOT built` `[84ba560]`, so `R2.5 APPROVED` would unfreeze a frozen decision — confirm with owner.
The editor-modes design **does not depend on R2.5** `[file: docs/design/editor-modes.md §12]`.

## G. Known gaps & risks (from the last live checks)
- **The content/blog editor was the weakest link — three of four gaps CLOSED (batch 23 step 1b,
  in origin/main `7da9fc3`).** What `[file: docs/status/batch22-editor-workability-matrix.md]` row 9
  measured on 2027-01-01 was: `unifiedContentService.updateUnifiedContent` had **no** `expectedUpdatedAt`
  (stale overwrite possible), `UnifiedContentEditorPage` had **no** required-field guard and **no** draft
  recovery, and its free `status` select offers `published` with no in-page permission check. The first
  three now exist (stale guard + conflict wording + autosave pause, `contentGateIssues`, `useLocalDraft`
  banner — see §E.2). **Still open:** the fourth one — any role that can edit can set `published` in this
  editor; the gate refuses to *publish* incomplete records but does not ask *who* may publish, and R-1
  (publish gated on INSERT but not UPDATE) is a trigger proposal, not applied. Owner word needed: it is a
  permission question (§D), not a code question.
- **Frontend deploy for `cfdf106` had not landed when this was measured** — live stamp was still
  `cfa45e0 dirty 2027-01-01T11:26:57Z` while the CMS had already built `7da9fc3`. Until the host builds
  cfdf106, `/sarkari-naukri/{category}/{slug}-YYYY` keeps serving the base record at the phantom URL (200,
  self-canonical) instead of 308ing. `[curl + <meta name="build"> @2027-01-01]`
- **R-3 sanitisation** — 22 `dangerouslySetInnerHTML` sites in the frontend render CMS HTML unsanitised;
  `lib/sanitize.ts` declares an allowlist it never uses; `components/exam/sectionRenderers.tsx:307` has a
  local `safeHtml()` that sanitises nothing. `[file: indianexaminfo-frontend/lib/sanitize.ts]`.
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
