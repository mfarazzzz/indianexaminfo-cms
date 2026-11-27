-- ============================================================================
-- R2 PROPOSAL — put /resources in the CMS footer (Resources column)
-- Owner batch 14. NOT APPLIED. The owner's word is: "APPLY FOOTER RESOURCES"
-- ============================================================================
--
-- THE PROBLEM (verified on the LIVE database 2026-11-24, read-only)
-- /resources is one of the last two orphans in the live crawl. Measured against the live
-- sitemap after the f002201 deploy (qa/parity/crawl-hygiene-live-postpush.txt,
-- 2026-11-20T17:59:28Z, 873 URLs crawled, all 200):
--   ORPHANS (200, no inbound from any other sitemap page): 2
--     https://www.indianexaminfo.com/resources
--     https://www.indianexaminfo.com/sarkari-naukri/central-government-jobs/fci-manager
-- The fci-manager one is CANCELLED / HOLD — it stays an orphan, that decision is the
-- owner's. /resources is the one this proposal closes. Nothing on the site links to it.
--
-- WHY. The frontend's chrome reads exactly ONE menu: `footer-nav`
-- (components/layout/Footer.tsx line 15, getMenuBySlug("footer-nav")). Three other
-- menu rows already point at /resources and none of them is rendered anywhere:
--
--   menu slug              label            url         col/order  is_active
--   primary-nav            Resources        /resources  0/5        true
--   entrance-exams-mega    Exam Pattern     /resources  2/2        true
--   quick-access-bar       Counselling      /resources  0/7        true
--
-- Proof that they are not rendered, not merely mis-cached: the built page for
-- /sarkari-naukri/up-swasthya-vibhag-ambulance-driver-2026 (194,116 B, served by
-- the local production build) contains href="/admission" 13 times, href="/blog" 5
-- times and href="/resources" ZERO times. Across 144 prerendered HTML files the
-- only file containing href="/resources" is resources.html itself.
-- So the ONLY way the site chrome can link /resources is a `footer-nav` row.
--
-- THE ROW THAT GOES IN (exact live state of the Resources column, column_index 2)
--   f6000000-…-000000000020  Resources          null              0  heading
--   f6000000-…-000000000021  Admit Card         /admit-card       1
--   f6000000-…-000000000022  Results            /results          2
--   f6000000-…-000000000023  Syllabus           /syllabus         3
--   f6000000-…-000000000024  Previous Papers    /previous-papers  4
--   f6000000-…-000000000025  Mock Tests         /mock-test        5
--   f6000000-…-000000000026  Study Material     /study-material   6
-- All seven is_active=true. One row is added at order_index 7, label
-- "All Resources", url /resources, in the same column, with the next free id in
-- the same …002x series. Nothing existing is updated, reordered or deleted.
--
-- Live counts this proposal was written against (single SELECT, 2026-11-24):
--   menu_items rows, all menus ..................... 168
--   menu_items rows in footer-nav ..................  27
--   footer-nav rows pointing at /resources .........   0
--   menu_items rows anywhere pointing at /resources  ... 3 (the dead three above)
--
-- WHY IT WILL RENDER. The footer drops only hub links whose hub has no records
-- (Footer.tsx lines 36-42 via lib/hubs/contentHubs). /resources is not one of the
-- eight CONTENT_HUBS, so isHubHref("/resources") is false and the row is always
-- rendered — it cannot be swallowed by the empty-hub rule.
--
-- VISIBILITY. The footer is a server component reading a cached menu; the link
-- appears after the next revalidation/redeploy of the frontend, not on a restart.
--
-- ROLLBACK: the block at the bottom deletes exactly this row, by id AND url AND
-- label, menu, position and proposal marker. Rollback also needs owner approval
-- and fresh counts; it refuses a row that has since been edited.
-- ---------------------------------------------------------------------------

BEGIN;

-- Serialize this guarded insert with other menu edits; only after owner approval.
LOCK TABLE public.menu_items IN SHARE ROW EXCLUSIVE MODE;

-- ── PRE-FLIGHT: what the Resources column says right now ────────────────────
SELECT mi.id, mi.label, mi.url, mi.column_index, mi.order_index, mi.is_active
FROM public.menu_items mi
JOIN public.menus m ON m.id = mi.menu_id
WHERE m.slug = 'footer-nav'
  AND mi.column_index = 2
ORDER BY mi.order_index;

-- ── THE CHANGE: one row, six guards, idempotent ─────────────────────────────
-- Every guard is a fact this proposal was written against. If any of them has
-- moved — the footer menu is gone, the heading was renamed, the column is not
-- the seven rows this file lists, the total footer row count changed, /resources
-- is already in the footer, or the id is already taken — the INSERT matches no
-- row and the file is a no-op. It can therefore be run twice accidentally with
-- no effect the second time.
INSERT INTO public.menu_items (
  id, menu_id, parent_id, label, url, opens_in_new_tab,
  order_index, is_active, item_type, column_index, metadata
)
SELECT
  'f6000000-0000-0000-0000-000000000027'::uuid,
  'a1000000-0000-0000-0000-000000000003'::uuid,
  NULL,
  'All Resources',
  '/resources',
  false,
  7,
  true,
  'link',
  2,
  '{"proposal":"batch14-footer-resources"}'::jsonb
WHERE
  -- the footer menu is the one this file names, and it is still called footer-nav
  EXISTS (SELECT 1 FROM public.menus m
           WHERE m.id = 'a1000000-0000-0000-0000-000000000003'::uuid
             AND m.slug = 'footer-nav')
  -- the Resources heading is still the heading of column 2
  AND EXISTS (SELECT 1 FROM public.menu_items h
               WHERE h.id = 'f6000000-0000-0000-0000-000000000020'::uuid
                 AND h.menu_id = 'a1000000-0000-0000-0000-000000000003'::uuid
                 AND h.label = 'Resources'
                 AND h.url IS NULL
                 AND h.item_type = 'heading'
                 AND h.is_active = true
                 AND h.order_index = 0
                 AND h.column_index = 2)
  -- column 2 is still exactly the seven rows listed above
  AND (SELECT count(*) FROM public.menu_items mi
        JOIN public.menus m ON m.id = mi.menu_id
       WHERE m.slug = 'footer-nav' AND mi.column_index = 2) = 7
  -- footer-nav still has the 27 rows counted on 2026-11-24
  AND (SELECT count(*) FROM public.menu_items mi
        JOIN public.menus m ON m.id = mi.menu_id
       WHERE m.slug = 'footer-nav') = 27
  -- nothing in the footer points at /resources yet
  AND NOT EXISTS (SELECT 1 FROM public.menu_items mi
                    JOIN public.menus m ON m.id = mi.menu_id
                   WHERE m.slug = 'footer-nav' AND mi.url = '/resources')
  -- and the id this file uses is still free
  AND NOT EXISTS (SELECT 1 FROM public.menu_items x
                   WHERE x.id = 'f6000000-0000-0000-0000-000000000027'::uuid)
ON CONFLICT (id) DO NOTHING;

-- ── VERIFY: the column, expected to end with "All Resources | /resources | 7" ──
SELECT mi.label, mi.url, mi.column_index, mi.order_index, mi.is_active
FROM public.menu_items mi
JOIN public.menus m ON m.id = mi.menu_id
WHERE m.slug = 'footer-nav'
  AND mi.column_index = 2
ORDER BY mi.order_index;

COMMIT;

-- ── ROLLBACK (run on its own; removes exactly the row this file adds) ────────
-- DELETE FROM public.menu_items
--  WHERE id = 'f6000000-0000-0000-0000-000000000027'
--    AND url = '/resources'
--    AND label = 'All Resources'
--    AND menu_id = 'a1000000-0000-0000-0000-000000000003'
--    AND column_index = 2 AND order_index = 7 AND parent_id IS NULL
--    AND item_type = 'link' AND is_active = true AND opens_in_new_tab = false
--    AND metadata = '{"proposal":"batch14-footer-resources"}'::jsonb;
