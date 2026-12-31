# UP CM-KAMAL Yojana — article package (ready to publish)

One approved article row for `blog_posts`. Everything needed to publish lives here;
the SQL proposal is in `indianexaminfo-cms/supabase/proposed/`.

## Target URL (self-canonical, code-derived)
`https://www.indianexaminfo.com/blog/career-guidance/up-cm-kamal-yojana`

## Files
| File | What it is |
|---|---|
| `article-body.html` | The article body exactly as the CMS editor's HTML field takes it (plain `h2/h3/p/ul/ol/blockquote/a`, every heading carries an `id`). |
| `fields.json` | Every `blog_posts` column value (generated from the body by `qa/article-cm-kamal/gen-check.mjs`). |
| `faqs.json` | 8 FAQ items — the SAME objects go into the visible FAQ section and the FAQPage schema (parity by construction). |
| `schema-preview.json` | Article + FAQPage JSON-LD preview, mirroring `lib/seo/structured-data.ts` (no HowTo — removed stub; blog pages emit no BreadcrumbList JSON-LD, only the visible breadcrumb). |
| `check-report.txt` | Pre-publish validator output (`node qa/article-cm-kamal/gen-check.mjs`) — ALL CHECKS PASSED. |
| `render-1366.png` / `render-360.png` | Draft rendered inside the live site's real CSS; no horizontal overflow at either width. |

## Why `blog_posts` (not `content_posts`)
Public article pages (`app/(public)/blog/[section]/[slug]/page.tsx`) and the sitemap
read `blog_posts` via `services/blogService.ts`. A `content_posts` row would never
render at a `/blog/...` URL.

## Exact fields filled (blog_posts)
`slug` up-cm-kamal-yojana · `title` (Hindi H1, carries both keyword spellings
"सीएम कमल योजना" + "CM Kamal Yojana") · `excerpt` 164 chars · `content` (the HTML) ·
`section` career-guidance · `post_type` guide · `author_id`
f479b97a-e4ee-4e41-8b07-bf26599c1492 (IndianExamInfo Editorial Team) ·
`featured_image`/`featured_image_caption` NULL (see IMAGE_TODO.md) ·
`reading_time` 7 · `word_count` 1462 · `tags` 6 lowercase · `related_exam_slugs` {} ·
`table_of_contents` 23 entries matching heading ids · `faqs` 8 items ·
`seo_title` ("… | IndianExamInfo", suffix exactly once — site stores it with the
suffix; layout template strips/re-appends per K2) · `seo_description` 168 chars ·
`canonical_url` NULL (page code self-canonicals) · `status` published ·
`published_at`/`updated_at` = now() at apply time (visible "Last reviewed" line and
Article `datePublished/dateModified` both read these).

## Editorial decisions (documented)
- **Tables avoided**: `.article-body` has no table CSS and no live article uses
  tables; phone-friendly content uses lists/checklists instead (overflow-safe,
  verified at 360px).
- **Links**: only the owner-supplied portal is hyperlinked
  (https://cmkamal.up.gov.in); other owner-named addresses (nvsp.in, myaadhaar,
  npci, pfms) stay as plain text — no invented URLs, and nvsp.in may have moved
  (kept per owner instruction; owner can confirm the ECI redirect later).
  Internal links: `/blog/career-guidance`, `/blog/scholarship`.
- **Schema**: `inLanguage` is hardcoded `en-IN` by site code even though this post
  is Hindi — site-wide question for the owner, not changed here.
- **Facts**: rewritten from the owner's verified SOURCE only; amounts, instalments,
  loan phases, eligibility (incl. 1 Jan 2027 age anchor), exclusions, documents,
  steps, 5 stages, voter-ID fixes, DBT/NPCI/PFMS checks, helpline 1800 118 111,
  seeding fix timelines, fraud warnings — all present (spot-checked by validator).

## How it goes live (under the owner's approval)
1. `supabase/proposed/20261231_article_up_cm_kamal.abort-proof.sql` — forced-abort
   proof (BEGIN → same INSERT → RAISE EXCEPTION → ROLLBACK; counts unchanged).
2. `supabase/proposed/20261231_article_up_cm_kamal.sql` — one atomic DO block:
   INSERT guarded by slug-not-exists + row-count postguard; idempotent on re-run.
3. `apply_migration` records the version; copy the file to
   `supabase/migrations/<version>_article_up_cm_kamal.sql`.
4. Read-back: exactly one row, published, correct slug/section/author/dates.

## Going-live timing (no secret needed)
Blog article pages are `revalidate = 600` (ISR, ≤10 min) and `/sitemap.xml` is a
dynamic route — the page appears within ~10 minutes of the row existing; opening
the URL once forces a fresh render. Never call `/api/revalidate` without the
`REVALIDATE_TOKEN` secret (owner/CMS publish flow does that via the
`revalidate-frontend` Edge Function).
