-- Applied via Supabase MCP apply_migration on 2026-11-29.
-- Recorded version: 20261129093630, name: bulletin_radar_anon_revoke.
-- Owner-approved proposal SHA-256: AB62134D817653126514178C40E723C9D3A6168AFCC096708460B047A98A0867.
-- Scope: function privileges only. No table, row, source, setting, extension,
-- schedule, Vault secret, or Edge Function change.
-- Forced-abort proof restored all nine anon grants before this apply.

REVOKE ALL ON FUNCTION public.radar_fetch_allowed() FROM public, anon;
REVOKE ALL ON FUNCTION public.radar_write_allowed() FROM public, anon;
REVOKE ALL ON FUNCTION public.radar_dismiss_item(text, text) FROM public, anon;
REVOKE ALL ON FUNCTION public.radar_review_change(text, text) FROM public, anon;
REVOKE ALL ON FUNCTION public.radar_set_source_enabled(text, boolean) FROM public, anon;
REVOKE ALL ON FUNCTION public.radar_set_kill_switch(boolean) FROM public, anon;
REVOKE ALL ON FUNCTION public.radar_set_collection_enabled(boolean) FROM public, anon;
REVOKE ALL ON FUNCTION public.radar_set_dry_run(boolean) FROM public, anon;
REVOKE ALL ON FUNCTION public.radar_add_manual_lead(text, text, text, text, text, text, text, text, timestamptz, timestamptz, boolean) FROM public, anon;
