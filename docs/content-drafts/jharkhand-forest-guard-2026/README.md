# Jharkhand Forest Guard 2026-27 — vacancy content package (DRAFT, not applied)

One proposed **UPDATE** of the existing `sarkari_naukri` row
`jharkhand-forest-guard-2026`, which is what the live page
<https://www.indianexaminfo.com/sarkari-naukri/jharkhand-forest-guard-2026>
renders. Everything needed to publish lives here; the SQL is in
`indianexaminfo-cms/supabase/proposed/`.

> **STATUS: DRAFT — the database has NOT been written.** No `apply_migration` was run
> (the Supabase MCP was unreachable this session — see "Blocker" below), and per
> `docs/PROJECT_CONTEXT.md` §C rule 3 it will only run after the owner's exact
> publish words are recorded in the migration header.

## Target URL (self-canonical, code-derived)

`https://www.indianexaminfo.com/sarkari-naukri/jharkhand-forest-guard-2026`

The route is `app/(public)/sarkari-naukri/[...segments]/page.tsx` pattern 1
(one segment → `sarkari_naukri` table read by slug), rendered by
`SarkariNaukriDetailView.tsx`. The slug is NOT changed, so the URL, canonical,
sitemap entry and every inbound link stay valid — only the row's content changes.

## Files

| File | What it is |
|---|---|
| `details-body.html` | The `description` column value — the whole "Details" card. Plain `h2/h3/p/ul/ol/table/div/a/strong`, every heading carries an `id`. |
| `fields.json` | Every other `sarkari_naukri` column value being written (no copy of the HTML, so nothing can drift). |
| `../qa/jharkhand-forest-guard/check.mjs` | Pre-publish validator (sanitizer allowlist, links, claim discipline, SEO lengths in code points). |
| `../qa/jharkhand-forest-guard/check-report.txt` | Its output — **ALL CHECKS PASSED** (46 checks). |
| `../qa/jharkhand-forest-guard/make-proposal.mjs` | Generates both SQL files FROM the two files above. |
| `../../supabase/proposed/20270101_vacancy_jharkhand_forest_guard.sql` | The one-atomic-`DO`-block update + guards + read-back. |
| `../../supabase/proposed/20270101_vacancy_jharkhand_forest_guard.abort-proof.sql` | Same UPDATE inside a transaction that always rolls back. |

## Exact fields written (`sarkari_naukri`)

`title` (H1, 64 ch) · `title_hindi` · `organization` → "JSSC (Jharkhand Staff Selection
Commission)" · `organization_hindi` · `department` · `state` **all-india → jharkhand** ·
`eligibility` · `age_limit` · `pay_scale` · `description` (the HTML, ~12.7 k ch,
1,589 words, 21 headings, 4 tables) · `tags` (8) · `search_keywords` (10) ·
`seo_title` (62 ch; layout template makes the rendered title 79 ch) · `seo_description`
(167 ch).

## Deliberately NOT changed

- **`verified_at` stays NULL.** The notification is not out, so nothing here has been
  checked against an official PDF. That keeps the "यह जानकारी अभी आधिकारिक अधिसूचना से
  सत्यापित नहीं है" notice on the page (by design, `SHOW_UNVERIFIED_NOTICE`) and keeps
  the seeded-statistic gate (`showsSeededStatistics`) closed.
- **No date columns are set** (`notification_date`, `application_start/end_date`,
  `exam_date`, …). The badge therefore stays **"Dates Awaited"** — honest, and the
  dates are written nowhere in the prose as facts.
- **`application_url` / `official_notification_url` stay NULL.** §D records the owner
  decision "unverified vacancies have no official links yet" (`vac_with_official = 0`
  `[SQL @2026-12-31]`). The JSSC portal is linked **inside** the body instead
  (`https://jssc.jharkhand.gov.in`, probed this session: HTTP 200 `Invoke-WebRequest`).
  Moving it into the Important Links button is a one-column follow-up once the owner
  wants that column populated.
- **`vacancy_count` untouched.** It is an `int` and the Quick Info row that prints it is
  gated behind `verified_at`, so setting it to 1600 would render nothing while asserting
  an unconfirmed number. The figure lives in prose, marked **अनुमानित**.
- **`recruitment_type` stays `direct`, `workflow_status` stays `published`, `slug` stays
  the same.** Changing the type would flip the badge/breadcrumb and which date rows and
  buttons render; it is not needed for this content and would change listing membership.

## SEO decisions (documented)

- **Title vs meta title are different strings.** `title` (H1 + listing) keeps the Hindi
  keyword in `title_hindi`; `seo_title` is shorter and action-wordled
  ("Apply Online & Pattern"). No brand suffix is stored — `stripBrandSuffix` + the layout
  template own it (K2, `lib/seo/metadata.ts`).
- **Keyword coverage**: "Jharkhand Forest Guard Bharti 2026-27", "Vanrakshi", "JSSC",
  "syllabus", "exam pattern", "walking test 25 km", "eligibility", "salary" — each appears
  in a heading or the Quick Info cells, not just in body prose. `search_keywords` carries
  the same set plus Hindi spellings (वनरक्षी) for the site search/readers.
- **Structure for extraction**: a `.quick-answer-box` at the top, four tables (overview,
  subject-wise syllabus, walking-test standards, dates-awaited schedule) and a 6-question
  FAQ block under `#faq`.
- **Internal links** to three real routes only: `/sarkari-naukri/state/jharkhand`,
  `/sarkari-naukri/forest`, `/sarkari-naukri`. Setting `state = 'jharkhand'` also puts the
  row on the Jharkhand state hub and makes the sidebar "More jobs in Jharkhand" link real.
- **No rich-result promise**: `JobPosting` JSON-LD needs derived status
  `registration-open` + `notification_date` + `application_end_date` + `verified_at` +
  `official_notification_url` (`buildSarkariJobPostingSchema`), none of which exist yet, so
  the page keeps emitting Organization + WebSite + BreadcrumbList only. FAQ text is real
  content, not schema — no false `FAQPage` markup was claimed anywhere.
- **`alternate_links` was not used**: the column is mapped in
  `services/sarkariNaukriService.ts` but rendered by no component (dead column), so
  writing it would be invisible to readers.

## Editorial decisions & honesty notes

- The owner's source is the only fact source. Numbers carried exactly: **1,600+ (expected)**,
  **25 km / 4 h (male)**, **14 km / 4 h (female)**, the five written-exam subject groups, the
  seven application steps, the five documents, and the preparation tips (Jharkhand GK,
  PYQs, scoring subjects, 1–2 mocks/week, 4–5 km daily brisk walk, weekly 10–15 km long walk,
  diet/footwear). Sanctuaries named: बेतला, पलामू, दलमा.
- **The row previously read "650 Posts"** (seeded) and its old description carried
  "Age 18-26 / Level 3 ₹21,700-69,100". The 650 figure is dropped in favour of the
  owner-supplied 1,600+; the age and pay figures survive only as explicitly labelled
  "previous cycle" references, and the body says the PDF is authoritative.
- **The trailing "यह वीडियो … 1,657 पद" line was dropped** — no URL was supplied, and the
  site's house rule for these packages is "no invented URLs" (same decision recorded for the
  UP-RTE package). A 1,657-vs-1,600 conflict inside one page was also avoided; if the owner
  supplies the video link, both the link and the exact figure can be added in one edit.
- The 1,600+ figure is stated as expected everywhere it appears; no date is asserted
  anywhere ("जारी नहीं हुआ" in the dates table).

## Blocker for going live this session

The Supabase MCP is unreachable: `list_projects` returned
`error: code = 40504 message = call mcp tool timeout` — three times across two sessions,
and no `mcps/supabase/tools/*.json` schema set is materialised for this project
(only `browser-use`, `extension-market`, `genui`, `ide-diagnostics`). No live read of
the row's current column values was therefore taken, and nothing was written. Per §C
rules 2/5/6 no key was used and no owner CMS session was driven.

**It is not a network problem.** `https://mcp.supabase.com/mcp` (the HTTP transport the
server is configured with) resolves and answers from this machine —
`Invoke-WebRequest` returned `HTTP 401 Unauthorized`, which is the expected response for
an unauthenticated GET. So the endpoint is up and reachable; what is missing is a live,
authorised MCP client session in the IDE. Owner-side fix (the agent must not touch
`mcp.json`, §C rule 2): in the Qoder MCP panel, re-connect / re-authorise the **supabase**
server (disable → enable, or sign in again if it asks for the Supabase PAT / OAuth), then
start a fresh chat so the tool schemas are re-materialised.

## SHA-256 baseline (§C rule 3 starts with a SHA recheck — record these before applying)

Computed 2027-01-01 with `Get-FileHash -Algorithm SHA256` from `indianexaminfo-cms/`.
If a file is edited afterwards, re-run both scripts in "To regenerate" and update this table.

| File | SHA-256 |
|---|---|
| `supabase/proposed/20270101_vacancy_jharkhand_forest_guard.sql` | `f779a8b1150518e49b4b772923921be1e9be889b952db76b79ede24246a362b5` |
| `supabase/proposed/20270101_vacancy_jharkhand_forest_guard.abort-proof.sql` | `e08af8ea113fa06f3267eb0188d1e91bb4ef8baa90f2814fa4522c819435a2ee` |
| `details-body.html` | `7621fe032d65e693be3c971485a0c3550efd4f0f7eb91d5322eaf231857b965c` |
| `fields.json` | `0c0e1f082011e40d817826a238ebeb1cbc96c4ad120ea4d47a3e800f8b580db1` |

## How it would go live (ONLY under the owner's explicit publish word)

1. `node qa/jharkhand-forest-guard/check.mjs` (must print ALL CHECKS PASSED) →
   `node qa/jharkhand-forest-guard/make-proposal.mjs` (regenerate both SQL files).
2. Run the **abort-proof** file: same UPDATE, always rolls back; the read-back must show
   the OLD title/description length, proving the write is contained.
3. Live preflight SELECTs from the proposal header (total 361, target row 1, dates NULL).
4. `apply_migration` with the SQL whose header quotes the owner's approval words verbatim
   + date (§C rule 11), then copy it to `supabase/migrations/<version>_vacancy_jharkhand_forest_guard.sql`.
5. Read-back SELECT (bottom of the file): one row, `state='jharkhand'`,
   `description_len ≈ 12719`, `verified_at` still NULL, `total_rows` still 361,
   `verified_rows` unchanged.
6. Security advisors before/after must match — this is data-only, no function/view touched.
7. Re-check the live URL after ISR settles.

## Going-live timing (no secret needed)

The vacancy detail page is `revalidate = 600` and `getSarkariNaukriBySlug` is cached with
tag `sarkari-naukri:<slug>` (3600 s), listings 1800 s — so the new copy appears within
~10 minutes of the row existing; loading the URL once forces a fresh render. Do not call
`/api/revalidate` without the `REVALIDATE_TOKEN`.

## Follow-ups (owner to-dos, not part of this package)

- When the notification actually publishes: set `notification_date` +
  `application_start/end_date` + `official_notification_url` + `application_url`, verify
  against the PDF (`verified_at`), set `vacancy_count` to the real number, and only then
  does the JobPosting rich result switch on.
- `supabase/proposed/20261201_archive_expired_vacancies_PROPOSAL.sql` lists this very slug
  in its "traffic set" SELECT. It is NOT applied (its own header says the defensible
  archive count is zero), but if it is ever applied after the bulk date fill, this
  freshly enriched page would be archived out of `anon_read_published` — re-check that
  list before running it.
- A featured/OG image for this page is still the standing 12-image to-do; nothing was invented.

## To regenerate

```
node qa/jharkhand-forest-guard/check.mjs        # validator -> check-report.txt
node qa/jharkhand-forest-guard/make-proposal.mjs  # both proposed SQL files
```
