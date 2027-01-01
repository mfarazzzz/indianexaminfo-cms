-- =====================================================================================
-- R-1 PROPOSAL — close the publish gate on UPDATE (NOT APPLIED)
-- Found by the batch-22 editor workability audit, 2027-01-01.
-- Waits for the owner's exact word: "APPLY PUBLISH GATE".
-- =====================================================================================
--
-- THE HOLE (verified read-only, 2027-01-01, pg_policies):
--   content_posts_insert  WITH CHECK (current_user_has_permission('create_post')
--                                    AND (status <> 'published' OR current_user_has_permission('publish_post')))
--   content_posts_update  USING/WITH CHECK (edit_any_post OR (created_by = auth.uid() AND edit_own_post))
--   exams_insert          WITH CHECK (create_exam AND (workflow_status <> 'published' OR publish_exam))
--   exams_update          USING/WITH CHECK (edit_any_exam OR (created_by = auth.uid() AND create_exam))
--   staff_insert_sarkari  WITH CHECK (create_post AND (workflow_status <> 'published' OR publish_post))
--   staff_update_sarkari  USING/WITH CHECK (edit_any_post OR (created_by = auth.uid() AND edit_own_post))
--
--   -> INSERT refuses a publish the role may not do. UPDATE does not. A role holding an
--      edit permission without publish_* — content-intern today (create_exam, create_post,
--      edit_any_exam, edit_any_post, edit_own_post, handle_messages, upload_media;
--      0 users assigned as of 2027-01-01) — can turn a draft it can see into a published
--      row by editing it. The CMS content editor compounds this: its status <select> is
--      free with no in-page publish gate (matrix row 9).
--
-- WHY A TRIGGER AND NOT A POLICY (this is the part that matters):
--   Row-level security only sees the NEW row. It cannot compare OLD.status to NEW.status,
--   and a policy may not contain a subquery. So "a transition INTO published needs
--   publish_post" is not expressible as WITH CHECK:
--     * WITH CHECK (status <> 'published' OR publish_post) would be WRONG — it also stops
--       an editor from fixing a typo on an already-published row;
--     * leaving it as-is keeps the hole.
--   A BEFORE UPDATE trigger sees both rows, so it can gate exactly the transition.
--
-- WHY THIS IS A PROPOSAL AND NOT A FIX: the owner froze permission behaviour for the audit
-- phase. Applying it changes what some roles may do, and an editor who has been publishing
-- through the update path starts getting a refusal. Ship the page-level gate in the same
-- release so the user sees a readable message, not a raw 42501.
--
-- READ-ONLY PRE-FLIGHT (run first, record the numbers):
--   select r.slug, count(up.id) users from roles r
--     left join user_profiles up on up.role_id = r.id
--    group by r.slug order by r.slug;
--   select r.slug, array_agg(p.slug order by p.slug) perms
--     from roles r join role_permissions rp on rp.role_id = r.id
--     join permissions p on p.id = rp.permission_id
--    group by r.slug
--   having bool_or(p.slug in ('edit_any_post','edit_own_post','edit_any_exam'))
--     and not bool_or(p.slug in ('publish_post','publish_exam'));
--   -- how many rows exist that the trigger could now refuse to move? informational only:
--   select count(*) filter (where status='published')   pub_posts,
--          count(*) filter (where status<>'published')  draft_posts
--     from public.content_posts;
--
-- NOTHING HERE WIDENS A PERMISSION. Public read policies are untouched.

BEGIN;

-- ---- one shared guard function ------------------------------------------------------
-- current_user_has_permission(text) already exists (the policies above call it), so this
-- adds no new authorisation model — it applies the SAME function at the same moment, but
-- on the transition instead of on the row.
CREATE OR REPLACE FUNCTION public.assert_publish_transition(
  tbl               text,   -- 'content_posts' | 'sarkari_naukri' | 'exams'
  status_col        text,   -- 'status' | 'workflow_status'
  published_value   text,   -- 'published'
  permission_slug   text    -- 'publish_post' | 'publish_exam'
) RETURNS trigger
LANGUAGE plpgsql
AS $fn$
DECLARE
  before_val text;
  after_val  text;
BEGIN
  EXECUTE format('SELECT ($1).%I::text', status_col) INTO before_val USING OLD;
  EXECUTE format('SELECT ($1).%I::text', status_col) INTO after_val  USING NEW;

  IF before_distinct(before_val, after_val, published_value) THEN
    IF NOT public.current_user_has_permission(permission_slug) THEN
      RAISE EXCEPTION
        'publishing % requires the "%" permission (batch-22 publish gate)', tbl
        USING ERRCODE = '42501', HINT = 'save as draft, or ask for ' || permission_slug;
    END IF;
  END IF;
  RETURN NEW;
END;
$fn$;

-- Helper kept deliberately tiny and literal: only a move INTO published is a publish.
CREATE OR REPLACE FUNCTION public.before_distinct(
  before_val text, after_val text, published_value text
) RETURNS boolean
LANGUAGE sql IMMUTABLE AS
$$ select coalesce(before_val,'') is distinct from coalesce(after_val,'')
      and after_val = published_value $$;

REVOKE ALL ON FUNCTION public.assert_publish_transition(text, text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.before_distinct(text, text, text)                  FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.assert_publish_transition(text, text, text, text) TO authenticated;
GRANT  EXECUTE ON FUNCTION public.before_distinct(text, text, text)                  TO authenticated;

-- ---- three triggers, one per table ---------------------------------------------------
DROP TRIGGER IF EXISTS trg_content_posts_publish_gate ON public.content_posts;
CREATE TRIGGER trg_content_posts_publish_gate BEFORE UPDATE ON public.content_posts
FOR EACH ROW EXECUTE FUNCTION public.assert_publish_transition(
  'content_posts', 'status', 'published', 'publish_post');

DROP TRIGGER IF EXISTS trg_sarkari_naukri_publish_gate ON public.sarkari_naukri;
CREATE TRIGGER trg_sarkari_naukri_publish_gate BEFORE UPDATE ON public.sarkari_naukri
FOR EACH ROW EXECUTE FUNCTION public.assert_publish_transition(
  'sarkari_naukri', 'workflow_status', 'published', 'publish_post');

DROP TRIGGER IF EXISTS trg_exams_publish_gate ON public.exams;
CREATE TRIGGER trg_exams_publish_gate BEFORE UPDATE ON public.exams
FOR EACH ROW EXECUTE FUNCTION public.assert_publish_transition(
  'exams', 'workflow_status', 'published', 'publish_exam');

-- ---- what this does NOT cover (say it plainly) --------------------------------------
--   * The exam editors save several tables. Only public.exams is gated here;
--     exam_editions has no published column (its `status` is edition_status, a lifecycle
--     value, not a publish flag), so there is nothing to gate.
--   * Edge Functions run as service_role and bypass triggers? No — service_role bypasses
--     RLS but NOT triggers, so revalidate/publish functions still pass through this check.
--     Any function that must publish on a schedule needs an explicit exemption, which this
--     proposal does NOT grant.
--   * content_posts.status uses post_status (an enum), exams uses exam_workflow_status,
--     sarkari_naukri uses text; the ::text casts above handle that, which is why the
--     published value is passed as text.

-- ---- VERIFY (expect 3 trigger rows) --------------------------------------------------
-- select tgname, tgrelid::regclass from pg_trigger
--  where tgname like 'trg_%_publish_gate' and not tgisinternal;

-- ---- ROLLBACK ------------------------------------------------------------------------
-- DROP TRIGGER IF EXISTS trg_content_posts_publish_gate ON public.content_posts;
-- DROP TRIGGER IF EXISTS trg_sarkari_naukri_publish_gate ON public.sarkari_naukri;
-- DROP TRIGGER IF EXISTS trg_exams_publish_gate           ON public.exams;
-- DROP FUNCTION IF EXISTS public.assert_publish_transition(text, text, text, text);
-- DROP FUNCTION IF EXISTS public.before_distinct(text, text, text);

ROLLBACK;
-- The file ends in ROLLBACK on purpose: nothing above reaches the database while it stays
-- written this way. To apply, read it top to bottom, run the pre-flight, replace the final
-- ROLLBACK with COMMIT, and keep the pg_dump. Do NOT add this to supabase/migrations
-- without the owner's word.
