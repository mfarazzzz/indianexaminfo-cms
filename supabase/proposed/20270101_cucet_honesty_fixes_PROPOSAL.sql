-- 20270101_cucet_honesty_fixes_PROPOSAL.sql
-- OWNER-APPROVAL REQUIRED. NOT APPLIED. Touches ONE exam and its ONE current edition
-- (slug cucet-chandigarh, edition year 2027) — the row created by the applied migration
-- 20270101061453_exam_cucet_chandigarh. No DDL, no other table, no delete, no publish change.
-- This file ENDS IN ROLLBACK: run it as-is and it proves the guards while changing nothing.
-- Applying it for real = owner's approval word, then MCP apply_migration with the trailing
-- ROLLBACK replaced by COMMIT (docs/PROJECT_CONTEXT.md §C rule 3 sequence: SHA-256 recheck ->
-- preflight SELECT -> forced-abort proof -> apply_migration -> read back -> advisor compare).
-- Suggested approval word: APPLY CUCET HONESTY FIXES
--
-- WHY (batch 23 item 1b quality review, evidence `[file:
-- supabase/migrations/20270101061453_exam_cucet_chandigarh.sql]` vs `[file:
-- docs/content-drafts/cucet-chandigarh-2027/source-material.md]`, live proof `[HTTP GET
-- https://www.indianexaminfo.com/admission/university-entrance/cucet-chandigarh @2027-01-01]`).
-- Rule "no invented facts": every date, fee, eligibility and official-link value must trace to
-- the owner's source material. Fees (₹1,000), the scholarship slabs, the 120-minute pattern, the
-- hostel figures, the helplines, the fee directory and refund links DO trace. These five do not:
--
--   D1  important_dates carry DAY precision the source never gave. The source states month
--       windows only ("Phase I: October 2026 - May 2027", "Phase II: June 2027 - till admissions
--       close"). The migration stores 2026-10-01, 2027-05-31, 2027-06-01. All three are PUBLIC:
--       the live page prints "1 Oct 2026", "31 May 2027 (expected)", "1 Jun 2027 (expected)".
--       A reader can plan around "31 May 2027" — a day nobody announced. FIXED by dropping the
--       date to "" and moving the month window into `note`. The renderer already supports this:
--       an expected row with no date prints "To be announced" plus the note
--       `[file: components/exam/sectionRenderers.tsx L111-L122]`, and the lead-block/subscribe
--       logic treats `!d.date || d.date.trim() === ""` as not-yet-announced
--       `[file: components/exam/EntityDetailPage.tsx L157]`. No schema change needed.
--   D2  content_modules."exam-pattern".totalMarks = 0. The source gives no total marks. `0` is a
--       number, so the renderer's strOrNum() turns it into the string "0" and WOULD print
--       "Total Marks 0" on any surface that renders that module
--       `[file: components/exam/sectionRenderers.tsx L435-L438, L773-L779]`. (It is not visible
--       today only because the admission main page does not render the exam-pattern module — see
--       finding N-2 in the batch-23 report.) FIXED by setting it to JSON null, which strOrNum
--       returns as null and the row is skipped.
--   D3  exams.name ends in " 2027". The evergreen naming rule (owner batch 6 / Z4) puts the year
--       on the EDITION, not in the name; the display year is reassembled by
--       nameWithYear(exam.name, exam.currentEditionYear) `[file: lib/exam/heroLine.ts L52,
--       lib/seo/keywords.ts L922-L927]`. Stripping the year therefore leaves the reader-visible
--       H1 IDENTICAL ("Chandigarh University Common Entrance Test (CUCET) 2027") and takes CUCET
--       out of the 121-row APPLY EVERGREEN backlog instead of adding a 122nd row. Guarded so it
--       only fires when a current 2027 edition exists to supply the year back.
--   D4  exams.cycle_frequency = 'annual' renders publicly as "Once a year"
--       `[file: components/exam/ReaderInfoCards.tsx L29-L31]`. The source describes TWO windows
--       (Phase I and Phase II), so "Once a year" is contradicted by the record's own content.
--       The column is text NOT NULL DEFAULT 'annual' with
--       CHECK (cycle_frequency IN ('annual','biannual','irregular')) `[migration:
--       20260726120335_create_exam_editions_table.sql L85-L91]` — so it cannot be blanked, and
--       'biannual' (printed as "Multiple cycles per year") is the value the source supports.
--       If the owner prefers the least-claiming option, use 'irregular' ("Irregular / on
--       demand") instead: the UPDATE line below carries both.
--   D5  eligibility.nationality = "Indian and international applicants as per programme rules."
--       appears once on the live page and is nowhere in the source material. Replaced with a
--       pointer to the official notification (no invented rule). Applied to BOTH copies — the
--       exam_editions.eligibility column and content_modules.eligibility (the page reads the
--       module form through the eligibility renderer).
--
-- NOT CHANGED (recorded so the decision is explicit, not an oversight):
--   * region = 'all-india' is unsourced, but it is not rendered on this page (the live HTML
--     contains no "All India" string, measured 2027-01-01) and Chandigarh University admits
--     nationally, so it is a data-hygiene nit, not a public false statement.
--   * official_website / the four cuchd.in links DO trace to the source (the source's
--     Google-redirect wrappers were unwrapped to the direct URLs; the utm_source tag is ours).
--   * is_verified stays false and the honest notice stays: the live page renders "Compiled from
--     the official notification. Not yet verified by our editors." `[HTTP GET @2027-01-01]`.
--   * seo_title / seo_description keep "CUCET 2027"; those advertise the edition being described,
--     which is the current 2027 edition, so they are not the year-in-the-name problem.
--
-- ---------------------------------------------------------------------------
-- READ-ONLY PREFLIGHT (run first, paste the numbers into the approval record)
-- ---------------------------------------------------------------------------
-- SELECT e.slug, e.name, e.region, e.cycle_frequency, e.is_published, e.workflow_status,
--        e.is_verified, ed.year, ed.is_current, ed.status,
--        jsonb_array_length(coalesce(ed.important_dates,'[]'::jsonb)) AS n_dates,
--        ed.content_modules #>> '{exam-pattern,totalMarks}'            AS total_marks
--   FROM public.exams e
--   JOIN public.exam_editions ed ON ed.exam_id = e.id
--  WHERE e.slug = 'cucet-chandigarh'
--  ORDER BY ed.year DESC;
-- Expected today (2027-01-01, from the applied file — the live read-back is BLOCKED this session,
-- `code = 40504 message = call mcp tool timeout`): 1 row, name '…(CUCET) 2027', region 'all-india',
-- cycle_frequency 'annual', is_published true, workflow_status published, is_verified false,
-- year 2027, is_current true, status registration-open, n_dates 3, total_marks 0.
-- Also expected: no OTHER exam whose name is 'Chandigarh University Common Entrance Test (CUCET)'
-- (the D3 guard below re-checks this inside the transaction).

DO $$
DECLARE
  v_exam_id uuid;
  v_ed_id   uuid;
  n_dup     bigint;
  v_name    text;
BEGIN
  SELECT id, name INTO v_exam_id, v_name
    FROM public.exams
   WHERE slug = 'cucet-chandigarh';

  IF v_exam_id IS NULL THEN
    RAISE EXCEPTION 'guard: no exam with slug cucet-chandigarh — nothing to fix';
  END IF;

  -- D3 needs a current 2027 edition to re-supply the year on screen. If it is missing, the name
  -- strip would drop the year from the H1, so the whole block aborts rather than half-applying.
  SELECT id INTO v_ed_id
    FROM public.exam_editions
   WHERE exam_id = v_exam_id AND is_current AND year = 2027;

  IF v_ed_id IS NULL THEN
    RAISE EXCEPTION 'guard: cucet-chandigarh has no current 2027 edition; the H1 year comes from it, so refusing to strip the name';
  END IF;

  -- Never create a second record with the evergreen name.
  SELECT count(*) INTO n_dup
    FROM public.exams
   WHERE name = 'Chandigarh University Common Entrance Test (CUCET)'
     AND id <> v_exam_id;

  IF n_dup <> 0 THEN
    RAISE EXCEPTION 'guard: an exam already holds the evergreen name CUCET (% rows) — D3 would create an ambiguous pair', n_dup;
  END IF;

  ------------------------------------------------------------------
  -- D1 + D2 + D5 on the CURRENT EDITION row
  ------------------------------------------------------------------
  UPDATE public.exam_editions ed
     SET important_dates = jsonb_build_array(
           jsonb_build_object(
             'type', 'application_start',
             'label', 'Phase I window (October 2026 - May 2027)',
             'date', '',
             'note', 'Month window only — the official notification has not announced exact dates. Confirm on cucet.cuchd.in.',
             'state', 'expected',
             'isUrgent', false,
             'verified', false,
             'stage_label', ''
           ),
           jsonb_build_object(
             'type', 'application_end',
             'label', 'Phase I window closes (May 2027)',
             'date', '',
             'note', 'Month only — no announced last date. Confirm on cucet.cuchd.in.',
             'state', 'expected',
             'isUrgent', false,
             'verified', false,
             'stage_label', ''
           ),
           jsonb_build_object(
             'type', 'application_start',
             'label', 'Phase II window (June 2027 - till admissions close)',
             'date', '',
             'note', 'Month window only — the official notification has not announced exact dates. Confirm on cucet.cuchd.in.',
             'state', 'expected',
             'isUrgent', false,
             'verified', false,
             'stage_label', ''
           )
         ),
         eligibility = jsonb_set(
           coalesce(ed.eligibility, '{}'::jsonb),
           '{nationality}',
           '"Refer to the official CUCET 2027 notification for nationality and eligibility rules."'::jsonb,
           true
         ),
         content_modules = jsonb_set(
           jsonb_set(
             coalesce(ed.content_modules, '{}'::jsonb),
             '{exam-pattern,totalMarks}',
             'null'::jsonb,
             true
           ),
           '{eligibility,nationality}',
           '"Refer to the official CUCET 2027 notification for nationality and eligibility rules."'::jsonb,
           true
         ),
         updated_at = now()
   WHERE ed.id = v_ed_id;

  ------------------------------------------------------------------
  -- D3 + D4 on the EXAM row
  ------------------------------------------------------------------
  UPDATE public.exams e
     SET name = 'Chandigarh University Common Entrance Test (CUCET)',   -- D3 (evergreen)
         -- D4: 'biannual' prints "Multiple cycles per year". For the least-claiming option,
         -- replace the value with 'irregular' (prints "Irregular / on demand").
         cycle_frequency = 'biannual',
         updated_at = now()
   WHERE e.id = v_exam_id
     -- idempotent: only strip a trailing 4-digit year, once
     AND e.name ~ '\b(19|20)\d{2}$';

  ------------------------------------------------------------------
  -- POSTGUARDS — any failure aborts the whole DO block
  ------------------------------------------------------------------
  SELECT count(*) INTO n_dup FROM public.exams
   WHERE name IN ('Chandigarh University Common Entrance Test (CUCET)',
                  'Chandigarh University Common Entrance Test (CUCET) 2027')
     AND id = v_exam_id;
  IF n_dup <> 1 THEN
    RAISE EXCEPTION 'guard failed: the CUCET row no longer has exactly one of the two expected names';
  END IF;

  IF (SELECT count(*) FROM public.exam_editions ed
       WHERE ed.id = v_ed_id
         AND EXISTS (SELECT 1
                       FROM jsonb_array_elements(ed.important_dates) d
                      WHERE coalesce(d->>'date','') <> '')) <> 0 THEN
    RAISE EXCEPTION 'guard failed: an important_dates row still carries a day-level date';
  END IF;

  IF (SELECT count(*) FROM public.exam_editions ed
       WHERE ed.id = v_ed_id
         AND jsonb_array_length(ed.important_dates) = 3) <> 1 THEN
    RAISE EXCEPTION 'guard failed: important_dates no longer holds exactly the three phase rows';
  END IF;

  IF (SELECT e2.cycle_frequency FROM public.exams e2 WHERE e2.id = v_exam_id)
     NOT IN ('biannual','irregular') THEN
    RAISE EXCEPTION 'guard failed: cycle_frequency was not moved off annual';
  END IF;

  IF (SELECT count(*) FROM public.exam_editions ed
       WHERE ed.id = v_ed_id
         AND coalesce(ed.content_modules #>> '{eligibility,nationality}','')
             LIKE 'Indian and international applicants%') <> 0 THEN
    RAISE EXCEPTION 'guard failed: the unsourced nationality sentence is still stored';
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- READ-BACK (expect: name without a year, cycle_frequency biannual, three rows with
-- date = '' and a note, exam-pattern.totalMarks null)
-- ---------------------------------------------------------------------------
-- SELECT e.name, e.cycle_frequency,
--        jsonb_pretty(ed.important_dates)          AS important_dates,
--        ed.content_modules #>> '{exam-pattern,totalMarks}' AS total_marks,
--        ed.content_modules #>> '{eligibility,nationality}' AS nationality
--   FROM public.exams e
--   JOIN public.exam_editions ed ON ed.exam_id = e.id AND ed.is_current
--  WHERE e.slug = 'cucet-chandigarh';

ROLLBACK;
