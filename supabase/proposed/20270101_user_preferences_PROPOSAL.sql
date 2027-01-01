-- =====================================================================================
-- P-3 PROPOSAL — per-user editor preferences (NOT APPLIED, NOT NEEDED YET)
-- Written for the editor-modes design, 2027-01-01. docs/design/editor-modes.md §6.1, D-6.
-- Waits for the owner's exact word: "APPLY USER PREFERENCES".
-- =====================================================================================
--
-- WHY THE DESIGN DOES NOT NEED THIS: verified read-only on 2027-01-01 —
--   * public.user_profiles columns are id, name, avatar, role_id, is_active, last_login,
--     created_at, must_change_password (+ auth linkage). There is NO preferences/jsonb
--     column.
--   * public.settings is GLOBAL key/value jsonb with a `group` column
--     (24 keys: ads, ai, appearance, database, general, integrations, notifications).
--     Storing a per-user editor mode there would show one person's choice to everyone.
--   * There is no user_settings table at all.
-- So the "remember the editor mode" requirement is met with localStorage, following the
-- existing per-user precedent: pages/messages/MessagesListPage.tsx:74-83 stores a per-user
-- column layout the same way. This file exists ONLY so the upgrade path is written down if
-- the owner later wants the choice to follow the user to another machine.
--
-- WHAT WOULD DEPEND ON IT: the mode toggle and nothing else. No content, no permission, no
-- public page reads this column.
--
-- READ-ONLY PRE-FLIGHT:
--   select column_name from information_schema.columns
--    where table_schema='public' and table_name='user_profiles';   -- must not list preferences
--   select count(*) from public.user_profiles;                      -- live user count
--
-- SAFE TO APPLY ONLY WHEN ALL ARE TRUE:
--   1. the column is genuinely absent (pre-flight);
--   2. it is additive and nullable-with-default, so every existing INSERT/UPDATE keeps working;
--   3. no secret, token or PII is ever stored in it — the CMS rule is that preferences hold
--      UI state only (mode, last tab, panel widths).

BEGIN;

ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS preferences jsonb NOT NULL DEFAULT '{}'::jsonb;

COMMENT ON COLUMN public.user_profiles.preferences IS
  'Per-user UI state only (editor mode, last open tab, panel sizes). Never a secret, never '
  'content, never a permission. Written by the CMS as the signed-in owner of the row; '
  'default '{}' means "fall back to the role default". Added as a proposal only — see '
  'docs/design/editor-modes.md §6.1.';

-- Shape guard: a jsonb column can hold anything, so pin the one contract that matters —
-- it must be an object, and the mode must be one of the three the app knows.
ALTER TABLE public.user_profiles DROP CONSTRAINT IF EXISTS user_profiles_preferences_object;
ALTER TABLE public.user_profiles
  ADD CONSTRAINT user_profiles_preferences_object
  CHECK (jsonb_typeof(preferences) = 'object');

ALTER TABLE public.user_profiles DROP CONSTRAINT IF EXISTS user_profiles_editor_mode_valid;
ALTER TABLE public.user_profiles
  ADD CONSTRAINT user_profiles_editor_mode_valid
  CHECK (preferences->>'editorMode' IS NULL
      OR preferences->>'editorMode' IN ('detailed','guided','advanced'));

-- Ownership: a user may write only their own row. user_profiles already has RLS policies for
-- the staff paths; these two statements do NOT replace them, they only make sure the new
-- column cannot be edited through a policy that would otherwise allow a wide UPDATE. The
-- existing policies stay authoritative.
REVOKE UPDATE (preferences) ON public.user_profiles FROM PUBLIC, anon;
GRANT  UPDATE (preferences) ON public.user_profiles TO authenticated;

-- ---- VERIFY --------------------------------------------------------------------------
-- select column_name, data_type, is_nullable, column_default from information_schema.columns
--  where table_name='user_profiles' and column_name='preferences';
-- select conname, contype from pg_constraint where conrelid='public.user_profiles'::regclass
--  and conname like 'user_profiles_%';

-- ---- ROLLBACK -------------------------------------------------------------------------
-- ALTER TABLE public.user_profiles DROP CONSTRAINT IF EXISTS user_profiles_editor_mode_valid;
-- ALTER TABLE public.user_profiles DROP CONSTRAINT IF EXISTS user_profiles_preferences_object;
-- ALTER TABLE public.user_profiles DROP COLUMN IF EXISTS preferences;

ROLLBACK;
-- Ends in ROLLBACK deliberately. Until the owner approves, the toggle stays localStorage-only
-- and no migration for this belongs in supabase/migrations.
