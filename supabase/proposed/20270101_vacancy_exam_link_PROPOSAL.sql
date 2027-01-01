-- =====================================================================================
-- P-1 PROPOSAL — vacancy <-> exam link table (NOT APPLIED)
-- Written for the editor-modes design, 2027-01-01. docs/design/editor-modes.md §4.3, D-3.
-- Waits for the owner's exact word: "APPLY VACANCY EXAM LINK".
-- =====================================================================================
--
-- WHY IT EXISTS: the Guided editor mode wants "link this vacancy to the exam it recruits
-- for" as a dropdown. Nothing in the schema expresses that today:
--   * sarkari_naukri has NO exam column. Its source_table/source_id pair holds MIGRATION
--     PROVENANCE (which legacy row this came from) — overloading it would silently corrupt
--     an audited field, so the design forbids that (D-3c).
--   * content_posts.exam_id is the precedent for "content points at an exam" but a vacancy
--     is not a content post; the same soft link does not exist for sarkari_naukri.
--   * blog_posts.related_exam_slugs / content_posts.related_exam_slugs (text[]) are how
--     articles relate to exams — slug-based, no integrity.
--
-- WHAT DEPENDS ON IT (the only UI): the vacancy Guided screen's "Linked exam" chip and the
-- exam page's optional "Recruiting through this exam" list. NOTHING else. The plan ships
-- steps 0-4 without it; if the owner says no, the chip simply does not exist (D-3a).
--
-- READ-ONLY PRE-FLIGHT:
--   select count(*) from sarkari_naukri;                       -- 361 on 2027-01-01
--   select count(*) from exams;                                 -- 404
--   select count(*) from information_schema.tables
--    where table_schema='public' and table_name='vacancy_exam_links';   -- 0 (must be 0)
--
-- SAFE TO APPLY ONLY WHEN ALL ARE TRUE:
--   1. the table name is genuinely free (pre-flight 3);
--   2. RLS is enabled BEFORE any grant, so an empty policy set means "nobody but the
--      service role can touch it", never "everybody can";
--   3. no backfill is attempted here — links are authored in the CMS, not guessed from
--      organisation/title similarity.

BEGIN;

CREATE TABLE IF NOT EXISTS public.vacancy_exam_links (
  vacancy_id  uuid  NOT NULL REFERENCES public.sarkari_naukri(id) ON DELETE CASCADE,
  exam_id     uuid  NOT NULL REFERENCES public.exams(id)          ON DELETE CASCADE,
  kind        text  NOT NULL DEFAULT 'recruits-for'
                    CHECK (kind IN ('recruits-for', 'admit-card-for', 'result-for')),
  created_by  uuid  REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  -- One link per pair, period. `kind` describes it and can be corrected by delete+insert.
  -- (An EXCLUDE constraint over two uuid columns would need btree_gist for no benefit here,
  -- so the key stays a plain primary key — no extension required to apply this file.)
  PRIMARY KEY (vacancy_id, exam_id)
);

CREATE INDEX IF NOT EXISTS vacancy_exam_links_exam_idx ON public.vacancy_exam_links (exam_id);

ALTER TABLE public.vacancy_exam_links ENABLE ROW LEVEL SECURITY;

-- Nobody gets anything by default. anon has no read; the public site reads the relation
-- through its own service-role client, exactly as it already reads every other table.
REVOKE ALL ON public.vacancy_exam_links FROM PUBLIC, anon, authenticated;

-- Editors: same shape as content_posts_update — an editor with the post permission may
-- link; the delete path is the same permission so a wrong link can be undone.
CREATE POLICY vacancy_exam_links_select ON public.vacancy_exam_links
FOR SELECT TO authenticated
USING (current_user_has_permission('edit_any_post')
    OR current_user_has_permission('edit_own_post')
    OR current_user_has_permission('edit_any_exam'));

CREATE POLICY vacancy_exam_links_insert ON public.vacancy_exam_links
FOR INSERT TO authenticated
WITH CHECK (auth.uid() = created_by
        AND (current_user_has_permission('edit_any_post')
          OR current_user_has_permission('edit_any_exam')));

CREATE POLICY vacancy_exam_links_delete ON public.vacancy_exam_links
FOR DELETE TO authenticated
USING (current_user_has_permission('edit_any_post')
    OR current_user_has_permission('edit_any_exam'));

-- No UPDATE policy: the primary key IS the row. Change a link = delete + insert, which
-- keeps created_by/created_at honest and gives the audit trail one meaning.

-- ---- VERIFY --------------------------------------------------------------------------
-- select relname, relrowsecurity from pg_class where relname='vacancy_exam_links';
-- select policyname, cmd from pg_policies where tablename='vacancy_exam_links';
-- select count(*) from public.vacancy_exam_links;   -- 0 until authors create links

-- ---- ROLLBACK -------------------------------------------------------------------------
-- DROP TABLE IF EXISTS public.vacancy_exam_links;

ROLLBACK;
-- Ends in ROLLBACK deliberately. Applying this creates an empty table and changes nothing
-- that is live; the UI behind it (the Guided "Linked exam" chip) is a separate decision.
