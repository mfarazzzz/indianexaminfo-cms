# CUCET 2027 (Chandigarh University) — entrance-exam record package (PUBLISHED 2027-01-01)

One `exams` row + one `exam_editions` (2027) row with full `content_modules`.
The full authoring package lives here; the applied SQL is
`indianexaminfo-cms/supabase/migrations/20270101061453_exam_cucet_chandigarh.sql`.

> **STATUS: PUBLISHED.** Owner gave the publish word on 2027-01-01. Sequence
> run: baseline (exams 404 / editions 412 / advisors 31) → forced-abort proof
> (counts unchanged 404/412, slug_rows 0) → `apply_migration`
> `20270101061453_exam_cucet_chandigarh` → read-back (exam
> `3c55b6b8-a33f-41d0-b607-3ad84a441f92`, published, current 2027 edition
> `registration-open`, 8 FAQs, 6 modules incl. `_config`; totals 405/413;
> post-apply advisors identical 31 findings — data-only change).

## Target URL (self-canonical, code-derived)
`https://www.indianexaminfo.com/admission/university-entrance/cucet-chandigarh`
(Admissions → University Entrance category; edition reachable as
`cucet-chandigarh-2027` via the year/edition routing.)

## Why an `exams` record (not `blog_posts`)
The owner asked for the article **under Admission → Entrance**. That surface is
the `entrance-exam` pillar: `app/(public)/admission/[category]/[slug]/page.tsx`
resolves an `exams` row (pillar `entrance-exam`, `is_published`, current
edition) and renders its `exam_editions.content_modules`. A blog row would only
ever appear under `/blog/...`, never in the Admissions section, the sitemap
entrance cluster, or the mega-menu.

## Files
| File | What it is |
|---|---|
| `source-material.md` | The owner-pasted source (two handbook drafts) — the ONLY fact source used. |
| `../supabase/proposed/20270101_exam_cucet_chandigarh.abort-proof.sql` | Forced-abort proof (BEGIN → same INSERTs → RAISE EXCEPTION → ROLLBACK; counts unchanged). |
| `../supabase/proposed/20270101_exam_cucet_chandigarh.sql` | One atomic DO block: exam + 2027 edition, slug-guarded, idempotent, row-count postguards. |
| `../qa/article-cucet/validate-json.mjs` + `check-report.txt` | Local pre-publish validator (JSON literals parse, HTML balanced, quotes balanced, column/value counts) — ALL CHECKS PASSED, no DB touched. |

## Live preflight (read-only, 2027-01-01, via MCP)
- `slug_rows=0` — `cucet-chandigarh` free; no exam mentions Chandigarh/CUCET today.
- Category `university-entrance` exists (`d053d44d-ccb9-4724-957f-846679ca9739`,
  pillar `entrance-exam`) — 24 published peers incl. `lpunest`, `amity-entrance`,
  `pu-cet-ug`, `met-manipal`.
- Enums verified against the live DB: `edition_status` includes
  `registration-open`; `entity_type` `exam`; `selection_model`
  `written-exam`; `exam_workflow_status` `published`.
- Module shapes cloned from the richest live example (`cat` 2026 edition
  `content_modules`) and the private-university peer `lpunest`.

## Exact fields filled
**exams**: `slug` cucet-chandigarh · `name` "Chandigarh University Common
Entrance Test (CUCET) 2027" · `short_name` CUCET · `pillar` entrance-exam ·
`category_id` university-entrance · `entity_type` exam · `conducting_body`
Chandigarh University · `official_website` https://cucet.cuchd.in ·
`admission_to` UG/PG/integrated/doctoral at CU · `region` all-india ·
`cycle_frequency` annual · `selection_model` written-exam · `tags` 5 lowercase ·
`search_keywords` 5 · `faqs` 8 items · `seo_title` ("… | IndianExamInfo",
suffix exactly once) · `seo_description` ~157 chars · `is_published` true ·
`workflow_status` published · `content_source` manual · `is_verified` false.

**exam_editions** (2027): `session` main · `edition_label` 2027 ·
`is_current` true · `status` registration-open · `has_notification` /
`has_application` / `has_syllabus` true, rest false · `application_fee`
`{"general":1000}` · `eligibility` {qualification, nationality, age} ·
`important_dates` 3 window rows, all `state: "expected"`, `verified: false` ·
`content_modules`: `_config`, `overview`, `eligibility`, `exam-pattern`,
`syllabus`, `application-process` (+ `important-dates`/`faqs` via auto mode).

## Editorial decisions (documented)
- **Facts**: taken ONLY from `source-material.md`. Every fee, slab, helpline,
  ranking and rule in the record appears in the source. Nothing invented.
- **Links**: the source's Google-redirect wrappers were removed; links point
  directly to the official CU URLs the source named (`cucet.cuchd.in`,
  `cuchd.in/admissions/course-fee.php`, `cuchd.in/refund/`), each carrying
  `?utm_source=indianexaminfo` for the attribution the source asked for.
  `official_website` itself stays clean (no query string) — it is used by
  verification tooling. One internal link: `/admission/university-entrance`.
- **No tables**: module renderers are phone-first and the content-has-data
  contract expects structured fields — the fee table and scholarship-band table
  were recast as the `exam-pattern.sections` array, bullet lists inside
  `overview.body`, and the structured `application_fee` column.
- **Dates**: the source gives phase WINDOWS, not fixed dates. `important_dates`
  rows therefore anchor the window boundaries (1 Oct 2026 / 31 May 2027 /
  1 Jun 2027) with `state: "expected"` and `verified: false`, and the labels
  say "window". The derived status engine only treats `confirmed` dates as real,
  so nothing over-claims.
- **Slug**: `cucet-chandigarh` (not bare `cucet`) to stay clearly distinct from
  the national `cuet-ug` / `cuet-pg` records already in the DB.
- **is_verified false**: the content is owner-supplied, not yet spot-checked
  against the live CU notification; flip it from the CMS once verified.

## How it would go live (ONLY under the owner's explicit publish word)
1. Run `20270101_exam_cucet_chandigarh.abort-proof.sql` — proves the write
   rolls back cleanly (counts unchanged).
2. Run `20270101_exam_cucet_chandigarh.sql` via `apply_migration` (version
   `20270101090000`); copy the file to `supabase/migrations/`.
3. Read-back: exactly 1 exam row, 1 current edition, `current_edition_id` set.
4. Security advisors before/after must match (data-only change).
5. Page appears within ~10 min (ISR `revalidate = 600` on the admission routes);
   opening the URL once forces a fresh render.

## After publish (content follow-ups, not blockers)
- Verify fees against the live CU fee directory, then set `is_verified`.
- Consider attaching `content_posts` (notification/admit-card/result) as the
  2027 cycle progresses — the has-* flags gate those tabs.
