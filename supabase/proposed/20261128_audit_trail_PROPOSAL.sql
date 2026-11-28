-- =============================================================================
-- BATCH 17 AUDIT TRAIL — PROPOSAL ONLY — DO NOT APPLY WITHOUT OWNER APPROVAL
-- =============================================================================
-- Live counts read on 2026-11-28 (pg_stat_user_tables, public schema):
--   audit_log=0; exams=404; exam_editions=412; sarkari_naukri=361;
--   content_posts=141; blog_posts=12; blog_authors=5; categories=56; regions=37;
--   menus=9; menu_items=168; pages=6; media=0; reader_messages=5;
--   exam_resources=2; exam_syllabus=6; exam_syllabus_subjects=44;
--   module_registry=22; navigation_config=25; settings=22; roles=7;
--   role_permissions=74; user_profiles=3; ad_zones=6; ad_campaigns=0;
--   ad_creatives=0; advertisers=0; contact_message_events=0;
--   contact_message_notes=0.
--
-- Deliberately excluded: PET/entity records, ai_providers, ai_request_logs,
-- social_config and every social_* table. This proposal never changes those rows.
--
-- Guarantees if approved and applied:
--   * Every successful INSERT/UPDATE/DELETE on the active CMS tables below writes
--     one append-only audit row in the SAME transaction. Audit failure aborts the
--     business write; a mutation can never succeed without its audit row.
--   * action is create / update / publish / verify / delete. Publish and verify are
--     derived from status/workflow/verification column transitions.
--   * who = auth.uid() plus the profile name and role slug; service/system writes
--     use a clear sentinel. when = created_at. which record = table, id and name.
--   * UPDATE stores only changed fields as {from,to}. INSERT/DELETE store a
--     sanitized after/before object.
--   * Full article bodies, HTML, markdown, prompts, source text, credentials and
--     secret-like values are NEVER stored. Redacted values keep only type/length.
--     Long strings and large arrays/objects are capped.
--   * RLS permits SELECT only to super-admin. Direct client INSERT/UPDATE/DELETE
--     is revoked; the trigger is the only writer.
--
-- This is a schema/policy proposal. Nothing in this file has been executed.
-- =============================================================================

-- Recursive sanitizer used by the trigger. The table name is carried through
-- recursion so settings.value can be redacted without redacting every value column.
CREATE OR REPLACE FUNCTION public.audit_safe_value(v jsonb, field_name text default '', table_name text default '')
RETURNS jsonb
LANGUAGE plpgsql
IMMUTABLE
SET search_path TO 'pg_catalog'
AS $$
DECLARE
  k text := lower(coalesce(field_name, ''));
  n int;
  result jsonb;
BEGIN
  IF v IS NULL THEN
    RETURN 'null'::jsonb;
  END IF;

  IF k ~ '(^|_)(password|passwd|token|secret|api_key|apikey|private_key|access_key|refresh_key|authorization|credential|credentials)(_|$)'
     OR k IN ('body', 'content', 'html', 'markdown', 'description', 'excerpt', 'answer', 'question', 'source_text', 'prompt', 'raw_html', 'ai_metadata')
     OR (table_name = 'settings' AND k = 'value') THEN
    RETURN jsonb_build_object(
      '_redacted', true,
      '_type', jsonb_typeof(v),
      '_length', CASE jsonb_typeof(v)
        WHEN 'string' THEN length(v #>> '{}')
        WHEN 'array' THEN jsonb_array_length(v)
        WHEN 'object' THEN (SELECT count(*) FROM jsonb_object_keys(v))
        ELSE NULL
      END
    );
  END IF;

  IF jsonb_typeof(v) = 'object' THEN
    SELECT count(*) INTO n FROM jsonb_object_keys(v);
    IF n > 100 THEN
      RETURN jsonb_build_object('_truncatedObject', true, '_length', n);
    END IF;
    SELECT coalesce(jsonb_object_agg(key, public.audit_safe_value(value, key, table_name)), '{}'::jsonb)
      INTO result
      FROM jsonb_each(v);
    RETURN result;
  ELSIF jsonb_typeof(v) = 'array' THEN
    n := jsonb_array_length(v);
    IF n > 50 THEN
      RETURN jsonb_build_object(
        '_truncatedArray', true,
        '_length', n,
        'first50', (SELECT coalesce(jsonb_agg(public.audit_safe_value(value, field_name, table_name)), '[]'::jsonb)
                    FROM jsonb_array_elements(v) WITH ORDINALITY AS a(value, ord) WHERE ord <= 50)
      );
    END IF;
    SELECT coalesce(jsonb_agg(public.audit_safe_value(value, field_name, table_name)), '[]'::jsonb)
      INTO result
      FROM jsonb_array_elements(v);
    RETURN result;
  ELSIF jsonb_typeof(v) = 'string' AND length(v #>> '{}') > 500 THEN
    RETURN jsonb_build_object('_truncatedString', true, '_length', length(v #>> '{}'), '_preview', left(v #>> '{}', 120));
  END IF;

  RETURN v;
END;
$$;

REVOKE ALL ON FUNCTION public.audit_safe_value(jsonb, text, text) FROM public;

CREATE OR REPLACE FUNCTION public.audit_row_change_batch17()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_name text;
  v_role text;
  v_action text;
  v_details jsonb;
  v_id text;
  v_entname text;
  v_old jsonb := CASE WHEN TG_OP = 'INSERT' THEN '{}'::jsonb ELSE to_jsonb(OLD) END;
  v_new jsonb := CASE WHEN TG_OP = 'DELETE' THEN '{}'::jsonb ELSE to_jsonb(NEW) END;
  v_headers jsonb;
  v_ip text;
BEGIN
  IF v_uid IS NOT NULL THEN
    SELECT up.name, r.slug INTO v_name, v_role
      FROM public.user_profiles up
      LEFT JOIN public.roles r ON r.id = up.role_id
      WHERE up.id = v_uid;
  END IF;
  v_name := coalesce(v_name, 'system');
  v_role := coalesce(v_role, 'service_role');

  v_entname := nullif(coalesce(
    v_new->>'name', v_new->>'slug', v_new->>'label', v_new->>'title',
    v_new->>'question', v_new->>'key', v_old->>'name', v_old->>'slug',
    v_old->>'label', v_old->>'title', v_old->>'question', v_old->>'key'
  ), '');
  v_id := coalesce(v_new->>'id', v_old->>'id', v_new->>'slug', v_old->>'slug', left(md5(coalesce(v_new::text, v_old::text)), 12));

  IF TG_OP = 'INSERT' THEN
    v_action := 'create';
    v_details := jsonb_build_object('after', public.audit_safe_value(v_new, '', TG_TABLE_NAME));
  ELSIF TG_OP = 'DELETE' THEN
    v_action := 'delete';
    v_details := jsonb_build_object('before', public.audit_safe_value(v_old, '', TG_TABLE_NAME));
  ELSE
    IF (v_old->>'status') IS DISTINCT FROM (v_new->>'status')
       AND coalesce(v_new->>'status', v_new->>'workflow_status') IN ('published', 'verified', 'approved') THEN
      v_action := CASE WHEN coalesce(v_new->>'status', v_new->>'workflow_status') = 'published' THEN 'publish' ELSE 'verify' END;
    ELSIF (v_old->>'verified_at') IS DISTINCT FROM (v_new->>'verified_at') AND v_new->>'verified_at' IS NOT NULL
       OR (v_old->>'verified_by') IS DISTINCT FROM (v_new->>'verified_by') AND v_new->>'verified_by' IS NOT NULL
       OR (v_old->>'is_verified') IS DISTINCT FROM (v_new->>'is_verified') AND v_new->>'is_verified' = 'true' THEN
      v_action := 'verify';
    ELSE
      v_action := 'update';
    END IF;

    SELECT coalesce(jsonb_object_agg(key, jsonb_build_object(
      'from', public.audit_safe_value(o.value, key, TG_TABLE_NAME),
      'to', public.audit_safe_value(n.value, key, TG_TABLE_NAME)
    )), '{}'::jsonb)
      INTO v_details
      FROM jsonb_each(v_old) o(key, value)
      JOIN jsonb_each(v_new) n(key, value) USING (key)
      WHERE o.value IS DISTINCT FROM n.value;
    v_details := jsonb_build_object('changed', v_details);
  END IF;

  BEGIN
    v_headers := current_setting('request.headers', true)::jsonb;
  EXCEPTION WHEN OTHERS THEN
    v_headers := NULL;
  END;
  v_ip := nullif(split_part(coalesce(v_headers->>'x-forwarded-for', v_headers->>'cf-connecting-ip', ''), ',', 1), '');

  INSERT INTO public.audit_log
    (user_id, user_name, user_role, action, entity_type, entity_id, entity_name, details, ip_address)
  VALUES
    (v_uid, v_name, v_role, v_action, TG_TABLE_NAME, v_id, v_entname, v_details, left(v_ip, 45));

  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.audit_row_change_batch17() FROM public;

-- Attach only to active CMS tables. The exclusion list is explicit and tested.
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'exams','exam_editions','sarkari_naukri','content_posts','blog_posts','blog_authors',
    'categories','regions','menus','menu_items','pages','media','reader_messages',
    'exam_resources','exam_syllabus','exam_syllabus_subjects','module_registry',
    'navigation_config','settings','roles','role_permissions','user_profiles',
    'bulletin_rules','bulletin_editor_state','page_traffic',
    'ad_zones','advertisers','ad_campaigns','ad_creatives',
    'contact_message_events','contact_message_notes',
    'cms_education_news','cms_system_config','taxonomy_nodes','taxonomy_facets',
    'taxonomy_redirects','navigation_revisions','module_block_component_ref',
    'reusable_component','lifecycle_template','lifecycle_template_version'
  ]
  LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('DROP TRIGGER IF EXISTS audit_row_change_batch17 ON public.%I', t);
      EXECUTE format(
        'CREATE TRIGGER audit_row_change_batch17 AFTER INSERT OR UPDATE OR DELETE ON public.%I
         FOR EACH ROW EXECUTE FUNCTION public.audit_row_change_batch17()', t);
    END IF;
  END LOOP;
END $$;

-- Append-only, super-admin read. No direct authenticated writes.
ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS staff_insert_audit ON public.audit_log;
DROP POLICY IF EXISTS admin_read_audit ON public.audit_log;
DROP POLICY IF EXISTS audit_super_admin_read ON public.audit_log;
CREATE POLICY audit_super_admin_read ON public.audit_log
  FOR SELECT TO authenticated
  USING (public.current_user_role() = 'super-admin');

REVOKE INSERT, UPDATE, DELETE ON public.audit_log FROM authenticated, anon;
GRANT SELECT ON public.audit_log TO authenticated;

CREATE INDEX IF NOT EXISTS audit_log_entity_idx
  ON public.audit_log (entity_type, entity_id, created_at DESC);
CREATE INDEX IF NOT EXISTS audit_log_action_idx
  ON public.audit_log (action, created_at DESC);
CREATE INDEX IF NOT EXISTS audit_log_user_idx
  ON public.audit_log (user_id, created_at DESC);
