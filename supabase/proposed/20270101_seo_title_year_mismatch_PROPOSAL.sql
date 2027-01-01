-- ============================================================================
-- 20270101_seo_title_year_mismatch_PROPOSAL.sql — five stored seo_titles still
-- advertise a year that is not the record's current edition year.
--
-- PROPOSAL ONLY. NOT APPLIED. Nothing here has been run except the SELECTs, which
-- are read-only. It waits for the owner's word: APPLY SEO TITLE FIXES.
-- This is a data UPDATE, not a schema migration: dashboard SQL editor, or an
-- explicit apply_migration if the owner wants it in the history.
--
-- WHY (measured against the live database on 2027-01-01, project cwbhhcqsrbuoybeaondk)
--   `exams.seo_title` is passed to <title> verbatim (indianexaminfo-frontend
--   lib/seo/metadata.ts, "passes seo_title straight through"), while the on-page H1 is
--   composed from name + exam_editions.year. So when the edition rolls and the stored
--   title does not, the SERP snippet and the page disagree. Exactly FIVE published rows
--   disagree today — one scan of the whole table, not a spot check:
--
--     with t as (… published rows with a stored seo_title and a current edition …)
--     select … where (regexp_match(seo_title,'.*(20[0-9]{2})'))[1]::int <> cur_ed_year
--       → 5 rows. Denominator and the 399-row fingerprint are stated just below.
--
--   slug                 pillar           cur_ed_year  title says  name
--   up-board-class-10    board-exam             2027        2026    … (no trailing year)
--   up-deled-entrance    entrance-exam          2027        2026    … (no trailing year)
--   rrb-ntpc             government-exam        2027        2026    … (no trailing year)
--   rrb-alp              government-exam        2026        2024    … (no trailing year)
--   rrb-je               government-exam        2026        2024    … (no trailing year)
--
--   Denominator, so "five" means something: of the 397 published exams, 394 have BOTH a
--   stored seo_title and a current edition (0 published rows lack a current edition; 3 have
--   no stored title, so their <title> is generated and cannot rot this way). Of those 394,
--   389 agree and 5 do not. The scan takes the LAST year in the title, which is why a title
--   legitimately naming two cycles is not a false positive.
--
-- OVERLAP WITH supabase/proposed/20261201_evergreen_names_PROPOSAL.sql — the question
-- the owner asked, answered by a read-only SELECT on 2027-01-01:
--
--   evergreen population (name ends in a year, exclusions applied) ......... 121
--   seo_title mismatch rows (this proposal) .................................   5
--   rows present in BOTH ....................................................   0
--   evergreen rows whose OWN seo_title year is stale .........................   0
--
--   Zero overlap, and it is structural, not coincidental: the evergreen UPDATE requires
--   `e.name ~ '(20[0-9]{2})$'` and none of these five names ends in a year (checked per
--   row below), so the evergreen proposal never matches them; and the evergreen proposal
--   writes exams.name ONLY — its own scope note reads "Nothing in this file touches: slug,
--   short_name, seo_title, seo_description, canonical_url, …". The two proposals
--   are therefore independent; either may be applied first.
--
-- WHAT EACH AFTER-VALUE DOES (and does not) claim
--   * up-deled-entrance, up-board-class-10, rrb-alp, rrb-je: the year token is swapped and
--     EVERY OTHER BYTE of the string is preserved. For up-deled-entrance the old year is
--     pure rot — the record has exactly one edition, 2027, so no page exists for 2026.
--   * rrb-ntpc: the year would become 2027, but "11,558 Vacancies" belongs to the 2026
--     edition (exam_editions.vacancy: 11558 for 2026, NULL for the current 2027 row). Pairing
--     2027 with 11,558 would invent a fact, so the count is replaced by the neutral word
--     "Vacancy". Length 58 chars, still under 60.
--   * rrb-alp / rrb-je keep the phrase "Apply Online" untouched. NOTE FOR THE OWNER: the
--     2026 editions behind them have has_application = false and (rrb-alp) no notification
--     date, so that phrase was already an unverified claim before this file; the year swap
--     neither creates nor fixes it. Drop those two lines from the VALUES list to apply only
--     the three rollovers.
--   * MEASURED, pre-existing: rrb-alp and rrb-je are 71 characters in BOTH the before- and the
--     after-value, i.e. already past the ~60-char SERP display cut-off. The year swap keeps
--     the length byte-for-byte; shortening them is a separate editorial decision and is
--     deliberately NOT done here.
--   * The historical edition pages are unaffected: rrb-ntpc's and up-board-class-10's 2026
--     editions keep their own exam_editions.seo_title, which is what serves /2026 URLs.
--   * NOT in scope here, but measured: all five rows ALSO carry the stale year in
--     seo_description ("RRB ALP Recruitment 2024 …", "UP Board High School (Class 10)
--     Examination 2026 - 30 lakh+ students.", …). This file changes seo_title only, because
--     that is what the owner asked for. A second proposal should follow if the descriptions
--     are to move too.
--
-- HOW TO RUN: STEP 0 (preflight) → the guarded UPDATE → VERIFY, in one session. If STEP 0
--   refuses, do not edit STEP 0 to make it pass; re-derive the after-values.
--
-- ROLLBACK: the block at the bottom puts every one of the five strings back by exact slug,
--   guarded on the after-value, so it is safe to run twice and cannot touch a row that has
--   since been edited in the CMS. No backup table is needed — five literals are the backup.
--
-- INTEGRITY
--   Manifest fingerprint — sha256 over the five `slug|before|after` triples joined by ',',
--   sorted by slug (659 bytes, computed with pgcrypto in the live database on 2027-01-01):
--     336f6299b80df55fff1d68751e3e7052b9c50b3a2eb5c0877deab11a039329f5
--   STEP 0 recomputes it and refuses if the file and the table have drifted apart.
--   The SHA-256 of this FILE is carried in docs/PROJECT_CONTEXT.md (proposals ledger) and in
--   the commit message that introduces it
--   (Get-FileHash -Algorithm SHA256 supabase/proposed/20270101_seo_title_year_mismatch_PROPOSAL.sql).
--   src/lib/exams/seoTitleYearProposal.test.ts re-checks the manifest, both fingerprints, the
--   guards and the proof block in CI, so an edit to this file cannot drift silently.
-- ============================================================================


-- ── STEP 0 · PRE-FLIGHT (read-only; run first, expect the printed contract) ───
-- Expect: manifest_matches = true, the_five = 5, slug_duplicates = 0,
--         published = 5, outside_fingerprint_unchanged = true,
--         rows_that_will_actually_change = 5 (it is 0 if the fix is already applied —
--         that is the idempotency case, not an error).
with m(slug, before_title, after_title) as (values
  ('rrb-alp',
   'RRB ALP Recruitment 2024: Apply Online for Assistant Loco Pilot Vacancy',
   'RRB ALP Recruitment 2026: Apply Online for Assistant Loco Pilot Vacancy'),
  ('rrb-je',
   'RRB JE Recruitment 2024: Apply Online, Eligibility, Syllabus, Exam Date',
   'RRB JE Recruitment 2026: Apply Online, Eligibility, Syllabus, Exam Date'),
  ('rrb-ntpc',
   'RRB NTPC 2026 - 11,558 Vacancies, Notification & Dates',
   'RRB NTPC 2027 - Notification, Vacancy, Eligibility & Dates'),
  ('up-board-class-10',
   'UP Board Class 10 Exam 2026 - Date Sheet & Result',
   'UP Board Class 10 Exam 2027 - Date Sheet & Result'),
  ('up-deled-entrance',
   'UP Diploma in Elementary Education Entrance 2026',
   'UP Diploma in Elementary Education Entrance 2027')
)
select
  (select encode(digest(string_agg(slug || '|' || before_title || '|' || after_title, ',' order by slug), 'sha256'), 'hex')
     from m) = '336f6299b80df55fff1d68751e3e7052b9c50b3a2eb5c0877deab11a039329f5'
        as manifest_matches,
  (select count(*) from m) as the_five,
  (select count(*) from (select slug from public.exams where slug in (select slug from m)
                          group by slug having count(*) > 1) d) as slug_duplicates,
  (select count(*) from public.exams e join m on m.slug = e.slug
    where e.is_published and e.workflow_status = 'published') as published,
  -- the whole-table fingerprint of every row this proposal must NOT touch
  (select encode(digest(coalesce(string_agg(coalesce(e.seo_title,'<null>'), chr(31) order by e.slug),''),
                        'sha256'), 'hex')
     from public.exams e where e.slug not in (select slug from m))
        = '4437e6900bf088576e87080043c334afde4f45fd244c3f0925761671e3667908'
        as outside_fingerprint_unchanged,
  (select count(*) from public.exams e join m on m.slug = e.slug
     where e.seo_title is distinct from m.after_title) as rows_that_will_actually_change,
  (select count(*) from public.exams e join m on m.slug = e.slug
     where e.seo_title = m.before_title) as rows_still_at_the_recorded_before_value;


-- ── THE CHANGE (guarded, idempotent) ─────────────────────────────────────────
-- The WHERE re-checks the value this proposal was written against. A row whose title
-- moved in the CMS between now and then is SKIPPED, not overwritten. A re-run changes 0
-- rows. Nothing else in the statement can reach another row: the join is on slug, the
-- value is compared literally, and only seo_title is assigned.
BEGIN;

UPDATE public.exams e
   SET seo_title = m.after_title
  FROM (
    values
      ('rrb-alp',
       'RRB ALP Recruitment 2024: Apply Online for Assistant Loco Pilot Vacancy',
       'RRB ALP Recruitment 2026: Apply Online for Assistant Loco Pilot Vacancy'),
      ('rrb-je',
       'RRB JE Recruitment 2024: Apply Online, Eligibility, Syllabus, Exam Date',
       'RRB JE Recruitment 2026: Apply Online, Eligibility, Syllabus, Exam Date'),
      ('rrb-ntpc',
       'RRB NTPC 2026 - 11,558 Vacancies, Notification & Dates',
       'RRB NTPC 2027 - Notification, Vacancy, Eligibility & Dates'),
      ('up-board-class-10',
       'UP Board Class 10 Exam 2026 - Date Sheet & Result',
       'UP Board Class 10 Exam 2027 - Date Sheet & Result'),
      ('up-deled-entrance',
       'UP Diploma in Elementary Education Entrance 2026',
       'UP Diploma in Elementary Education Entrance 2027')
  ) m(slug, before_title, after_title)
 WHERE e.slug = m.slug
   AND e.seo_title = m.before_title;

-- ── GUARD (in the same transaction; a failure rolls the whole thing back) ─────
DO $$
DECLARE
  bad_after    int;
  fp           text;
  total_rows   int;
BEGIN
  SELECT count(*) INTO bad_after
    FROM public.exams e
    JOIN (values
      ('rrb-alp',            'RRB ALP Recruitment 2026: Apply Online for Assistant Loco Pilot Vacancy'),
      ('rrb-je',             'RRB JE Recruitment 2026: Apply Online, Eligibility, Syllabus, Exam Date'),
      ('rrb-ntpc',           'RRB NTPC 2027 - Notification, Vacancy, Eligibility & Dates'),
      ('up-board-class-10',  'UP Board Class 10 Exam 2027 - Date Sheet & Result'),
      ('up-deled-entrance',  'UP Diploma in Elementary Education Entrance 2027')
    ) m(slug, after_title) ON m.slug = e.slug
   WHERE e.seo_title <> m.after_title;
  IF bad_after <> 0 THEN
    RAISE EXCEPTION 'guard failed: % targeted row(s) do not read the after-value', bad_after;
  END IF;

  SELECT encode(digest(coalesce(string_agg(coalesce(seo_title,'<null>'), chr(31) order by slug),''),
                       'sha256'), 'hex') INTO fp
    FROM public.exams WHERE slug NOT IN ('rrb-alp','rrb-je','rrb-ntpc','up-board-class-10','up-deled-entrance');
  IF fp <> '4437e6900bf088576e87080043c334afde4f45fd244c3f0925761671e3667908' THEN
    RAISE EXCEPTION 'guard failed: a seo_title outside the five changed (fingerprint %)', fp;
  END IF;

  SELECT count(*) INTO total_rows FROM public.exams;
  IF total_rows <> 404 THEN
    RAISE EXCEPTION 'guard failed: exams row count moved to % (404 at proposal time; this file adds and deletes nothing)', total_rows;
  END IF;
END
$$;

-- ── VERIFY ──────────────────────────────────────────────────────────────────
select e.slug,
       e.seo_title,
       ed.year as cur_ed_year,
       (regexp_match(e.seo_title, '.*(20[0-9]{2})'))[1]::int = ed.year as title_year_now_matches
  from public.exams e
  left join public.exam_editions ed on ed.id = e.current_edition_id
 where e.slug in ('rrb-alp','rrb-je','rrb-ntpc','up-board-class-10','up-deled-entrance')
 order by e.slug;

-- Whole-table re-scan: expect 0 published rows left with a title year <> current edition year.
select count(*) as remaining_mismatches
  from public.exams e
  left join public.exam_editions ed on ed.id = e.current_edition_id
 where coalesce(trim(e.seo_title),'') <> ''
   and e.is_published
   and ed.year is not null
   and (regexp_match(e.seo_title, '.*(20[0-9]{2})'))[1]::int <> ed.year;

COMMIT;

-- Nothing in this file touches: name, slug, short_name, seo_description, canonical_url,
-- exam_editions (year, edition_label, seo_title, important_dates), or any other table.
-- `updated_at`/`updated_by` move on up to 5 rows as a side effect, which is honest: the
-- record did change. The sitemap uses the trustworthy-date rule, not updated_at, so lastmod
-- does not move.

-- ============================================================================
-- ROLLBACK — run on its own, any time after the change. Restores the recorded
-- before-values verbatim, and only where the row still reads the after-value
-- (so it is idempotent and cannot clobber a later editorial change).
-- ============================================================================
UPDATE public.exams e
   SET seo_title = m.before_title
  FROM (
    values
      ('rrb-alp',
       'RRB ALP Recruitment 2024: Apply Online for Assistant Loco Pilot Vacancy',
       'RRB ALP Recruitment 2026: Apply Online for Assistant Loco Pilot Vacancy'),
      ('rrb-je',
       'RRB JE Recruitment 2024: Apply Online, Eligibility, Syllabus, Exam Date',
       'RRB JE Recruitment 2026: Apply Online, Eligibility, Syllabus, Exam Date'),
      ('rrb-ntpc',
       'RRB NTPC 2026 - 11,558 Vacancies, Notification & Dates',
       'RRB NTPC 2027 - Notification, Vacancy, Eligibility & Dates'),
      ('up-board-class-10',
       'UP Board Class 10 Exam 2026 - Date Sheet & Result',
       'UP Board Class 10 Exam 2027 - Date Sheet & Result'),
      ('up-deled-entrance',
       'UP Diploma in Elementary Education Entrance 2026',
       'UP Diploma in Elementary Education Entrance 2027')
  ) m(slug, before_title, after_title)
 WHERE e.slug = m.slug
   AND e.seo_title = m.after_title;

-- ============================================================================
-- FORCED-ABORT PROOF — run this BEFORE the real thing (house pattern: the same
-- statement inside a transaction that always aborts, then a read-back showing the
-- table is byte-identical). Nothing can persist: the RAISE EXCEPTION rolls back.
-- Expect the final SELECT to print the SAME fingerprints as STEP 0.
-- ============================================================================
BEGIN;

SELECT count(*)::bigint AS exams_rows_before FROM public.exams;
SELECT encode(digest(coalesce(string_agg(coalesce(seo_title,'<null>'), chr(31) order by slug),''),
                     'sha256'), 'hex') AS table_fp_before FROM public.exams;

UPDATE public.exams e
   SET seo_title = m.after_title
  FROM (
    values
      ('rrb-alp',
       'RRB ALP Recruitment 2024: Apply Online for Assistant Loco Pilot Vacancy',
       'RRB ALP Recruitment 2026: Apply Online for Assistant Loco Pilot Vacancy'),
      ('rrb-je',
       'RRB JE Recruitment 2024: Apply Online, Eligibility, Syllabus, Exam Date',
       'RRB JE Recruitment 2026: Apply Online, Eligibility, Syllabus, Exam Date'),
      ('rrb-ntpc',
       'RRB NTPC 2026 - 11,558 Vacancies, Notification & Dates',
       'RRB NTPC 2027 - Notification, Vacancy, Eligibility & Dates'),
      ('up-board-class-10',
       'UP Board Class 10 Exam 2026 - Date Sheet & Result',
       'UP Board Class 10 Exam 2027 - Date Sheet & Result'),
      ('up-deled-entrance',
       'UP Diploma in Elementary Education Entrance 2026',
       'UP Diploma in Elementary Education Entrance 2027')
  ) m(slug, before_title, after_title)
 WHERE e.slug = m.slug
   AND e.seo_title = m.before_title;

DO $$ BEGIN
  RAISE EXCEPTION 'IEI-SEO-TITLE-PROOF: forced-abort proof, rolling back on purpose';
END $$;

ROLLBACK;

-- After the abort this must match table_fp_before exactly, and the five rows must still
-- read their before-values (5 rows, not 0 — proving nothing persisted):
SELECT encode(digest(coalesce(string_agg(coalesce(seo_title,'<null>'), chr(31) order by slug),''),
                     'sha256'), 'hex') AS table_fp_after,
       (select count(*) from public.exams e
         join (values
           ('rrb-alp','RRB ALP Recruitment 2024: Apply Online for Assistant Loco Pilot Vacancy'),
           ('rrb-je','RRB JE Recruitment 2024: Apply Online, Eligibility, Syllabus, Exam Date'),
           ('rrb-ntpc','RRB NTPC 2026 - 11,558 Vacancies, Notification & Dates'),
           ('up-board-class-10','UP Board Class 10 Exam 2026 - Date Sheet & Result'),
           ('up-deled-entrance','UP Diploma in Elementary Education Entrance 2026')
         ) m(slug, before_title) on m.slug = e.slug
        where e.seo_title = m.before_title) as still_at_before_must_be_5;
