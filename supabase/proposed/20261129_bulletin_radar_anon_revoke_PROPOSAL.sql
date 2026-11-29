-- Bulletin radar RPC privilege correction — PROPOSAL ONLY.
-- Reason: Supabase default privileges granted EXECUTE to anon on newly created
-- public functions. REVOKE FROM public alone did not remove those explicit anon
-- grants. This proposal changes function privileges only; it changes no table,
-- row, setting, source, extension, schedule, Vault secret, or Edge Function.

REVOKE ALL ON FUNCTION public.radar_fetch_allowed() FROM public, anon;
REVOKE ALL ON FUNCTION public.radar_write_allowed() FROM public, anon;
REVOKE ALL ON FUNCTION public.radar_dismiss_item(text, text) FROM public, anon;
REVOKE ALL ON FUNCTION public.radar_review_change(text, text) FROM public, anon;
REVOKE ALL ON FUNCTION public.radar_set_source_enabled(text, boolean) FROM public, anon;
REVOKE ALL ON FUNCTION public.radar_set_kill_switch(boolean) FROM public, anon;
REVOKE ALL ON FUNCTION public.radar_set_collection_enabled(boolean) FROM public, anon;
REVOKE ALL ON FUNCTION public.radar_set_dry_run(boolean) FROM public, anon;
REVOKE ALL ON FUNCTION public.radar_add_manual_lead(text, text, text, text, text, text, text, text, timestamptz, timestamptz, boolean) FROM public, anon;
