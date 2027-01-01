-- =====================================================================================
-- P-2 PROPOSAL — distinct lookup helper for Guided-mode pickers (NOT APPLIED)
-- Written for the editor-modes design, 2027-01-01. docs/design/editor-modes.md §4.2, D-2.
-- Waits for the owner's exact word: "APPLY LOOKUP RPC".
-- =====================================================================================
--
-- WHAT IT IS FOR: the Guided editor mode wants an "organisation" dropdown. The value lives
-- in FREE TEXT today, and both sides of that were verified read-only on 2027-01-01:
--   exams.conducting_body        NOT NULL text — 290 distinct values, 0 empty rows
--   sarkari_naukri.organization  NOT NULL text — 312 distinct values, 0 empty rows
--   public.conducting_body       the lookup table that ConductingBodySelect.tsx reads —
--                                0 ROWS, so it cannot back a dropdown yet
--
-- WHY THE PLAN DOES NOT NEED THIS FIRST: a combobox over the values already in the column
-- works with zero schema change (fetch distinct once, cache, let the author type anything).
-- This RPC exists only because PostgREST cannot return DISTINCT values: today the CMS would
-- have to page through 361 vacancies or 404 exams and dedupe client-side, which is wrong
-- (an unfiltered select on those tables is the heaviest read the CMS owns).
--
-- THE REAL FIX IS CONTENT, NOT SQL: seeding public.conducting_body from those 290+312
-- strings would import every typo and every variant ("UPSC", "Union Public Service
-- Commission", "upsc") as if it were authoritative. That is a deduplication project, not a
-- migration, and it belongs to the owner's content backlog. NOTHING in this file merges or
-- renames a value.
--
-- READ-ONLY PRE-FLIGHT:
--   select count(distinct conducting_body) from exams;            -- 290 on 2027-01-01
--   select count(distinct organization)    from sarkari_naukri;   -- 312
--   select count(*) from conducting_body;                          -- 0
--   select count(*) from information_schema.routines
--    where routine_name='cms_distinct_values';                     -- 0 (must be 0)
--
-- SAFE TO APPLY ONLY WHEN ALL ARE TRUE:
--   1. the function name is free;
--   2. it is SECURITY INVOKER — the caller's own RLS decides what they may see; this adds no
--      access, it only aggregates rows the caller could already read;
--   3. the column whitelist below is respected, so it cannot be pointed at an arbitrary table.

BEGIN;

CREATE OR REPLACE FUNCTION public.cms_distinct_values(
  tbl text,
  col text
) RETURNS TABLE (value text, n bigint)
LANGUAGE sql
STABLE
SECURITY INVOKER                 -- never SECURITY DEFINER: no privilege widening
AS $fn$
  SELECT x.val::text, count(*)::bigint
  FROM (
    CASE
      WHEN tbl = 'exams'          AND col = 'conducting_body' THEN SELECT conducting_body AS val FROM public.exams
      WHEN tbl = 'sarkari_naukri' AND col = 'organization'    THEN SELECT organization    AS val FROM public.sarkari_naukri
      WHEN tbl = 'sarkari_naukri' AND col = 'category'        THEN SELECT category        AS val FROM public.sarkari_naukri
      WHEN tbl = 'sarkari_naukri' AND col = 'state'           THEN SELECT state           AS val FROM public.sarkari_naukri
      ELSE NULL::text
    END
  ) x(val)
  WHERE x.val IS NOT NULL AND btrim(x.val) <> ''
  GROUP BY x.val
  ORDER BY count(*) DESC, x.val
$fn$;

REVOKE ALL ON FUNCTION public.cms_distinct_values(text, text) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.cms_distinct_values(text, text) TO authenticated;

COMMENT ON FUNCTION public.cms_distinct_values(text, text) IS
  'Editor-mode combobox helper: distinct values with counts, for a fixed whitelist of '
  '(table,column) pairs only. Proposal 20270101, NOT applied. See '
  'docs/design/editor-modes.md §4.2 and decision D-2.';

-- ---- VERIFY --------------------------------------------------------------------------
-- select * from cms_distinct_values('sarkari_naukri','state') limit 3;   -- all-india, …
-- select * from cms_distinct_values('exams','nope');                      -- 0 rows, no error
--   (the whitelist returns NULL for unknown pairs; the app treats 0 rows as "use a plain
--    text input", which is the same behaviour as not having this function)

-- ---- ROLLBACK -------------------------------------------------------------------------
-- DROP FUNCTION IF EXISTS public.cms_distinct_values(text, text);

ROLLBACK;
-- Ends in ROLLBACK deliberately. If the owner declines this, step 2 of the build uses the
-- existing list endpoints + client-side dedupe and the picker still works, just less cheaply.
