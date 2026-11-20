-- N27 PROPOSAL — NDA (I) 2027 cycle: create the HOLDER edition row
-- Owner batch 12, Phase N27. *** NOT APPLIED. *** Nothing in this file has
-- been run against the live database.
-- ============================================================================
--
-- WHAT THIS DOES
--
--   Inserts ONE row into public.exam_editions: a 2027 cycle on the existing
--   published `nda-exam` entity. It carries NO dates, NO vacancy, NO
--   eligibility and NO content flags. It is a holder for the next cycle, so
--   the 2027 edition the editor will fill has a stable identity (and a stable
--   edition id) before a single date is known.
--
--   year          2027
--   session       'main'          (the only session value 412/412 rows use)
--   edition_label 'NDA 2027'      (matches the 2026 row's 'NDA 2026' pattern)
--   is_current    false           (2026 stays the live cycle; see below)
--   status        'upcoming'
--   dates         '[]'            (empty, not "dates awaited" text)
--   flags         all false
--
-- LIVE STATE THIS WAS WRITTEN AGAINST (read-only probe, 2026-11-20)
--
--   Whole table:  412 exam_editions rows, 412 with session = 'main',
--                 404 with is_current = true, max(year) = 2027, and exactly
--                 4 rows already in 2027 (ibps-clerk, rrb-ntpc,
--                 up-board-class-10, up-deled-entrance) — none of them NDA.
--
--   The `nda-exam` entity (the only PUBLISHED row of the three NDA slugs):
--
--     exams.slug                          nda-exam
--     exams.id                            4d89b138-74fd-475d-b691-1b4811bd9156
--     exams.pillar                        government-exam
--     exams.workflow_status               published
--     exams.category (categories.slug)    defence
--     exams.current_edition_id            8c2c258f-d6e5-4e60-9e30-a1db13224ed2
--
--   Its editions — ONE today:
--
--     edition_id                            year  session  edition_label  current  dates  status
--     8c2c258f-d6e5-4e60-9e30-a1db13224ed2  2026  main     NDA 2026       true     6      upcoming
--
--   The other two NDA slugs are ARCHIVED retire-losers that 308 to nda-exam,
--   each with its own 2026 edition (untouched by this file):
--
--     nda        (archived, entrance-exam) 2026 main '2026'          6 dates  current
--     upsc-nda   (archived, government-exam) 2026 main 'UPSC NDA 2026' 2 dates current
--
--   So: no NDA edition exists for 2027 anywhere, and the nda-exam entity has
--   exactly one edition. After this file it has two.
--
-- WHY is_current STAYS false
--
--   is_current is the ONLY lifecycle authority in this codebase (the CORE
--   INVARIANT: a year is a LABEL, not a timeline position — lib/exam/
--   editions.ts). Flipping it here would move exams.current_edition_id to a
--   row with no data, and the main page's title year, its section content and
--   the frontend cache tag would all follow a cycle that does not exist yet.
--   Moving the pointer is a separate, later decision ("make 2027 current"),
--   taken when the 2027 dates are known — not part of creating the holder.
--
-- URL: NOTHING NEW BECOMES INDEXABLE
--
--   The row's year URL would be
--     /sarkari-naukri/defence/nda-exam/2027
--   and it does NOT become a live page: resolveEditionYear() (services/
--   examService.ts) returns notfound for a NON-CURRENT edition with no
--   content, and getEditionSitemapEntries() emits a year URL only for a
--   non-current edition WITH content. An empty holder therefore 404s, is not
--   in the sitemap, and produces no switcher pill (buildEditionContext drops
--   editions that are neither current nor hasContent). The exam's own page,
--   its canonical (/sarkari-naukri/defence/nda-exam), its title and its slug
--   are all untouched.
--
--   Consequence to accept deliberately: until someone fills 2027, that year
--   URL is a 404. That is the correct state — an empty page would be worse.
--
-- THE I / II SPLIT
--
--   NDA runs two papers inside ONE edition row, carried by the `stage_label`
--   key of each `important_dates` element — there is no per-session edition
--   row anywhere (412/412 rows are session = 'main'). The 2026 row already
--   does exactly this: 6 elements, with stage_label 'NDA I' / 'NDA II' /
--   '' per entry (see the pre-flight listing in 20261108_nda_dates_PROPOSAL.sql).
--   This file adds NO date elements; when they are added, they follow the same
--   shape. Nothing about I/II is encoded on the new row itself.
--
-- NO VERIFIED FLAG
--
--   exam_editions has no `verified` column. The honesty flag lives per entry
--   inside important_dates ("verified": true/false), and this row has no
--   entries, so there is nothing to set — and nothing here may ever be
--   pre-marked verified.
--
-- HOW TO CHECK IT WORKED AFTER APPLYING
--
--   1. the pre-flight below must print ONE row (2026) before the insert and
--      TWO rows after it;
--   2. the verify SELECT must show year 2027 / session main / 'NDA 2027' /
--      is_current false / 0 date elements / all flags false;
--   3. exams.current_edition_id must STILL be 8c2c258f-... and
--      exams.updated_at must be unchanged (this file writes only exam_editions);
--   4. the frontend main page /sarkari-naukri/defence/nda-exam renders as it
--      did — same title, same canonical, no new edition pill;
--   5. /sarkari-naukri/defence/nda-exam/2027 answers 404 (expected, above).
--
-- ROLLBACK: at the bottom, guarded on the row still being empty and
-- unreferenced. Safe to run any time before content is attached to it.
--
-- Waiting for the owner's word: "APPLY NDA 2027 EDITION".

BEGIN;

-- ── PRE-FLIGHT 1: the anchor. Must return exactly one row. ────────────────
SELECT e.id AS exam_id, e.slug, e.pillar, e.workflow_status,
       c.slug AS category_slug, e.current_edition_id
  FROM public.exams e
  LEFT JOIN public.categories c ON c.id = e.category_id
 WHERE e.id = '4d89b138-74fd-475d-b691-1b4811bd9156'
   AND e.slug = 'nda-exam';

-- ── PRE-FLIGHT 2: what editions this entity has right now (expect 1 row). ──
SELECT x.id AS edition_id, x.year, x.session, x.edition_label, x.is_current,
       x.status::text AS status, x.notification_date,
       jsonb_array_length(x.important_dates) AS date_elements
  FROM public.exam_editions x
 WHERE x.exam_id = '4d89b138-74fd-475d-b691-1b4811bd9156'
 ORDER BY x.year DESC, x.session;

-- ── THE CHANGE: one guarded, idempotent insert. ───────────────────────────
-- The WHERE EXISTS is the guard: if this uuid is ever not the published
-- nda-exam entity, the statement inserts NOTHING instead of attaching a 2027
-- cycle to the wrong exam. ON CONFLICT (exam_id, year, session) is the
-- existing uq_exam_edition_year_session constraint, so re-running this file
-- is a no-op rather than a second-cycle duplicate.
INSERT INTO public.exam_editions (
  exam_id, year, session, edition_label, is_current, status,
  notification_date, important_dates, eligibility, vacancy, application_fee, age_limit,
  has_notification, has_application, has_admit_card, has_syllabus,
  has_answer_key, has_result, has_cutoff, has_counselling
)
SELECT
  '4d89b138-74fd-475d-b691-1b4811bd9156'::uuid,
  2027,
  'main',
  'NDA 2027',
  false,
  'upcoming'::edition_status,
  NULL,                 -- no notification date known
  '[]'::jsonb,          -- no date elements: nothing to claim, nothing to verify
  '{}'::jsonb,
  NULL,
  '{}'::jsonb,
  NULL,
  false, false, false, false, false, false, false, false
WHERE EXISTS (
  SELECT 1
    FROM public.exams e
   WHERE e.id = '4d89b138-74fd-475d-b691-1b4811bd9156'
     AND e.slug = 'nda-exam'
     AND e.pillar = 'government-exam'
     AND e.workflow_status = 'published'
)
ON CONFLICT (exam_id, year, session) DO NOTHING;
-- Expected: INSERT 0 1 the first time; INSERT 0 0 on any re-run.

-- ── VERIFY: the entity now has two editions, the new one empty. ────────────
SELECT x.id AS edition_id, x.year, x.session, x.edition_label, x.is_current,
       x.status::text AS status, x.notification_date,
       jsonb_array_length(x.important_dates) AS date_elements,
       x.vacancy, x.has_notification, x.has_application, x.has_result
  FROM public.exam_editions x
 WHERE x.exam_id = '4d89b138-74fd-475d-b691-1b4811bd9156'
 ORDER BY x.year DESC, x.session;
-- Expected: 2 rows — 2027 / main / 'NDA 2027' / false / upcoming / NULL /
-- 0 dates / NULL vacancy / all flags false, and the unchanged 2026 row.

-- ── VERIFY 2: the live cycle did not move. ────────────────────────────────
SELECT e.id AS exam_id, e.current_edition_id,
       (e.current_edition_id = '8c2c258f-d6e5-4e60-9e30-a1db13224ed2'::uuid) AS still_2026
  FROM public.exams e
 WHERE e.id = '4d89b138-74fd-475d-b691-1b4811bd9156';
-- Expected: still_2026 = true.

COMMIT;

-- ============================================================================
-- OPEN ITEMS — nothing below is part of the change above
-- ============================================================================
--
-- O1  The holder is empty by design. Filling it (notification date, NDA I and
--     NDA II exam dates, eligibility, fee, vacancy) is the owner's editorial
--     task and needs the official UPSC notice — the same gate the 2026 dates
--     are still waiting on (20261108_nda_dates_PROPOSAL.sql, item U1).
--
-- O2  Making 2027 current (is_current = true, which also moves
--     exams.current_edition_id) changes the main page's title year, content
--     and cache tag. Separate decision, separate file, after O1.
--
-- O3  Until O1 lands, /sarkari-naukri/defence/nda-exam/2027 is a 404. That is
--     deliberate (see "URL: NOTHING NEW BECOMES INDEXABLE"). Do not add it to
--     any sitemap or link block in the meantime.
--
-- O4  The archived `nda` and `upsc-nda` rows keep their own 2026-only
--     editions. This file does not touch them and does not create 2027
--     holders for them: they are retire-losers, and a second 2027 label on a
--     dead record would be a duplicate signal the redirect cannot fix.
--
-- ============================================================================
-- ROLLBACK — removes exactly the row this file creates. Run separately, never
-- in the same transaction as the change above.
-- ============================================================================
-- BEGIN;
-- DELETE FROM public.exam_editions x
--  WHERE x.exam_id = '4d89b138-74fd-475d-b691-1b4811bd9156'
--    AND x.year = 2027
--    AND x.session = 'main'
--    AND x.is_current = false
--    AND jsonb_array_length(x.important_dates) = 0     -- still empty
--    AND NOT EXISTS (                                   -- nothing attached yet
--          SELECT 1 FROM public.content_posts p
--           WHERE p.exam_edition_id = x.id
--        );
-- -- Expected: DELETE 1
-- COMMIT;
