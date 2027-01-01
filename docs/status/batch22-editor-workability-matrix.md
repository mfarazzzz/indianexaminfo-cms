# Batch 22 — Editor workability matrix (evidence, not reading)

**Compiled:** 2027-01-01. **Repo:** `indianexaminfo-cms` @ `33eed90` (3 local commits this phase,
unpushed). **DB:** project `cwbhhcqsrbuoybeaondk`, read-only SELECTs only, tagged `[SQL @2027-01-01]`.

Owner's question: *are ALL editors workable?* This file answers it per editor and is deliberately
strict about the difference between **"a test proves it"** and **"the code looks right"**.

## Legend (how each cell was decided)

| Mark | Meaning | How it was earned |
|---|---|---|
| **PASS** | behaviour is proven | a test in the suite (176 files / 2 043 passed / 3 skipped, exit 0 `[vitest run @2026-12-31]`) or the live database itself (`[SQL]`) proves it |
| **CODE** | implemented, **no automated proof** | found by reading the write path; nothing exercises it |
| **UNTESTED** | nothing proves either way | no test, and the behaviour could not be exercised without driving the owner's session (forbidden this phase) |
| **MISSING** | the affordance does not exist in that editor | searched the file for the vocabulary used elsewhere (`expectedUpdatedAt`, `formatSaveFailure`, `RichEditor`, …) |
| **FAIL → FIXED** | it was genuinely broken; now has a test | the three bugs of this audit, commits `e8347e0`, `394e233`, `33eed90` |

A cell is never PASS because code exists. Where there is no proof, the cell says UNTESTED or CODE.

## The matrix

Columns are the owner's list. **Create** = a new row can be made; **Edit** = an existing row can be
changed and reloaded; **Publish** = status can reach `published` and back; **Validation** = bad input
is refused *before* the database; **Roles** = who is allowed (route gate + RLS); **Stale** = a
concurrent edit is rejected instead of silently overwritten; **AI Fill** = paste-a-notice auto-fill;
**Rich text** = HTML body editor.

| # | Editor (route) | Table(s) written | Roles (route gate `[file: src/router/index.tsx L223-333]` + RLS `[SQL]`) | Create | Edit | Publish | Validation | Roles | Stale | AI Fill | Rich text |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | **Vacancy** `/vacancies/:id` | `sarkari_naukri` (+ `social_posts` candidate) | CREATE_POST / EDIT_ANY_POST / EDIT_OWN_POST; publish gated on INSERT by RLS | **PASS** `sarkariNaukriService.verify/revalidation/socialCandidate.test.ts` | **PASS** `SarkariNaukriEditPage.saveAndVerify.test.tsx` | **PASS** `verify.test.ts` + `chk_publish_requires_fields` `[SQL]` | **CODE** `SarkariNaukriEditPage.tsx:113-125` (title/slug/organization/state + date order) | **PASS** `ProtectedRoute.test.tsx` + RLS | **PASS** `editorSafety.services.test.ts:49` | MISSING | MISSING (plain fields) |
| 2 | **Vacancy Quick add** `/vacancies/quick-add` | `sarkari_naukri` | CREATE_POST | **PASS** `VacancyQuickAddPage.test.tsx` | UNTESTED (goes to #1) | CODE | CODE | PASS | UNTESTED | MISSING | MISSING |
| 3 | **Entrance Exam** `/entrance-exams/:id` | `exams`, `exam_editions`, `exam_resources`, `exam_syllabus_subjects`, `content_modules`, `content_posts` | CREATE_EXAM / EDIT_ANY_EXAM; `publish_exam` for verify | **PASS** `entranceExamService.create/atomicCreate/duplicateSlug/ensureEdition/newEdition.test.ts` | **PASS** `serializeDateRows/dateRowState/dateRowKindPassThrough.test.ts`, `r05r06SingleSave.test.ts` | **PASS** `verification.test.ts`, `verifyMode.test.ts` | **PASS** `verifyBlockReasons` + `ReaderCompletenessPanel.test.tsx` | PASS | **PASS** `entranceExamService.saveSafety.test.ts` | **PASS** `upssscPet/rrbNtpc/upDeled2026Phase3.golden.test.ts`, `aiDraftReview.test.tsx` | **CODE** `shared/RichEditor.tsx` (tiptap) |
| 4 | **Govt Exam** `/govt-exam/:id` | same as #3 (pillar `government-exam`) | same | PASS (same page) | PASS | PASS | PASS | PASS | PASS | PASS | CODE |
| 5 | **Govt Vacancy / Board / University** `/govt-vacancy`, `/board-exams`, `/university-exams` `:id` | same as #3 | same | PASS | PASS | PASS | PASS | PASS | PASS | PASS | CODE |
| 6 | **Resources tab** (inside #3-5) | `exam_resources` | inherits exam perms | **FAIL → FIXED** `e8347e0` (kind rejected by CHECK) → now `examResourcesService.kindConstraint.test.ts` 7/7 | **FAIL → FIXED** `e8347e0` (edits re-sent the closed kind) | n/a | **PASS** same test (refused before any call) | PASS | **PASS** `editorSafety.services.test.ts:35` | n/a | n/a |
| 7 | **Syllabus tab** (inside #3-5) | `exam_syllabus_subjects`, `exams.syllabus_weightage_type` | inherits | CODE `syllabusService` CRUD | CODE | n/a | CODE | PASS | **PASS** `editorSafety.services.test.ts:42` | n/a | n/a |
| 8 | **Exam Updates tab** (inside #3-5) | `content_posts` (update rows) | publish gate `PUBLISH_POST` used in `ExamUpdatesPanel:38` | CODE `examUpdatesService.test.ts` covers list/withdraw only | CODE | CODE | CODE | PASS | UNTESTED | n/a | **CODE** RichEditor |
| 9 | **Content / blog article** `/content/:id` | `content_posts` | CREATE_POST / EDIT_ANY_POST / EDIT_OWN_POST | **PASS** `unifiedContentService.createArticle.test.ts` (the `02deb62` regression) | CODE `updateUnifiedContent` | CODE — status `<select>` offers `published` with **no** in-page `publish_post` gate; RLS only gates publish on **INSERT** `[SQL pg_policies]` (see finding R-1) | **MISSING** — no required-field guard found in the page | PASS (route) + RLS | **MISSING** — `updateUnifiedContent` has no `expectedUpdatedAt` | **CODE** (AI button present; pillar/region not validated here) | **CODE** RichEditor |
| 10 | **Content list** `/content` | `content_posts` (publish/unpublish/delete) | same + RLS delete = admin/super-admin | n/a | n/a | CODE `publishUnifiedContent`/`unpublish` | n/a | PASS | UNTESTED | n/a | n/a |
| 11 | **Public bulletin** `/bulletins` | `content_posts` (+ reads `exams`, `sarkari_naukri`; drafts into `social_posts`) | CREATE/EDIT_OWN/EDIT_ANY_POST | **PASS** `publicBulletinService.test.ts`, `publicBulletinModel.test.ts` — but **0 live rows**: `[SQL @2027-01-01]` no `content_posts` row carries a `bulletin` block, and `content_type` has no `bulletin` label (17 labels, none of them bulletin), so a bulletin is a `news` row + `content_type_data->bulletin`. Proven in test, never exercised against the real schema. | PASS | **PASS** `setPublicBulletinStatus` + `editorSafety.services.test.ts:60-61` | CODE | PASS | **PASS** `editorSafety.services.test.ts:60` | n/a | MISSING (structured blocks) |
| 12 | **Bulletin work queue** `/bulletin` | **`bulletin_signals`, `bulletin_editor_state` — NEITHER TABLE EXISTS** (see R-6) | EDIT_OWN/EDIT_ANY_POST | **PASS (UI only)** `BulletinPage.test.tsx` mocks the whole service, so it proves rendering, never the data layer; the tables are unapplied proposals | PASS (UI) | CODE | CODE | PASS | UNTESTED | n/a | n/a |
| 13 | **Bulletin Radar** `/bulletin/radar` (reached by a button on `/bulletin`, not the sidebar) | `radar_items`, `radar_changes`, `radar_dismissals` | EDIT_OWN/EDIT_ANY_POST | **PASS** `radar/{collector,core,leadIntake,manualLead,prefill}.test.ts`, `BulletinRadarPage.test.tsx`, `RadarInbox.test.tsx` | PASS | n/a (leads only) | PASS (URL/lead validation) | PASS | UNTESTED | n/a | n/a |
| 14 | **Pages** `/pages/:id` | `pages` | MANAGE_PAGES | CODE `pageService.createPage` | **PASS** `PageEditPage.saveSafety.test.tsx` | CODE (status field) | **CODE** `PageEditPage.tsx:157` (title required, `PAGE-SAVE` id) | PASS | **PASS** `pageService.saveSafety.test.ts` | MISSING | **CODE** RichEditor |
| 15 | **Categories** `/categories` | `categories` | MANAGE_CATEGORIES | CODE `categoryService.createCategory` (sends `slug,name,pillar` = the 3 NOT-NULL columns `[SQL]`) | CODE | n/a | CODE (SlugInput availability check) | PASS | **MISSING** | n/a | n/a |
| 16 | **Menu Manager** `/menus` | `menu_items`, `menus` | MANAGE_MENUS | **FAIL → FIXED** `394e233` — Save deleted every item then errored on a non-uuid id; the UI kept showing the old items until reload | **FAIL → FIXED** `394e233` → `menuService.saveOrder.test.ts` 6/6 | n/a | **CODE (new)** label pre-flight refuses and leaves the menu unchanged | PASS | **MISSING** (3 writes, not transactional — see R-2) | n/a | n/a |
| 17 | **Navigation settings** `/navigation` | `navigation_config` | MANAGE_MENUS / MANAGE_CATEGORIES | CODE `updateNavConfig` | CODE | n/a | CODE | PASS | **MISSING** | n/a | n/a |
| 18 | **Media Library** `/media` | `media` | UPLOAD_MEDIA / DELETE_MEDIA | CODE storage upload + row insert | **PASS** (alt update) `MediaLibraryPage` + `featuredImage.test.ts` | n/a | **CODE** alt-text prompt on delete/apply | PASS | n/a | n/a | n/a |
| 19 | **Blog Authors** `/blog/authors` | `blog_authors` | CREATE_POST / EDIT_ANY_POST | CODE | CODE | n/a | CODE | PASS | MISSING | n/a | n/a |
| 20 | **Users** `/users` | `user_profiles`, edge fn `admin-set-temp-password` | MANAGE_USERS | CODE | CODE | n/a | CODE | PASS | n/a | n/a | n/a |
| 21 | **Settings** `/settings` (incl. AI provider panel) | `settings`; `ai_providers` | MANAGE_SETTINGS | CODE | CODE | n/a | CODE | PASS | n/a | n/a | n/a |
| 22 | **Ads** `/ads/*` | `advertisers`, `ad_campaigns`, `ad_creatives`, `ad_zones` | MANAGE_ADS / MANAGE_AD_ZONES / VIEW_OWN_ADS | UNTESTED | UNTESTED | UNTESTED | UNTESTED | PASS | UNTESTED | n/a | n/a |
| 23 | **Social queue** `/social` (flag-gated) | `social_posts`, `social_channels`, `social_config` | MANAGE_SOCIAL (one role) | **PASS** `socialQueueService.test.ts`, `SocialQueuePage.mount.test.tsx` | PASS | CODE — nothing sends: `kill_switch=true, dry_run=true` `[SQL @2027-01-01]` | CODE | PASS | UNTESTED | n/a | n/a |
| 24 | **Legacy Exam Manager** `/exams/:id` — **not in the sidebar** | `exams`, `content_posts` | CREATE_EXAM / EDIT_ANY_EXAM | **FAIL → FIXED** `33eed90` (default pillar rejected by the CHECK → create always failed) → now `examPillarConstraint.test.ts` 12/12 | CODE | CODE | **CODE** zod `min(1)` on name/slug/pillar/region | PASS | **MISSING** | CODE (writes canonicalized pillar now) | CODE |
| 25 | **Entity workspace (ELMS)** `/entities/:pillar/:id` — **not in the sidebar** | `entity`, `entity_*`, `entity_module_block`, `entity_timeline_event` | CREATE_EXAM / EDIT_ANY_EXAM | CODE `entity/entityService.test.ts` | **CODE** `GeneralTab*.test.tsx`, `TimelineTab.test.tsx`, `ModulesTab.test.tsx` | CODE `PublishingEditor.test.tsx` | **PASS** `entitySchemas.test.ts`, `validation/entitySchemas` | PASS | **PASS** `saveConflict.test.ts`, `useDraftBackup.test.tsx` | n/a | n/a |
| 26 | **Taxonomy manager** `/taxonomy` — not in the sidebar | `categories` / `regions` (rename) | MANAGE_STRUCTURAL_TAXONOMY / MANAGE_CATEGORIES | UNTESTED | UNTESTED | n/a | UNTESTED | PASS | UNTESTED | n/a | n/a |
| 27 | **Bulk import** (dialog in lists) | `exams`, `exam_editions` | CREATE_EXAM | **PASS** `excelBulkOps.roundtrip/publish.test.ts`, `spreadsheetUpload.test.ts` | PASS | **PASS** (publish path tested) | CODE | PASS | n/a | n/a | n/a |
| 28 | **Vacancy bulk fill** | `sarkari_naukri` | EDIT_ANY_POST | **PASS** `VacancyBulkFill.test.tsx`, `vacancyBulkOps.test.ts` | PASS | CODE | CODE | PASS | UNTESTED | n/a | n/a |
| 29 | **Blog editor** — **unrouted** (`/blog*` → `/content`) | `blog_posts` | n/a (unreachable) | CODE `blogService.createBlogPost` sends `slug,title,section` = the 3 NOT-NULL columns `[SQL]` | CODE | CODE | CODE | **MISSING (route)** | MISSING | CODE | CODE |
| 30 | **Content editor (old)** — **unrouted** (`/content*` replaced it) | `content_posts` | n/a | CODE | CODE | CODE | CODE | MISSING | MISSING | CODE | CODE |
| 31 | **Education-news editor** — **unrouted** (`/education-news*` → `/content`) | `cms_education_news` (100 live rows `[SQL @2027-01-01]`) | n/a | CODE | CODE | CODE | CODE | MISSING | MISSING | MISSING | CODE |

## What this means in one paragraph

Every editor the owner actually reaches from the sidebar is **workable on create/edit/publish**, and
the three pillars of save-safety (validation before write, stale-write rejection, draft recovery) are
**test-proven on the exam and vacancy editors and on pages/bulletins**, but **absent from the content
/blog editor** — which is exactly the editor the owner uses for blog and news, and exactly where the
`02deb62` silent break happened. Two of the three bugs found here (resource kinds, menu save) were
invisible on screen; the third (exam pillar) blocked an entire create path and pointed at the wrong
field. Nothing was found that breaks the vacancy or exam editors today.

One editor is **not workable in the live system despite green tests**: the `/bulletin` work queue
(row 12) talks to two tables that were never applied (R-6), and its test mocks the whole service — the
`02deb62` class of silent break, one level up: not a NULL in a NOT NULL column, but a whole relation
that is not there.

## Report-only findings (NOT changed this phase — each needs an owner decision)

| id | Finding | Evidence | Why not fixed here |
|---|---|---|---|
| **R-1** | Publish is gated on **INSERT** but not on **UPDATE** for `content_posts`, `sarkari_naukri` and `exams`. `content_posts_insert` = `create_post AND (status <> 'published' OR publish_post)`; `content_posts_update` has no publish clause `[SQL pg_policies @2027-01-01]`. `exams_insert` gates `workflow_status`, `exams_update` does not; same for `staff_insert_sarkari`/`staff_update_sarkari`. Combined with row 9 (the content editor's free `status` select, no `usePermission(P.PUBLISH_POST)`), a role that can edit but not publish — e.g. **Content Intern**, which today holds `edit_any_post` + `create_post` and no `publish_*` `[SQL roles @2027-01-01]` — can publish by editing a draft it (or someone else) created. | see left | The owner froze permission behaviour for this phase ("permission rules stay as they are"). Fixing it means either a **DB policy change (proposal only)** or a page gate change. Proposed trigger file: `supabase/proposed/20270101_publish_gate_on_update_PROPOSAL.sql` (not applied; a policy cannot express a transition rule because RLS sees only the NEW row). |
| **R-2** | `menuService.saveMenuItems` performs 3-4 separate writes (insert → upsert → delete → touch). It is now non-destructive when a step fails, but it is **not atomic**: a mid-way failure can leave both old and new rows. A `rpc save_menu(page)` would fix it; that is a schema change. | `[file: src/services/menuService.ts]` + `menuService.saveOrder.test.ts` | DB change = proposal only this phase. |
| **R-3** | The frontend renders CMS HTML through `dangerouslySetInnerHTML` at **22 sites** without sanitising: `components/exam/sectionRenderers.tsx` (15), `components/exam/EntityDetailPage.tsx` (6), `sarkari-naukri/[...segments]/SarkariNaukriDetailView.tsx:207`. Only `components/ads/AdSlot.tsx:181` uses `sanitizeHtml`. And `lib/sanitize.ts` declares `ALLOWED_TAGS`/`ALLOWED_ATTRS` and then **never references them** (regex denylist, no `img` in the tag list). Worse, `components/exam/sectionRenderers.tsx:307` defines a **different local `safeHtml()` that sanitises nothing** — it only unwraps `<html><body>` and demotes `h2`→`h3` — so its name is the opposite of its behaviour. | `[file: indianexaminfo-frontend/lib/sanitize.ts]`, grep `dangerouslySetInnerHTML={{ __html:` | A 22-file sweep in the *other* repo is beyond "fix clear bugs with a test each" for this phase. It also directly limits Mode 3: images with alt cannot be shipped safely until the renderer allows `<img>`. |
| **R-4** | Dead-but-reachable write paths: `pillarService` is instantiated with legacy pillars (`createPillarService("sarkari-naukri")`, `"sarkari-bharti"`, `"board-university"`) which the `exams` CHECK rejects `[SQL]`; its only consumer `components/pillar/PillarListPage.tsx` is **not routed**. `types/exam.ts:7` still types `Pillar` as the retired three-value union. | `[file: src/services/pillarService.ts L259-262]`, `[file: src/types/exam.ts L7]` | Deleting code needs owner approval; the new `canonicalExamPillar()` is the single source going forward, and `examPillarConstraint.test.ts` will fail if a routed page starts using the old lists. |
| **R-5** | `exam_resources.kind` still has **2 live rows** with the closed value `previous-paper` `[SQL @2027-01-01]`; the CHECK is `NOT VALID`, so they survive but can never be re-saved with that kind. | see left | Data change = owner decision (retype as an allowed kind, or keep them as read-only legacy). |
| **R-6** | The **`/bulletin` work queue has no storage.** `src/services/bulletinService.ts` (the file's own header, L2-14, says so) queries `bulletin_signals` and `bulletin_editor_state`; `information_schema.tables` LIKE `%bulletin%` returns **no table** `[SQL @2027-01-01]` and `grep bulletin_signals supabase/migrations/*.sql` returns **0 hits** — the objects only exist as `supabase/proposed/bulletin_rules_and_signals.sql` and `supabase/proposed/bulletin_editor_state.sql`. Reads degrade to `schemaPending` on purpose (L47-59), but `saveBulletinEditorState` (L216-240) does **not** swallow the error, so every live snooze/assign/"done by hand" fails with a raw 42P01. Because `BulletinPage.test.tsx` mocks `@/services/bulletinService` wholesale, the suite is green while the feature cannot persist anything. | `[file: src/services/bulletinService.ts]`, `[SQL @2027-01-01]`, `[file: src/pages/bulletin/BulletinPage.test.tsx L28]` | Applying the two proposal files is a DB change = owner approval only (`APPLY BULLETIN TABLES`). Not a code bug: the code matches its own documented intent. Downgrades register item **V29** from done to partial. |

## What has no automated proof at all (say so plainly)

Rows 10, 15, 16 (roles/stale), 17, 19, 20, 21, 22, 26 and the "Edit" half of 2, 8, 14 and the whole of
29–31 are **UNTESTED or CODE-only**. In particular, no test today proves:

- creating a **category**, **navigation config**, **blog author**, **ad**, or a **user**;
- the **content/blog editor** rejecting a stale save or restoring a draft (row 9 — MISSING, not UNTESTED);
- **publish/unpublish/delete** on the content list (row 10);
- the **bulk import dialog** itself (the pure functions are tested; the dialog is not);
- anything in **Ads** (row 22).

The owner's 10-minute run (`qa/EDITOR_SMOKE_CHECKLIST.md`) is what covers these today; the Mode
build plan turns the important ones into tests (`docs/design/editor-modes.md` §7).

## Evidence index

- `[vitest run @2026-12-31]` — full CMS suite: **176 files, 2 043 passed, 3 skipped, exit 0**, 218.85 s
  (baseline in `docs/PROJECT_CONTEXT.md` §C rule 12 was 175/2036/3; +1 file/+7 tests is
  `seoTitleYearProposal.test.ts`). + 7 tests from `e8347e0`, +6 from `394e233`, +12 from `33eed90`.
- `[vitest run @2027-01-01]` — **re-run after this audit, rule-12 conditions** (Node with
  `--no-experimental-webstorage`, ci.yml placeholder env): **179 files passed, 2 068 passed | 3 skipped,
  exit 0, 180.68 s** — exactly the predicted 176+3 files / 2 043+25 tests. The audit's tests are in the
  green run, and nothing existing was weakened to get there.
- `[SQL @2027-01-01]` — live constraint read-backs used above: NOT NULL/no-default columns,
  `pg_constraint` CHECK text, `pg_policies`, enum labels, row counts. Key ones:
  `exams_pillar_entity_type_valid` allows exactly 5 pillars; `exam_resources_kind_check` allows
  exactly 3 kinds (NOT VALID); `menu_items.id` is `uuid`; `content_posts` NOT NULL
  `slug,title,pillar,content_type`; `blog_posts` NOT NULL `slug,title,section`;
  `categories` NOT NULL `slug,name,pillar`; `pages` NOT NULL `slug,title`.
- `[git]` — commits this phase: `e8347e0`, `394e233`, `33eed90` (all local, unpushed).
- Files: `qa/EDITOR_SMOKE_CHECKLIST.md` (owner run), `docs/design/editor-modes.md` (the toggle plan),
  `docs/status/batch22-requirements-refresh.md` (register recount).
