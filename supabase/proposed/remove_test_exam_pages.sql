-- ══════════════════════════════════════════════════════════════════════════════
-- PREPARED — DO NOT RUN until the owner types "REMOVE TEST PAGES".
--
-- Deletes EXACTLY the five reference TEST records created for the "reference test
-- exam pages" task and all their children. It targets ONLY rows whose slug starts
-- with `zz-test-` (and the recorded exam ids below). It never touches real content.
--
-- Live counts at seed time (2026-10-22): exams=5, exam_editions=10,
-- content_posts=29, exam_syllabus_subjects=0, exam_resources=0.
--
-- Recorded ids (children deleted first, then the exam):
--   entrance    exam 11111111-1111-4111-8111-111111111111  editions 22222222-…, 33333333-…
--   government  exam 44444444-4444-4444-8444-444444444444  editions 55555555-…, 66666666-…
--   govt-vacancy exam 77777777-7777-7777-8777-777777777777 editions 88888888-…, 99999999-…
--   board       exam cccccccc-cccc-4ccc-8ccc-cccccccccccc   editions dddddddd-…, eeeeeeee-…
--   university  exam aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee   editions bbbbbbbb-cccc-…, cccccccc-dddd-…
-- ══════════════════════════════════════════════════════════════════════════════

BEGIN;

-- 1) exam-linked updates (all seeded posts use zz-test- slugs)
DELETE FROM public.content_posts
 WHERE slug LIKE 'zz-test-%'
    OR exam_id IN (SELECT id FROM public.exams WHERE slug LIKE 'zz-test-%');

-- 2) editions (children of the exams)
DELETE FROM public.exam_syllabus_subjects
 WHERE exam_id IN (SELECT id FROM public.exams WHERE slug LIKE 'zz-test-%');
DELETE FROM public.exam_resources
 WHERE exam_id IN (SELECT id FROM public.exams WHERE slug LIKE 'zz-test-%');
DELETE FROM public.exam_editions
 WHERE exam_id IN (SELECT id FROM public.exams WHERE slug LIKE 'zz-test-%');

-- 3) the exams themselves (clears the current_edition_id FK cycle first)
UPDATE public.exams SET current_edition_id = NULL
 WHERE slug LIKE 'zz-test-%';
DELETE FROM public.exams
 WHERE slug LIKE 'zz-test-%';

-- Verify (expect all zeros) before committing:
--   SELECT count(*) FROM public.exams WHERE slug LIKE 'zz-test-%';
COMMIT;

-- ============================================================================
-- PREFLIGHT REFRESH — 2027-01-01, read-only, nothing executed. This is what the
-- DELETE above would touch, measured today rather than at seed time.
--
-- The five rows (all published, created 2026-10-22):
--   zz-test-entrance-exam    11111111-1111-4111-8111-111111111111  entrance-exam
--   zz-test-government-exam  44444444-4444-4444-8444-444444444444  government-exam
--   zz-test-govt-vacancy     77777777-7777-7777-8777-777777777777  govt-vacancy
--   zz-test-board-exam       cccccccc-cccc-4ccc-8ccc-cccccccccccc  board-exam
--   zz-test-university-exam  aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee  university-exam
--
-- Children, by the real FK graph (pg_constraint, confdeltype):
--   table                     on delete   rows today
--   exam_editions             CASCADE         10    (2 each)  ← destroyed by the DELETE
--   exam_resources            CASCADE          0
--   exam_syllabus             CASCADE          0
--   exam_syllabus_subjects    CASCADE          0
--   content_posts             SET NULL        29    (27 published + 2 draft: 3 / 11 / 8 / 4 / 3)
--   menu_items                SET NULL          0
--   taxonomy_nodes            SET NULL         0
--   (exam_derived_status, exam_content_types_with_data are VIEWS, not rows.)
--   Reference point: content_posts ALREADY holds 112 rows with exam_id NULL, so a bare
--   DELETE of the exams would quietly add 29 more orphans. Step 1 of this file deletes the
--   posts first, which is why the order matters and must not be reordered.
--
-- Inbound links / indexing:
--   content_posts whose BODY mentions zz-test and whose slug is not a zz-test post ... 0
--   blog_posts mentioning zz-test ..................................................... 0
--   pages mentioning zz-test .......................................................... 0
--   sitemap (<loc> entries containing zz-test) ........................................ 0  (measured live 2026-12-31;
--     app/sitemap.ts excludes them by the TEST_SLUG_PREFIX rule, not by luck)
--   BUT all five category-shaped URLs still answer 200 with `index, follow` and a
--   self-canonical (measured live 2026-12-31):
--     /admission/management/zz-test-entrance-exam
--     /sarkari-naukri/central-government-jobs/zz-test-government-exam
--     /sarkari-naukri/agriculture-recruitment/zz-test-govt-vacancy
--     /board-exam/state/up-board/zz-test-board-exam
--     /university-exam/state-university/zz-test-university-exam
--   Nothing on the site links to them (no nav item, no related-vacancy card — every
--   production surface filters the prefix out), so the only fallout is in Google's index
--   if a crawler found them anyway. Check Search Analytics for these five paths before
--   and after; a 404 is the intended answer, and no redirect is being added for them.
--
-- Code that breaks (it navigates to those URLs; it is QA tooling, not the product):
--   indianexaminfo-frontend/qa/parity/live-check.mjs       (8 refs)
--   indianexaminfo-frontend/qa/parity/shots-test-pages.mjs (7 refs)
--   indianexaminfo-frontend/qa/parity/crawl-test-tabs.mjs  (6 refs)
--   indianexaminfo-frontend/qa/parity/heading-audit.mjs    (5 refs)
-- Every OTHER zz-test reference (54 matches / 18 files on the frontend, 45 / 17 on the CMS)
-- is an EXCLUSION — lib/testContent.ts TEST_SLUG_PREFIX, app/sitemap.ts,
-- lib/sarkari/relatedVacancies.ts, the social-pipeline guards, and tests that invent their
-- own in-memory `zz-test-` rows. None of them reads these five database rows, so deleting
-- the rows cannot break a unit test.
--
-- ARCHIVE instead of DELETE (the reversible option, and what to expect from it):
--   UPDATE public.exams SET workflow_status = 'archived' WHERE slug LIKE 'zz-test-%';
--   The trigger derive_is_published_from_workflow() sets is_published = (workflow_status =
--   'published'), so the flip to 'archived' writes is_published = false. The anon SELECT
--   policy `public_read_published_exams` is `is_published = true`, which is the ONLY reason a
--   draft stops rendering — no route checks isPublished itself. So archiving makes
--   getExamBySlug return null and each of the five pages 404, keeps every child row, and is
--   one UPDATE to undo. It does NOT remove the records from the CMS for staff (the
--   staff_read_exams_rbac policy still shows them), and the 29 posts keep their exam_id.
--   DELETE is permanent for the 10 editions; ARCHIVE is not.
--
-- WHAT ARCHIVING ALONE LEAVES PUBLIC (code-read 2027-01-01, frontend).
--   No public content_posts read joins the parent exam's published flag. All twelve
--   queries in services/contentPostService.ts filter `content_posts.status = 'published'`
--   on the post itself; the exam appears only as a PostgREST embed
--   (EXAM_EMBED, line 21-22 — slug/pillar/is_verified/category, never is_published).
--   What that means per surface:
--     * Home ticker + home bulletin cells — HIDDEN. mapRow leaves examSlug/examPillar null
--       when the embedded exam disappears under RLS, and lib/exam/updateFeed.ts#isLinkable
--       requires both, so tickerPool (B3) drops the row. Caveat: a post with
--       section='bulletin' AND a sourceLink/relatedVacancySlug passes isPublicBulletin without
--       an exam, so it would still show. Whether any of these 29 is such a bulletin:
--       UNKNOWN from repo — preflight it:
--         SELECT count(*) FROM public.content_posts
--          WHERE (slug LIKE 'zz-test-%' OR exam_id IN (SELECT id FROM public.exams WHERE slug LIKE 'zz-test-%'))
--            AND section = 'bulletin' AND status = 'published';
--     * The exam's own module tabs (getContentPostsByExam) — UNREACHABLE, because every one of
--       those URLs is nested under the exam page, which now 404s.
--     * Nav, hubs, search, related vacancies, /api/feed (RSS), /sitemap.xml,
--       /news-sitemap.xml — HIDDEN. Eight of the twelve getters wrap the result in
--       excludeTest() and the nav/sitemap/news-sitemap/RSS readers apply the same
--       `zz-test-` rule (lib/testContent.ts is the one definition; seeded posts all carry it,
--       see the note at the top of this file).
--     * /news/[slug] — **STILL 200**. app/(public)/news/[section]/page.tsx:147 calls
--       getContentPostBySlug, which applies no test-slug rule and no exam check, and renders the
--       post inline. That is the one public surface archiving does not close. It is noindex
--       (lib/seo/metadata.ts keys off isTestSlug) and unlinked, but it is served.
--       Mechanism proven by public GET on an unrelated post 2027-01-01:
--       `curl -s https://www.indianexaminfo.com/news/samavesh-portal` -> 200 and the article body
--       renders, while its <title> is the site default (that branch does not build per-post
--       metadata — separate, report-only observation).
--   Smallest complete change, IF archive is chosen — one extra statement (it is NOT part of the
--   DELETE below, which already removes the posts by the same WHERE):
--     UPDATE public.content_posts SET status = 'draft'
--      WHERE slug LIKE 'zz-test-%'
--         OR exam_id IN (SELECT id FROM public.exams WHERE slug LIKE 'zz-test-%');
--   Preflight first and expect 29 rows / 27 of them published `[SQL @2027-01-01]`:
--     SELECT count(*), count(*) FILTER (WHERE status = 'published') FROM public.content_posts
--      WHERE slug LIKE 'zz-test-%'
--         OR exam_id IN (SELECT id FROM public.exams WHERE slug LIKE 'zz-test-%');
--   Do NOT instead add an isTestSlug() 404 to getContentPostBySlug: lib/testContent.ts states the
--   rule deliberately — reference pages stay reachable by direct URL for the owner, excluded from
--   every aggregate. The rows should stop being published, not gain a new special case.
--
-- OWNER'S WORD REQUIRED: "REMOVE TEST PAGES". Say "archive the test pages" instead if the
-- reversible path above is what you want.
-- ============================================================================

