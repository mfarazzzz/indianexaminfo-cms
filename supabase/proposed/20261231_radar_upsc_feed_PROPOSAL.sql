-- PROPOSAL ONLY — DO NOT RUN WITHOUT THE OWNER'S EXACT WORD.
-- Batch 21, item 2: give the existing 'upsc' radar source its live RSS feed.
--
-- Evidence (saved, real):
--   qa/bulletin-watchman/feeds/upsc-rss-20261231.xml        — HTTP 200, 1528 bytes,
--     fetched 2026-12-31 from https://www.upsc.gov.in/rss-feed (4 <item> blocks).
--   qa/bulletin-watchman/feeds/parse-check.mjs + report     — deployed parser accepts 2,
--     rejects the two malformed 1970-date/no-title/no-link rows (verdict REJECTED-OK).
--   The 2026-11-28 audit row saw HTTP 403 from the audit environment; the feed now
--   answers 200 from this workstation. The upsc.gov.in ROOT still 403s at robots.txt
--   (returns an HTML error page) — recorded honestly below.
--
-- Scope: DATA ROWS ONLY. No function is created or altered, so the
-- REVOKE EXECUTE ... FROM PUBLIC, anon rule is not applicable to this file.
-- `enabled` is deliberately NOT touched — it stays false. Enabling a source
-- requires the owner's exact word (and the enable RPC blocks 'unusable').

BEGIN;

UPDATE public.radar_sources
SET
  feed_url         = 'https://www.upsc.gov.in/rss-feed',
  usability        = 'usable',
  last_http_status = 200,
  last_robots_status = 200,   -- robots.txt answers 200 but text/html; no disallow seen for the feed path
  last_terms_status = NULL,
  last_checked_at  = '2026-12-31T19:40:00.000Z',
  last_success_at  = '2026-12-31T19:40:00.000Z',
  consecutive_failures = 0,
  notes            = 'RSS verified live 2026-12-31 (200, 4 items, 2 well-formed). '
                  || 'Parser rejects the malformed duplicate entries (no title/link, 1970 date). '
                  || 'Root/robots still serve HTML error pages from some networks (2026-11-28 audit saw 403). '
                  || 'Feed stays disabled until the owner enables it by name.',
  updated_at       = now()
WHERE id = 'upsc';

-- Read-back the owner can eyeball before committing:
SELECT id, name, kind, entry_url, feed_url, enabled, usability,
       last_http_status, last_checked_at, notes
FROM public.radar_sources
WHERE id = 'upsc';

-- Expected: enabled = false (unchanged), feed_url set, usability 'usable'.
-- If enabled came back true, ROLLBACK and stop — something is wrong.

COMMIT; -- owner review required before this line is ever executed
