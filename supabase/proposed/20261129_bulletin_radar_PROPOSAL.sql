-- =============================================================================
-- BULLETIN WEB RADAR — PROPOSAL ONLY — DO NOT APPLY WITHOUT OWNER APPROVAL
-- =============================================================================
-- Live read-only preflight, 2026-11-29 UTC:
--   all radar tables/functions = absent
--   page_traffic = present, 0 rows; cron.job = absent
--   pg_cron = absent; pg_net = present
--   exams_total=404; published_exams=397; verified_exams=5
--   exams_with_official_website=401; published_exams_with_official_website=394
--   published_vacancies=361; verified_vacancies=0; vacancies_with_official_link=0
--
-- Deliberately excluded: PET/entity tables, ai_providers, ai_request_logs,
-- social_config and every social_* table. This proposal never changes them.
--
-- SAFE PREFLIGHT PROBE — read-only; run this section by itself at any time.
-- Fresh counts are required again before the owner approves application.
-- =============================================================================

SELECT
  to_regclass('public.radar_settings')       AS radar_settings,
  to_regclass('public.radar_sources')        AS radar_sources,
  to_regclass('public.radar_items')          AS radar_items,
  to_regclass('public.radar_item_sources')   AS radar_item_sources,
  to_regclass('public.radar_dismissals')     AS radar_dismissals,
  to_regclass('public.radar_matches')        AS radar_matches,
  to_regclass('public.radar_changes')        AS radar_changes,
  to_regclass('public.radar_page_snapshots') AS radar_page_snapshots,
  to_regclass('public.radar_runs')           AS radar_runs,
  to_regclass('public.radar_run_sources')    AS radar_run_sources,
  to_regclass('cron.job')                    AS cron_job,
  (SELECT count(*) FROM public.page_traffic) AS page_traffic_rows,
  (SELECT count(*) FROM public.exams WHERE is_published = true) AS published_exams,
  (SELECT count(*) FROM public.exams WHERE is_published = true AND verified_at IS NOT NULL) AS verified_exams,
  (SELECT count(*) FROM public.exams WHERE NULLIF(btrim(official_website), '') IS NOT NULL) AS exams_with_official_website,
  (SELECT count(*) FROM public.sarkari_naukri WHERE workflow_status = 'published') AS published_vacancies,
  (SELECT count(*) FROM public.sarkari_naukri WHERE workflow_status = 'published' AND verified_at IS NOT NULL) AS verified_vacancies,
  (SELECT count(*) FROM public.sarkari_naukri WHERE NULLIF(btrim(official_notification_url), '') IS NOT NULL) AS vacancies_with_official_link;

-- =============================================================================
-- GUARDED APPLY — PROPOSAL ONLY
-- -----------------------------------------------------------------------------
-- The owner must explicitly set the custom approval guard before running this file
-- in the same session/transaction:
--   SET bulletin_radar.owner_approved = 'on';
-- The file deliberately does not set it for you. Any error aborts the transaction;
-- PostgreSQL rolls back every DDL/DML statement, so there is no partial schema.
--
-- This file creates NO extension, cron job, schedule, Edge Function, vault secret,
-- source enablement, public bulletin, social draft or AI/provider change.
-- =============================================================================

BEGIN;

DO $radar_guard$
DECLARE
  collision text;
BEGIN
  IF current_setting('bulletin_radar.owner_approved', true) IS DISTINCT FROM 'on' THEN
    RAISE EXCEPTION 'Bulletin radar proposal requires explicit owner approval in this transaction';
  END IF;

  SELECT string_agg(name, ', ' ORDER BY name) INTO collision
  FROM unnest(ARRAY[
    'radar_settings', 'radar_sources', 'radar_items', 'radar_item_sources',
    'radar_dismissals', 'radar_matches', 'radar_changes',
    'radar_page_snapshots', 'radar_runs', 'radar_run_sources'
  ]) AS names(name)
  WHERE to_regclass('public.' || name) IS NOT NULL;

  IF collision IS NOT NULL THEN
    RAISE EXCEPTION 'Bulletin radar proposal refused: existing object(s): %', collision;
  END IF;
END
$radar_guard$;

-- One singleton row. Collection starts OFF; dry-run starts ON. The first successful
-- collection is a silent baseline: items are stored as 'seen', never auto-dismissed.
CREATE TABLE public.radar_settings (
  singleton              boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  collection_enabled     boolean NOT NULL DEFAULT false,
  dry_run                boolean NOT NULL DEFAULT true,
  kill_switch            boolean NOT NULL DEFAULT false,
  daily_request_budget   integer NOT NULL DEFAULT 2500 CHECK (daily_request_budget BETWEEN 1 AND 100000),
  per_run_request_budget integer NOT NULL DEFAULT 150 CHECK (per_run_request_budget BETWEEN 1 AND 10000),
  daily_item_cap         integer NOT NULL DEFAULT 25 CHECK (daily_item_cap BETWEEN 1 AND 1000),
  max_sources_per_run    integer NOT NULL DEFAULT 8 CHECK (max_sources_per_run BETWEEN 1 AND 100),
  max_runtime_seconds    integer NOT NULL DEFAULT 120 CHECK (max_runtime_seconds BETWEEN 1 AND 150),
  min_interval_ms        integer NOT NULL DEFAULT 750 CHECK (min_interval_ms BETWEEN 0 AND 60000),
  baseline_completed_at timestamptz,
  updated_at             timestamptz NOT NULL DEFAULT now(),
  updated_by             uuid
);

INSERT INTO public.radar_settings (singleton) VALUES (true);

CREATE TABLE public.radar_sources (
  id                    text PRIMARY KEY,
  name                  text NOT NULL,
  kind                  text NOT NULL CHECK (kind IN ('official', 'news', 'aggregator')),
  region                text NOT NULL,
  body                  text NOT NULL,
  entry_url             text NOT NULL,
  feed_url              text,
  check_every_hours     integer NOT NULL CHECK (check_every_hours BETWEEN 1 AND 168),
  enabled               boolean NOT NULL DEFAULT false,
  usability             text NOT NULL CHECK (usability IN ('usable', 'conditional', 'intermittent', 'unusable')),
  last_http_status      integer,
  last_robots_status    integer,
  last_terms_status     integer,
  last_checked_at       timestamptz,
  last_success_at       timestamptz,
  consecutive_failures  integer NOT NULL DEFAULT 0 CHECK (consecutive_failures >= 0),
  notes                 text NOT NULL DEFAULT '',
  updated_by            uuid,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.radar_items (
  id               text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  fingerprint      text NOT NULL UNIQUE,
  title            text NOT NULL,
  link             text NOT NULL,
  published_at     timestamptz,
  deadline         timestamptz,
  detected_type    text NOT NULL CHECK (detected_type IN (
                     'new_vacancy', 'exam_notification', 'admit_card', 'answer_key',
                     'result', 'date_change', 'corrigendum', 'notice_withdrawn', 'other'
                   )),
  body_name        text,
  pillar           text NOT NULL DEFAULT 'government-exam' CHECK (pillar IN ('government-exam', 'entrance-exam', 'board-exam', 'university-exam', 'sarkari-naukri')),
  official         boolean NOT NULL DEFAULT false,
  usefulness_score integer NOT NULL DEFAULT 0,
  status           text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'seen', 'handled', 'dismissed')),
  first_seen_at    timestamptz NOT NULL DEFAULT now(),
  last_seen_at     timestamptz NOT NULL DEFAULT now(),
  handled_at       timestamptz,
  handled_by       uuid
);

-- Facts and source occurrences only. There is intentionally no body/content column.
CREATE TABLE public.radar_item_sources (
  item_id       text NOT NULL REFERENCES public.radar_items(id) ON DELETE CASCADE,
  source_id     text NOT NULL REFERENCES public.radar_sources(id) ON DELETE CASCADE,
  source_title  text NOT NULL,
  source_link   text NOT NULL,
  source_date   timestamptz,
  is_official   boolean NOT NULL DEFAULT false,
  PRIMARY KEY (item_id, source_id, source_link)
);

CREATE TABLE public.radar_dismissals (
  fingerprint   text PRIMARY KEY REFERENCES public.radar_items(fingerprint) ON DELETE CASCADE,
  dismissed_by  uuid,
  dismissed_at  timestamptz NOT NULL DEFAULT now(),
  reason        text NOT NULL DEFAULT ''
);

CREATE TABLE public.radar_matches (
  item_id       text NOT NULL REFERENCES public.radar_items(id) ON DELETE CASCADE,
  page_kind     text NOT NULL CHECK (page_kind IN ('exam', 'vacancy')),
  page_id       text NOT NULL,
  confidence    numeric(4,3) NOT NULL CHECK (confidence BETWEEN 0 AND 1),
  reasons       jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (item_id, page_kind, page_id)
);

CREATE TABLE public.radar_changes (
  id             text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  item_id        text REFERENCES public.radar_items(id) ON DELETE SET NULL,
  page_kind      text NOT NULL CHECK (page_kind IN ('exam', 'vacancy')),
  page_id        text NOT NULL,
  change_type    text NOT NULL CHECK (change_type IN (
                   'result', 'admit_card', 'answer_key', 'date_change',
                   'corrigendum', 'notice_withdrawn', 'link_dead'
                 )),
  field_name     text NOT NULL,
  previous_value text,
  next_value     text,
  evidence_url   text NOT NULL,
  official       boolean NOT NULL DEFAULT false,
  status         text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'reviewed', 'dismissed', 'applied')),
  reviewed_by    uuid,
  reviewed_at    timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now()
);

-- Only normalized extracted facts and their hash; never raw HTML or article prose.
CREATE TABLE public.radar_page_snapshots (
  page_kind     text NOT NULL CHECK (page_kind IN ('exam', 'vacancy')),
  page_id       text NOT NULL,
  official_url  text NOT NULL,
  facts_hash    text NOT NULL,
  facts         jsonb NOT NULL,
  http_status   integer,
  checked_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (page_kind, page_id)
);

CREATE TABLE public.radar_runs (
  id                text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  started_at        timestamptz NOT NULL DEFAULT now(),
  finished_at       timestamptz,
  status            text NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'ok', 'partial', 'budget_exhausted', 'quota_exhausted', 'killed', 'failed')),
  dry_run           boolean NOT NULL,
  kill_switch       boolean NOT NULL,
  baseline          boolean NOT NULL DEFAULT false,
  request_count     integer NOT NULL DEFAULT 0,
  item_count        integer NOT NULL DEFAULT 0,
  baseline_item_count integer NOT NULL DEFAULT 0,
  error_count       integer NOT NULL DEFAULT 0,
  budget_exhausted  boolean NOT NULL DEFAULT false
);

CREATE TABLE public.radar_run_sources (
  run_id        text NOT NULL REFERENCES public.radar_runs(id) ON DELETE CASCADE,
  source_id     text NOT NULL,
  status        text NOT NULL CHECK (status IN ('ok', 'skipped', 'timeout', 'http_error', 'parse_error', 'budget_exhausted', 'killed')),
  http_status   integer,
  request_count integer NOT NULL DEFAULT 0,
  item_count    integer NOT NULL DEFAULT 0,
  error_code    text,
  error_message text,
  duration_ms   integer,
  PRIMARY KEY (run_id, source_id)
);

CREATE INDEX radar_items_new_idx ON public.radar_items (status, first_seen_at DESC);
CREATE INDEX radar_items_type_idx ON public.radar_items (detected_type, first_seen_at DESC);
CREATE INDEX radar_items_official_idx ON public.radar_items (official, first_seen_at DESC);
CREATE INDEX radar_matches_page_idx ON public.radar_matches (page_kind, page_id);
CREATE INDEX radar_changes_page_idx ON public.radar_changes (page_kind, page_id, created_at DESC);
CREATE INDEX radar_changes_status_idx ON public.radar_changes (status, created_at DESC);
CREATE INDEX radar_run_sources_source_idx ON public.radar_run_sources (source_id, run_id DESC);

-- Fetch permission: manual dry-run may fetch while scheduled collection remains OFF.
CREATE FUNCTION public.radar_fetch_allowed()
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path TO 'public'
AS $$
  SELECT NOT kill_switch AND (dry_run OR collection_enabled)
  FROM public.radar_settings
  WHERE singleton;
$$;

-- Write permission: dry-run can never write radar facts.
CREATE FUNCTION public.radar_write_allowed()
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path TO 'public'
AS $$
  SELECT NOT kill_switch AND collection_enabled AND NOT dry_run
  FROM public.radar_settings
  WHERE singleton;
$$;

CREATE FUNCTION public.radar_dismiss_item(p_item_id text, p_reason text default '')
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_fingerprint text;
BEGIN
  IF NOT public.current_user_has_permission('edit_any_post') THEN
    RAISE EXCEPTION 'edit_any_post permission required';
  END IF;
  SELECT fingerprint INTO v_fingerprint FROM public.radar_items WHERE id = p_item_id;
  IF v_fingerprint IS NULL THEN RAISE EXCEPTION 'Radar item not found'; END IF;
  UPDATE public.radar_items
    SET status = 'dismissed', handled_at = now(), handled_by = auth.uid()
    WHERE id = p_item_id;
  INSERT INTO public.radar_dismissals (fingerprint, dismissed_by, reason)
  VALUES (v_fingerprint, auth.uid(), left(p_reason, 500))
  ON CONFLICT (fingerprint) DO NOTHING;
END;
$$;

CREATE FUNCTION public.radar_review_change(p_change_id text, p_status text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF NOT public.current_user_has_permission('edit_any_post') THEN
    RAISE EXCEPTION 'edit_any_post permission required';
  END IF;
  IF p_status NOT IN ('reviewed', 'dismissed', 'applied') THEN
    RAISE EXCEPTION 'Invalid review status';
  END IF;
  UPDATE public.radar_changes
    SET status = p_status, reviewed_by = auth.uid(), reviewed_at = now()
    WHERE id = p_change_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Radar change not found'; END IF;
END;
$$;

CREATE FUNCTION public.radar_set_source_enabled(p_source_id text, p_enabled boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_usability text;
BEGIN
  IF NOT public.current_user_has_permission('manage_settings') THEN
    RAISE EXCEPTION 'manage_settings permission required';
  END IF;
  SELECT usability INTO v_usability FROM public.radar_sources WHERE id = p_source_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Radar source not found'; END IF;
  IF p_enabled AND v_usability = 'unusable' THEN
    RAISE EXCEPTION 'Unusable sources cannot be enabled; use a named dry run for diagnostics';
  END IF;
  UPDATE public.radar_sources
    SET enabled = p_enabled, updated_at = now(), updated_by = auth.uid()
    WHERE id = p_source_id;
END;
$$;

CREATE FUNCTION public.radar_set_kill_switch(p_enabled boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF NOT public.current_user_has_permission('manage_settings') THEN
    RAISE EXCEPTION 'manage_settings permission required';
  END IF;
  UPDATE public.radar_settings
    SET kill_switch = p_enabled, updated_at = now(), updated_by = auth.uid()
    WHERE singleton;
END;
$$;

CREATE FUNCTION public.radar_set_collection_enabled(p_enabled boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF NOT public.current_user_has_permission('manage_settings') THEN
    RAISE EXCEPTION 'manage_settings permission required';
  END IF;
  UPDATE public.radar_settings
    SET collection_enabled = p_enabled, updated_at = now(), updated_by = auth.uid()
    WHERE singleton;
END;
$$;

CREATE FUNCTION public.radar_set_dry_run(p_enabled boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF NOT public.current_user_has_permission('manage_settings') THEN
    RAISE EXCEPTION 'manage_settings permission required';
  END IF;
  UPDATE public.radar_settings
    SET dry_run = p_enabled, updated_at = now(), updated_by = auth.uid()
    WHERE singleton;
END;
$$;

CREATE FUNCTION public.radar_add_manual_lead(
  p_item_id text,
  p_fingerprint text,
  p_title text,
  p_link text,
  p_detected_type text,
  p_body_name text,
  p_pillar text,
  p_source_id text,
  p_published_at timestamptz,
  p_deadline timestamptz,
  p_official_confirmed boolean
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_kind text;
  v_is_official boolean;
  v_item_id text;
BEGIN
  IF NOT public.current_user_has_permission('edit_any_post') THEN
    RAISE EXCEPTION 'edit_any_post permission required';
  END IF;
  IF left(p_item_id, 160) <> p_item_id OR left(p_fingerprint, 160) <> p_fingerprint
     OR left(p_title, 240) <> p_title OR p_title = ''
     OR p_link !~ '^https?://'
     OR p_detected_type NOT IN ('new_vacancy', 'exam_notification', 'admit_card', 'answer_key', 'result', 'date_change', 'corrigendum', 'notice_withdrawn', 'other')
     OR p_pillar NOT IN ('government-exam', 'entrance-exam', 'board-exam', 'university-exam', 'sarkari-naukri') THEN
    RAISE EXCEPTION 'Invalid manual lead facts';
  END IF;
  SELECT kind INTO v_kind FROM public.radar_sources WHERE id = p_source_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Radar source not found'; END IF;
  v_is_official := v_kind = 'official' AND COALESCE(p_official_confirmed, false);

  INSERT INTO public.radar_items (
    id, fingerprint, title, link, published_at, deadline, detected_type,
    body_name, pillar, official, status, first_seen_at, last_seen_at
  ) VALUES (
    p_item_id, p_fingerprint, p_title, p_link, p_published_at, p_deadline, p_detected_type,
    p_body_name, p_pillar, v_is_official, 'new', now(), now()
  )
  ON CONFLICT (fingerprint) DO UPDATE SET
    last_seen_at = now(),
    official = public.radar_items.official OR EXCLUDED.official
  RETURNING id INTO v_item_id;

  INSERT INTO public.radar_item_sources (
    item_id, source_id, source_title, source_link, source_date, is_official
  ) VALUES (
    v_item_id, p_source_id, p_title, p_link, p_published_at, v_is_official
  )
  ON CONFLICT (item_id, source_id, source_link) DO UPDATE SET
    is_official = public.radar_item_sources.is_official OR EXCLUDED.is_official;

  RETURN v_item_id;
END;
$$;

-- Read: working editors. Writes: controlled RPCs above or service_role collector only.
ALTER TABLE public.radar_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.radar_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.radar_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.radar_item_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.radar_dismissals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.radar_matches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.radar_changes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.radar_page_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.radar_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.radar_run_sources ENABLE ROW LEVEL SECURITY;

DO $radar_policies$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'radar_settings', 'radar_sources', 'radar_items', 'radar_item_sources',
    'radar_dismissals', 'radar_matches', 'radar_changes',
    'radar_page_snapshots', 'radar_runs', 'radar_run_sources'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS radar_editor_read ON public.%I', t);
    EXECUTE format(
      'CREATE POLICY radar_editor_read ON public.%I FOR SELECT TO authenticated
       USING (public.current_user_has_permission(''edit_own_post'')
           OR public.current_user_has_permission(''edit_any_post''))', t
    );
    EXECUTE format('REVOKE ALL ON public.%I FROM authenticated, anon', t);
    EXECUTE format('GRANT SELECT ON public.%I TO authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
  END LOOP;
END
$radar_policies$;

REVOKE ALL ON FUNCTION public.radar_fetch_allowed() FROM public;
REVOKE ALL ON FUNCTION public.radar_write_allowed() FROM public;
REVOKE ALL ON FUNCTION public.radar_dismiss_item(text, text) FROM public;
REVOKE ALL ON FUNCTION public.radar_review_change(text, text) FROM public;
REVOKE ALL ON FUNCTION public.radar_set_source_enabled(text, boolean) FROM public;
REVOKE ALL ON FUNCTION public.radar_set_kill_switch(boolean) FROM public;
REVOKE ALL ON FUNCTION public.radar_set_collection_enabled(boolean) FROM public;
REVOKE ALL ON FUNCTION public.radar_set_dry_run(boolean) FROM public;
REVOKE ALL ON FUNCTION public.radar_add_manual_lead(text, text, text, text, text, text, text, text, timestamptz, timestamptz, boolean) FROM public;
GRANT EXECUTE ON FUNCTION public.radar_fetch_allowed() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.radar_write_allowed() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.radar_dismiss_item(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.radar_review_change(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.radar_set_source_enabled(text, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.radar_set_kill_switch(boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.radar_set_collection_enabled(boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.radar_set_dry_run(boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.radar_add_manual_lead(text, text, text, text, text, text, text, text, timestamptz, timestamptz, boolean) TO authenticated;

-- Verified audit seed. Every source starts OFF. Conditional/unusable rows are retained
-- for editor visibility and manual retry, never scheduled collection.
INSERT INTO public.radar_sources (
  id, name, kind, region, body, entry_url, feed_url, check_every_hours,
  enabled, usability, last_http_status, last_robots_status, last_terms_status,
  last_checked_at, notes
) VALUES
  ('upsc', 'UPSC', 'official', 'India', 'Union Public Service Commission', 'https://upsc.gov.in/', NULL, 6, false, 'unusable', 403, 403, NULL, '2026-11-28T19:29:56.028Z', 'HTTP 403 from audit environment'),
  ('ssc', 'SSC', 'official', 'India', 'Staff Selection Commission', 'https://ssc.gov.in/', NULL, 6, false, 'conditional', 200, 404, NULL, '2026-11-28T19:29:57.616Z', 'Reachable root; no feed or notice links extracted'),
  ('upsssc', 'UPSSSC', 'official', 'Uttar Pradesh', 'Uttar Pradesh Subordinate Services Selection Commission', 'https://upsssc.gov.in/', NULL, 6, false, 'unusable', 0, 0, NULL, '2026-11-28T19:29:58.814Z', 'fetch failed from audit environment'),
  ('rsmssb', 'RSMSSB', 'official', 'Rajasthan', 'Rajasthan Staff Selection Board', 'https://rsmssb.rajasthan.gov.in/', NULL, 6, false, 'unusable', 0, 0, NULL, '2026-11-28T19:29:59.799Z', 'fetch failed from audit environment'),
  ('aiims-exams', 'AIIMS Exams', 'official', 'India', 'All India Institute of Medical Sciences', 'https://www.aiimsexams.ac.in/', NULL, 12, false, 'usable', 200, 404, 200, '2026-11-28T19:30:01.163Z', 'Notice links present; privacy page has no automated-access prohibition found'),
  ('ibps', 'IBPS', 'official', 'India', 'Institute of Banking Personnel Selection', 'https://www.ibps.in/', 'https://www.ibps.in/index.php/feed/', 12, false, 'usable', 200, 404, NULL, '2026-11-28T19:30:03.175Z', 'Official feed present'),
  ('nta', 'NTA', 'official', 'India', 'National Testing Agency', 'https://nta.ac.in/', NULL, 6, false, 'usable', 200, 404, NULL, '2026-11-28T19:30:04.693Z', 'Notice links present'),
  ('cbse', 'CBSE', 'official', 'India', 'Central Board of Secondary Education', 'https://www.cbse.gov.in/', NULL, 12, false, 'unusable', 403, 403, NULL, '2026-11-28T19:30:06.668Z', 'HTTP 403 from audit environment'),
  ('upmsp', 'UP Board', 'official', 'Uttar Pradesh', 'Uttar Pradesh Madhyamik Shiksha Parishad', 'https://upmsp.edu.in/', NULL, 12, false, 'usable', 200, 200, NULL, '2026-11-28T19:30:09.186Z', 'Applicable robots rule is User-agent * Allow /; bot-specific AI disallows do not match collector UA'),
  ('mpbse', 'MPBSE', 'official', 'Madhya Pradesh', 'Madhya Pradesh Board of Secondary Education', 'https://mpbse.nic.in/', NULL, 12, false, 'unusable', 0, 0, NULL, '2026-11-28T19:30:31.216Z', 'fetch failed from audit environment'),
  ('cgbse', 'CGBSE', 'official', 'Chhattisgarh', 'Chhattisgarh Board of Secondary Education', 'https://cgbse.nic.in/', NULL, 12, false, 'usable', 200, 404, NULL, '2026-11-28T19:30:32.973Z', 'Notice links present'),
  ('raj-board', 'Rajasthan Board', 'official', 'Rajasthan', 'Board of Secondary Education, Rajasthan', 'https://rajeduboard.rajasthan.gov.in/', NULL, 12, false, 'conditional', 200, 200, NULL, '2026-11-28T19:30:34.267Z', 'Reachable root; no item links extracted'),
  ('gseb', 'GSEB', 'official', 'Gujarat', 'Gujarat Secondary and Higher Secondary Education Board', 'https://www.gseb.org/', NULL, 12, false, 'usable', 200, 404, NULL, '2026-11-28T19:30:35.514Z', 'Notice links present'),
  ('ignou', 'IGNOU', 'official', 'India', 'Indira Gandhi National Open University', 'https://www.ignou.ac.in/', NULL, 12, false, 'usable', 200, 404, NULL, '2026-11-28T19:30:37.505Z', 'Notice link present'),
  ('up-police', 'UP Police', 'official', 'Uttar Pradesh', 'Uttar Pradesh Police', 'https://uppolice.gov.in/', NULL, 6, false, 'intermittent', 0, 0, NULL, '2026-11-28T19:31:28.277Z', 'Earlier audit returned 200; final audit timed out'),
  ('indian-express-education', 'Indian Express Education', 'news', 'India', 'Indian Express', 'https://indianexpress.com/section/education/feed/', 'https://indianexpress.com/section/education/feed/', 6, false, 'usable', 200, 200, NULL, '2026-11-28T19:31:29.366Z', 'News feed; never official proof'),
  ('the-hindu-education', 'The Hindu Education', 'news', 'India', 'The Hindu', 'https://www.thehindu.com/education/feeds/default.aspx', NULL, 6, false, 'unusable', 404, 200, 200, '2026-11-28T19:31:31.726Z', 'Audited feed URL returned 404'),
  ('employment-news', 'Employment News', 'official', 'India', 'Employment News, Ministry of Information and Broadcasting', 'https://employmentnews.gov.in/', NULL, 12, false, 'unusable', 0, 0, NULL, '2026-11-28T19:31:53.795Z', 'fetch failed from audit environment'),
  ('sarkariresult', 'SarkariResult', 'aggregator', 'India', 'SarkariResult', 'https://www.sarkariresult.com/', 'https://www.sarkariresult.com/feed/', 12, false, 'conditional', 200, 200, 200, '2026-11-28T19:31:55.035Z', 'Aggregator only; never official proof'),
  ('freejobalert', 'Free Job Alert', 'aggregator', 'India', 'FreeJobAlert', 'https://www.freejobalert.com/', 'https://www.freejobalert.com/feed/', 12, false, 'conditional', 200, 200, 200, '2026-11-28T19:31:56.921Z', 'Aggregator only; never official proof')
ON CONFLICT (id) DO NOTHING;

COMMIT;

-- =============================================================================
-- NO SCHEDULE IS CREATED HERE.
-- Applying this proposal does not deploy a collector and does not enable collection.
-- P3 must obtain separate exact owner approval for each of those actions.
-- =============================================================================
