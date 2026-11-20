# Owner batch 12 — what shipped, what is off, what is only proposed

Nothing was pushed. Nothing was applied to the database. No Edge Function was deployed. No
migration, no deletion, no `social_posts` row, no verification. `social_config` is untouched:
`kill_switch` and `dry_run` are still ON.

Commits: CMS `c2d7f29` + the two below · frontend `e687963` + O1 (`ebf22bd`, `b2734ed`,
`6b8abcc`) · Edge Functions v4 (unchanged in this batch).

## S — social pipeline proven without a live post

The queue held 0 rows, so a dry run would have proved nothing. `S1` is an integration test
that takes an in-memory, synthetic, verified/open vacancy fixture through
`buildVacancyCandidate` → caption from structured fields only → `/go/{slug}` URL →
`testContentRefusal` (proves a real record passes and `zz-test-*` is refused) → the publish
worker's claim/dry-run branch with a mocked Supabase client and a mocked Telegram `fetch`. It
asserts the dry run writes a `publish_log` entry with `status = skipped` and
`provider_code = dry_run`, the post stays `approved`, **no Telegram call is made**,
`kill_switch = true` blocks a real send, a missing last date is omitted from the caption, and
the token never appears in a log line or a return value. `44c8721`.

`S2` adds the read-only "Preview caption" to the CMS vacancy edit page and Quick add: it shows
the exact caption and `/go/{slug}` URL the post would carry for the current form values, and
names the JobPosting/verify gaps that would stop a candidate being created. It creates no
`social_posts` row. `S3` is its test set. `d55f24f`.

## O — orphans and internal linking (frontend)

Vacancy detail pages now carry a crawlable "More vacancies" block: up to six plain
`<a href>` links to the canonical flat URL, same state first, then same category, then the
rest, deterministic and clock-free, current page excluded, `zz-test-` rows excluded, plus one
link to `/sarkari-naukri/jobs/page/1`. No page was created; no canonical, title or sitemap
entry changed. The pillar `/sarkari-naukri` is deliberately not repeated (the breadcrumb and
the Related sidebar already link it twice).

Local crawl, 873 URLs, three runs of the same tool:

| run | orphans | canonical mismatches | duplicate titles |
|---|---|---|---|
| batch 11 baseline (839 URLs) | 149 | 0 | 0 |
| O1 first attempt (top-six per group) | 140 | 0 | 0 |
| O1 as shipped (ring) | **2** | 0 | 0 |

The first attempt was measured, not assumed: it rendered correctly and fixed almost nothing
because every page in a state got the same six neighbours. The selector now starts just after
the current page in one total order, so page N links to N+1…N+6 and every record is linked by
the six before it. The two remaining orphans are not vacancy pages (`/resources` and
`/sarkari-naukri/central-government-jobs/fci-manager`).

All 20 top-GSC vacancy pages (derived from `docs/seo/gsc-pages-2026-09-27.csv` — the
`top_vacancy_pages_gsc_nov2026.csv` in the brief does not exist in either repo) are unchanged:
200/200, identical `<title>`, identical canonical, `PAGES=20 DIFFS=0`. LCP/CLS/score
unchanged (Lighthouse mobile, median of 3, two passes); HTML document +6 kB (+3.19 %); no JS
changed. Full numbers: `indianexaminfo-frontend/docs/status/orphans-batch-12.md`.

## V — exam verify mode, slice B1 (behind a flag, default OFF)

`FEATURE_FLAGS.VERIFY_MODE = false`. When flipped, the exam editor shows a Verify panel: the
official source as a new-tab link (rendered only for `http(s)` targets — `javascript:` and
every other scheme are refused and shown as text), the five stored fact groups (dates,
vacancy, fee, eligibility, selection) with a tick each, and one "Mark verified" button. A
group with nothing stored gets no tick and blocks nothing. The button stays shut while any of
the existing `verifyBlockReasons` applies (permission, empty fields, unsaved changes) or while
a stored group is unticked, and reads `/needs-verification` for the next record.

It cannot verify anything by itself: ticks are component state that persist nothing, there is
no effect and no auto-submit, and `onVerify` is the editor's own
`handleVerifyToggle → setExamVerification` — the same single call site the header control
uses, so `assertPermission` and `trg_enforce_exam_verify` are exactly where they were. Tests:
16 pure (`verifyMode.test.ts`) + 16 panel/wiring (`VerifyModePanel.test.tsx`), including a
source scan proving there is one call site and that the panel imports neither the service nor
`supabase`.

## N27 — NDA (I) 2027 holder edition: PROPOSAL ONLY

`supabase/proposed/20261120_nda_2027_edition_PROPOSAL.sql`. One `exam_editions` row on the
existing `nda-exam` entity (year 2027, session `main`, `edition_label 'NDA 2027'`,
`is_current = false`, `status 'upcoming'`, no dates, every `has_*` false). Guarded on the exam
anchor (`WHERE EXISTS … slug 'nda-exam'`), idempotent (`ON CONFLICT (exam_id, year, session)`),
**not applied**. Nothing becomes indexable: `resolveEditionYear()` 404s a non-current edition
with no content and the sitemap only emits year URLs for editions WITH content.

Live counts taken 20 Nov before writing it: 412 editions, 412 at session `main`, 404 current, 4
already in 2027 (none NDA), `nda-exam` holding exactly ONE edition (2026, current, 6 date
elements). A rollback block removes the row, guarded on it still being empty and unreferenced
by `content_posts`.

## G — hygiene

`supabase/.temp/` is now in `.gitignore` and untracked (`6500ee2`, `git rm -r --cached` of the
nine files the owner's CLI had committed — `cli-latest`, `project-ref`, `pooler-url`,
`linked-project.json` and the five `*-version` files). No push.
