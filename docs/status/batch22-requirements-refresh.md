# Batch 22 — requirements register refresh (V1–V43 recount + new items + claim check)

**Re-verified:** 2027-01-01, read-only. **Replaces:** `docs/status/batch17-requirements-refresh.md`
(43 items: 18 done / 8 partial / 7 not started / 10 blocked on owner). That file stays as history.
**Code:** `indianexaminfo-cms` @ `33eed90`, `indianexaminfo-frontend` @ `cfa45e0`.
**DB:** project `cwbhhcqsrbuoybeaondk`, every number below is a live SELECT re-run on 2027-01-01,
tagged `[SQL @2027-01-01]`. Nothing here is quoted from batch 17's snapshot.

**Vocabulary (unchanged):** done / partial / not started / blocked on owner. "Blocked on owner" means
no safe code change can supply the missing decision, content, credential or approval word.

## Fresh evidence block

```text
[SQL @2027-01-01]
exams                total 405  published 398  verified 5 (all 5 are zz-test-*)  zz-test rows 5
exam_editions        total 413  year=2026 -> 403  year=2027 -> 5
published, <3 FAQs   370 of 398          published editions with <2 important dates  312
sarkari_naukri       361 rows   is_verified 0   official_notification_url 0   application_url 0
                     notification_date 0   application_start/end_date 0
                     status: completed 300 / result-declared 56 / application-open 5
content_posts        141 rows   published 139   content_type='notification' 23
                     rows carrying a bulletin block (content_type_data ? 'bulletin') 0
                     content_type enum = 17 labels; there is NO 'bulletin' label
                     exam_id set 29   related_exam_slugs non-empty 12
                     title_hindi non-empty 100   content_hindi non-empty 0
blog_posts           published 15   published without featured image 15
pages 6 | menu_items 168 | blog_authors 5 | categories 56 | regions 37 | media 0
exam_resources       2 rows, both kind='previous-paper' (a kind the CHECK now closes)
conducting_body      0 rows      audit_log  0 rows      entity 3 rows (dormant)
roles                7 (ad-manager, admin, content-intern, editor, super-admin, viewer, writer)
user_profiles        3 rows, 2 distinct roles used, content-intern users 0
ai_providers         3 rows (see claim (a))            social: kill_switch=true dry_run=true
social_posts 0 | social_post_events 0
radar_sources 20, enabled 0 | radar_items 0 | radar_runs 0 | radar_settings false/true/false
cms_education_news   100 rows (table has no routed editor)
supabase_migrations  newest 20270101061453 exam_cucet_chandigarh (see N8)

[git]  CMS origin/main 4771c09, HEAD b533a64, 14 unpushed.
       FE origin/main 74bae7c, HEAD cfa45e0, 2 unpushed (1550934, cfa45e0) - both from the year-rollover
       pass; this phase changed no frontend file.
       this phase: e8347e0, 394e233, 33eed90 (three editor fixes) + b533a64 (these docs + proposals).
```

## Totals

| Status | Batch 17 | Batch 22 | Which items moved |
|---|---:|---:|---|
| done | 18 | **17** | −1: **V29** done → partial (the `/bulletin` work queue has no storage; see R-6). |
| partial | 8 | **10** | +2: **V27** (relation columns live, 29 rows linked) and **V29** (from done). |
| not started | 7 | **6** | −1: **V27** moved up. Everything else that batch 17 called not started still is. |
| blocked on owner | 10 | **10** | Same ten: V5, V6, V8, V14, V20, V21, V22, V34, V35, V36. Re-measured, still blocked. |
| **V-items** | **43** | **43** | 17 + 10 + 6 + 10 = 43, counted from the table below. |

Nothing improved this batch, and that is the honest headline: the only two movements are **one upgrade
(V27, from evidence the batch-17 pass had not looked for)** and **one downgrade (V29, from the missing
bulletin tables)**. Code-side progress lives in the new items N1–N8 below, which the original register
never had a line for. The new items split **5 done (N1, N2, N3, N5, N7) / 1 partial (N6) / 2 blocked on
owner (N4, N8)**.

## Part C1 — the original 43, recounted

| # | Requirement | Status | Evidence (2027-01-01) |
|---|---|---|---|
| V1 | Footer Government Jobs links pointed to one page | **done** | `[file: indianexaminfo-frontend/lib/siteLinks.ts]` + live nav API; unchanged since batch 17. |
| V2 | `/api/search` cap + rate limit | **done** | `[file: app/api/search/route.ts]` `MAX_QUERY_LENGTH`, 400/429 paths tested in FE suite. |
| V3 | Security headers / CSP | **partial** | FE sends CSP; CMS still minimal. Not re-touched this phase. |
| V4 | `audit_log` has no writer | **partial** | Live `audit_log_rows=0` `[SQL]`; trigger/policy still a proposal, unapproved. |
| V5 | `ssc-constable-gd-2` mislabels Delhi Police Constable | **blocked on owner** | Slug still published; needs the owner's redirect choice. |
| V6 | Module-registry entries for previous-papers/study-material | **blocked on owner** | Proposal unapplied; `[SQL]` `exam_resources=2` rows only, both `previous-paper`. |
| V7 | `exam_editions.notification_date` unread by frontend | **not started** | FE still reads `notification_date` from `sarkari_naukri` only. |
| V8 | Content-intern role too broad, no review queue | **blocked on owner** | `[SQL]` role exists, **0 users**; `supabase/proposed/20261201_content_intern_scope_PROPOSAL.sql` unapplied. Note R-1 below makes this role able to publish. |
| V9 | Date-less rows dropped on save | **done** | `[commit CMS 0f-earlier] serializeDateRowsForWrite` + `serializeDateRows*.test.ts` (in the 2 043-test suite). |
| V10 | AI Fill preview-before-overwrite | **done** | ai-fill v17 deployed `[MCP list_edge_functions]`; `aiDraftReview.test.tsx`, golden tests `[file: src/...]`. Caveat: `ai_providers.usage_count=0` for all 3 rows `[SQL]`. |
| V11 | Dashboard counts exclude `zz-test` | **done** | `[SQL]` zz-test rows still exactly 5, and `TEST_SLUG_LIKE` remains in the count queries `[file]`. |
| V12 | Header/footer navigation sources differ | **done** | Shared resolver + drift tests (batch 17 outcome, untouched since). |
| V13 | `has_*` flags dead payload | **partial** | Derived data used for sitemap/tabs; stored booleans still unconsumed. |
| V14 | Four old backup tables can be dropped | **blocked on owner** | No deletion approved; STEP B0 backup table for evergreen is itself still a proposal `[commit CMS 1cdd9aa]`. |
| V15 | CDS duplicate records | **done** | 308 retire live. |
| V16 | NDA duplicate records | **done** | 308 to `/sarkari-naukri/defence/nda-exam`. |
| V17 | UGC NET duplicate claim | **done** | `nta-ugc-net` retires. |
| V18 | RPF duplicate records | **done** | 308 to the submitted RPF page. |
| V19 | UPSC CMS / AIIMS NORCET duplicates | **done** | One canonical winner each. |
| V20 | Vacancy structured dates and action links empty | **blocked on owner** | **Re-measured:** 361 rows; notification/start/end dates 0, official URL 0, apply URL 0, verified 0 `[SQL @2027-01-01]`. The 5 `application-open` rows carry **no** dates and **no** link, so the label is unverifiable from our data. |
| V21 | Thin exam content threshold | **blocked on owner** | 370/398 published exams `<3` FAQs; 312 published editions `<2` important dates `[SQL]`. Moved slightly *worse* in ratio because CUCET added a 2027 edition. |
| V22 | Google Discover featured images | **blocked on owner** | `[SQL]` 15 published blog posts, **15 without an image**, and `media` table has **0 rows** — so there is nothing to pick. CMS worklist `[file: src/pages/media/MediaLibraryPage.tsx]` is ready. |
| V23 | `conducting_body` registry empty | **not started** | `[SQL]` `conducting_body=0` while `exams.conducting_body` holds 290 distinct free-text values and `sarkari_naukri.organization` 312. Proposal `20270101_distinct_lookup_PROPOSAL.sql` written this phase (NOT applied) — it does not seed the table, see D-2. |
| V24 | `taxonomy_redirects` infrastructure | **done** | Table exists, redirects config-driven. |
| V25 | Legacy pillar aliases cleanup | **partial** | URL mapping works; `govt-vacancy` still load-bearing. New: `[commit CMS 33eed90]` added `canonicalExamPillar()` so the editors write the canonical five. |
| V26 | Legacy exam editor duplicates the workspace editor | **not started** | `/exams/:id` is still unrouted-but-registered. This phase **fixed** it (`33eed90`: its default pillar was rejected by `exams_pillar_entity_type_valid`, so create always failed) — fixing it is not retiring it; the retirement decision is still the owner's. |
| V27 | News-to-exam many-to-many linking | **partial** ← was not started | Columns exist and are written: `content_posts.exam_id`, `exam_entity_name`, `exam_edition_id`, `related_exam_slugs text[]` `[SQL]`, mapped in `[file: src/services/unifiedContentService.ts L242, L323]`, `contentService.ts L73`, `blogService.ts L119`, `bulletin/publicBulletinService.ts L78`. Live usage: 29 rows with `exam_id`, 12 with slugs `[SQL]`. Still missing: a join table for true many-to-many (P-1 is the *vacancy*↔exam case) and a picker UI. |
| V28 | Orphaned CMS routes | **not started** | `/entities`, `/exams`, `/taxonomy`, legacy `/sarkari-bharti` still outside the sidebar `[file: src/router/index.tsx L223-333]`. |
| V29 | Bulletin Layer 1 | **partial** ← was done | The *public bulletin* (`/bulletins` → `content_posts`) is shipped and tested. But the work-queue at `/bulletin` reads/writes `bulletin_signals` + `bulletin_editor_state`, and **neither table exists** — no migration in `supabase/migrations/` mentions them (grep 0 hits) and `[SQL]` `%bulletin%` returns no tables; they are `supabase/proposed/bulletin_rules_and_signals.sql` + `bulletin_editor_state.sql`. The service degrades reads to `schemaPending` by design `[file: src/services/bulletinService.ts L1-20, L47-59]`, but `saveBulletinEditorState` (L216-240) will throw on a live save. See finding R-6. |
| V30 | Field/renderer contract audit | **partial** | CI covers nine modules; three baseline findings remain report-only. |
| V31 | Sitemap lastmod from content dates | **done** | Omitted when no real content date. |
| V32 | Core Web Vitals / page-weight budget | **partial** | **Not re-measured this phase** (no browser run in scope). Batch-17 medians stand; all four mobile LCPs were >2.5 s. |
| V33 | Apex → www redirect | **done** | 308 live. |
| V34 | Temp-password non-admin 403 proof | **blocked on owner** | Function v9, `verify_jwt=true`; needs an approved test identity. |
| V35 | Leaked-password policy | **blocked on owner** | Advisor `auth_leaked_password_protection` WARN ×1. |
| V36 | Required checks / branch protection | **blocked on owner** | Owner-only GitHub settings. |
| V37 | ELMS `entity_*` dormant | **done** | `[SQL]` `entity=3` rows; still unrouted-by-default and intentionally dormant. |
| V38 | Google Indexing API | **not started** | No implementation in either repo. |
| V39 | Hindi first measured step | **partial** | New measurement: `[SQL]` `content_posts.title_hindi` non-empty **100**, `content_hindi` non-empty **0** (batch 17 reported "hindi_content_posts=0", which measured the body only). Titles are imported, bodies are not written. |
| V40 | Trust signals: official source links | **partial** | 401+ exams carry an official website; verified exams **5, all zz-test**; vacancy links **0** `[SQL]`. |
| V41 | Markdown sprawl / stale documents | **not started** | Worse by this phase: 4 new docs (`editor-modes.md`, this file, the matrix, the checklist) + 4 new proposals. Consolidation is still unowned. |
| V42 | Sitemap under-submission | **done** | Batch-17 crawl (873 URLs, all 200) stands; not re-crawled this phase. |
| V43 | `upsc-nda` unmanaged duplicate | **done** | 308 to the NDA winner. |

## Part C1b — new items from this session (N1–N8)

| # | Item | Status | Evidence / what is left |
|---|---|---|---|
| **N1** | Editor workability audit (Part A) | **done** | `[file: docs/status/batch22-editor-workability-matrix.md]` 31 editors × 8 capabilities; `[file: qa/EDITOR_SMOKE_CHECKLIST.md]` 12 timed owner checks. |
| **N2** | Three editor bugs found and fixed with tests | **done** | `[commit CMS e8347e0]` resource kinds offered that the CHECK rejects (7 tests); `[394e233]` menu save deleted the menu instead of updating it (6 tests); `[33eed90]` legacy exam create always failed on the pillar CHECK (12 tests). All local, unpushed. |
| **N3** | Editor-modes design (Part B) | **done (design only)** | `[file: docs/design/editor-modes.md]` — one form state, one Save, R2.5 untouched (§12). **Build not started by instruction**; needs the owner's word `BUILD EDITOR MODES`. |
| **N4** | Schema proposals the design needs | **blocked on owner** | `supabase/proposed/20270101_publish_gate_on_update_PROPOSAL.sql` (R-1), `_vacancy_exam_link_` (P-1), `_user_preferences_` (P-3, *not needed* for v1), `_distinct_lookup_` (P-2). Every file ends in `ROLLBACK;`; none applied. |
| **N5** | Year-rollover fixes | **done (local)** | FE `[commit 74bae7c]` hard-coded edition years on the home page (pushed), `[1550934]` 308 a phantom `-YYYY` exam URL, `[cfa45e0]` compute the year per call, not per module import. CMS `[cfddc4d]` date-rot test. Proposal `[5e59263 + 328f98a]` for the 5 stale `seo_title` years — **still blocked on owner** (`APPLY SEO TITLE FIXES`), backup `[1cdd9aa]`. |
| **N6** | Bulletin radar go-live steps | **partial** | Plan `[commit CMS cbd0b44]`, faster lead intake `[ee61745]`, UPSC RSS source `[ee6986d]`, aggregators stay OFF `[6ebc517]`. Live: `[SQL]` 20 sources, **0 enabled, 0 items, 0 runs**, `radar_settings collection_enabled=false dry_run=true`. Go-live is an owner action, not code. |
| **N7** | Blog/news content published through the new editor path | **done** | `[commit CMS 02deb62]` (createArticle NOT NULL fix) + `[b3160ce]`, `[9a35881]` published the UP RTE / SAMAVESH / CM Kamal articles; `[SQL]` 15 published posts. Images still 0 (V22). |
| **N8** | `exam_cucet_chandigarh` is live but its file is uncommitted | **blocked on owner** | `[SQL]` `supabase_migrations.schema_migrations` contains version **20270101061453 exam_cucet_chandigarh**; `[git]` the file `supabase/migrations/20270101061453_exam_cucet_chandigarh.sql` is **untracked**, and its own header L8 says *"Status: DRAFT — NOT yet approved for publish; owner's explicit word required."* It also has no rule-11 approval quote. Row is live and published: `[SQL]` 1 exam, 1 edition (2027). **Action:** either commit the file with an approval header, or retire the row. Do not leave the DB ahead of the repo. |

## Part C2 — the reviewer's claims, checked

| Claim | Verdict | Evidence |
|---|---|---|
| **(a)** "multi-provider AI panel; several providers wired" | **PARTLY CONFIRMED / the panel is NOT multi-vendor in practice** | `[SQL @2027-01-01]` `ai_providers` = exactly **3 rows**: `gemini` "Gemini" `gemini-3.5-flash` **enabled** prio 0; `groq` "Primary (migrated)" `openai/gpt-oss-120b` **enabled** prio 1; `groq` "Fallback 1 (migrated)" `llama-3.3-70b-versatile` **disabled**, `last_error="groq returned 404 … model_not_found"`. `usage_count=0` on all three. So: **two distinct vendors** (Google, Groq), not several, and one of them is switched off with a live error. Code does wire **six** provider ids — `[file: supabase/functions/ai-fill/index.ts]` `SECRET_BY_PROVIDER` + `[file: src/types/aiProvider.ts]` — but only the two enabled rows are reachable. Whether the other four secrets exist is **UNKNOWN from repo evidence** (rule 2 forbids reading secrets, and `ai_providers` has **no api-key column** — keys live in Supabase edge-function secrets only). |
| **(b)** "exam-page quality versus the UPSSSC PET benchmark" | **WRONG as stated — there is no page benchmark to compare against** | `[file: src/…/upssscPet.golden.test.ts]` is a **golden test for AI notice extraction** (paste a notice, assert the fields); it does not score a page. `[file: docs/design/upsssc-pet-audit.md]` and `upsssc-pet-content-plan.md` are **plans**, not an accepted rubric. The measurable proxy is thin-content: `[SQL]` **370 of 398** published exams have `<3` FAQs and **312** published editions have `<2` important dates. Claiming PET is the benchmark is an assumption, so the honest statement is *"no benchmark page is defined; most pages are thin"*. |
| **(c)** "content-intern agent and social auto-post are in place" | **CONFIRMED dormant** (i.e. the opposite of "live") | `[SQL]` role `content-intern` exists with **0 users**; the scoping migration is unapplied (`supabase/proposed/20261201_content_intern_scope_PROPOSAL.sql`). `social_config kill_switch=true, dry_run=true`; `social_posts=0`, `social_post_events=0`. `[commit CMS ed0f2ae/4b3afe7]` + owner rule 7. Nothing auto-posts. |
| **(d)** "platform ~75–80 %, content/data ~5–10 %, live ops ~0 %" | **Roughly right; my own split below, with a caveat on "platform"** | See the estimate section under this table. |
| **(e)** live numbers | **MOSTLY CONFIRMED, two figures WRONG** | vacancies **361 CONFIRMED**, verified **0 CONFIRMED**, official links **0 CONFIRMED**, "5 application-open" **CONFIRMED** (5 rows with `status='application-open'`) — with the caveat that those 5 have **no dates and no links**, so the status is a label. exams "404/397 with 5 verified": **WRONG now, was probably right earlier** — `[SQL]` **405 total / 398 published**; verified **5 CONFIRMED, and all 5 are `zz-test-*`** (so 0 real records are verified). editions "400 on 2026, 4 on 2027": **WRONG** — **403** on 2026 and **5** on 2027 (413 total); the CUCET 2027 row (N8) accounts for +1 of the 2027 delta, the rest is drift since the reviewer measured. |

### (d) My own evidence-based estimate, per area

| Area | Estimate | Basis |
|---|---:|---|
| Admin platform (editors, safety, RBAC, tests) | **~70 %** | 31 editors audited; the *reachable* ones work on create/edit/publish, and 2 043 CMS tests pass. But: the content/blog editor — the one the owner actually uses daily — has **no** stale-write guard, **no** required-field gate and **no** draft recovery (matrix row 9); 11 of 31 rows are UNTESTED/CODE-only; Ads (row 22) and Taxonomy (row 26) are entirely unproven. |
| Content & data | **~10 %** | `[SQL]` 398 published exams with 370 thin on FAQs and 312 thin on dates; 361 vacancies with **zero** dates and **zero** official/apply links; 15 published posts with **zero** images; `media` table **empty**; 0 real verified records (5 verified = 5 zz-test); `conducting_body` registry empty. The platform can hold content; almost none is authored to standard. |
| Live operation (daily editorial workflow) | **~0 %** | Radar **0 enabled sources, 0 runs, 0 items**; `radar_settings collection_enabled=false`; no scheduler installed (pg_cron absent — established last batch by structural check); social `kill_switch=true, dry_run=true` and 0 queued posts; `audit_log` 0 rows; 3 human profiles, 0 interns. Nothing runs without the owner pressing buttons. |

So the reviewer's shape is right; I would move "platform" down ~5–10 points, because "platform 75–80 %"
counts pages that exist, while the audit shows the single most-used editor is missing all three
save-safety affordances.

## What the owner must decide (ordered by impact)

1. **N8** — commit or retire `exam_cucet_chandigarh`; the live DB is ahead of the repo with a file that
   says DRAFT. (Integrity of the whole migration ledger depends on this.)
2. **R-1 / publish gate** — approve `APPLY PUBLISH GATE ON UPDATE` or accept that any role with
   `edit_any_post` can publish by editing a draft. `[SQL pg_policies]` proves INSERT-only gating on
   `content_posts`, `sarkari_naukri` and `exams`.
3. **BUILD EDITOR MODES** — the toggle plan is ready (`docs/design/editor-modes.md`), build order step 0
   is payload extraction with Detailed-only, which cannot change behaviour.
4. **V20 / V22 / V21** — content: vacancy dates+official links, 15 featured images, FAQ/date depth on
   the top exam pages. No code unblocks these.
5. **N6** — radar go-live: enable sources, flip `collection_enabled`/`dry_run`, install a scheduler.
6. **V26 / V28** — retire or surface the four orphan routes now that `/exams` actually works.
7. **R-3** — authorise the frontend allowlist sanitiser sweep (22 raw `dangerouslySetInnerHTML` sites);
   Mode 3 image support depends on it.

## Register deltas, in one line each

- **V27** not started → **partial**: relation columns are live and written by four services; 29 rows link an exam.
- **V39** partial, moved: 100 Hindi titles exist, 0 Hindi bodies — titles imported, nobody writes them.
- **V29** done → **partial**: `/bulletin` has no storage (tables unapplied); the public bulletin is fine.
- **V26** still not started, but its editor was **fixed** (`33eed90`) — retirement remains a choice.
- **V20/V21/V22/V23** re-measured with worse-or-flat numbers; the code has been ready for all four for months.
- **V25** gained a canonical-pillar helper; **V4** unchanged (`audit_log` still 0 rows).
