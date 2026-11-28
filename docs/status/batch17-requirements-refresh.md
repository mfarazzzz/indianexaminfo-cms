# Batch 17 — complete requirements refresh

**Source register:** the 43 original requirements V1–V43 in `docs/status/backlog-refresh-2026-11.md`.
**Re-checked:** 28 Nov 2026 against current code, live HTTP, live Supabase counts, deployment read-back and Batch 17 gates.
**Vocabulary:** done / partial / not started / blocked on owner. “Blocked on owner” means a safe code change cannot supply the missing decision, content, credential proof or backup.

## Fresh evidence

```text
Live stamps after the owner's Batch 16 push:
  frontend c89a856 dirty 2026-11-28T16:29:56.820Z
  CMS      85dc117 dirty 2026-11-28T16:29:51.587Z
Live crawl: 873 URLs; HTTP 200=873; orphans=2; canonical mismatches=0; duplicate titles=0
Production image optimizer: 200 image/avif; 7,303 bytes for a 640px wide derivative
Navigation authority: 50 canonical links checked live; non-200=0
ai-fill: version 13 -> 17; verify_jwt=true; final source hashes match disk exactly
401 probes: UNAUTHORIZED_NO_AUTH_HEADER; UNAUTHORIZED_INVALID_JWT_FORMAT
CMS-origin preflight: 200; Access-Control-Allow-Origin=https://admincms1.indianexaminfo.com
Live DB: published_exams=392; verified_exams=0; thin_faq_exams=370; thin_date_exams=310
Live DB: vacancy_rows=361; notification/start/end/official/apply links=0/0/0/0/0
Live DB: blog_published=12; blog_without_image=12; hindi_content_posts=0
Live DB: official_website_exams=401/404; conducting_body_rows=0; audit_log_rows=0
Frontend production audit: found 0 vulnerabilities
```

### Mobile LCP medians of three

Acceptance pair: `batch17-speed-before` versus `batch17-speed-final-after` on the same local production server, mobile slow-4G/4× CPU.

| Page | LCP element | Before | After | CLS before/after | A11y before/after |
|---|---|---:|---:|---:|---:|
| Home | mobile deadline lead text | 3247 ms | 3070 ms | 0 / 0 | 0.95 / 0.95 |
| Vacancy | `h1.font-heading` | 3151 ms | 3058 ms | 0 / 0 | 1 / 1 |
| Exam | `p.exam-notice-warn` | 3122 ms | 3072 ms | 0.027 / 0.027 | 0.93 / 0.93 |
| Listing | `h1.font-heading` | 2883 ms | 2960 ms | 0 / 0 | 0.96 / 0.96 |

All four remain above 2.5 s. The dominant measured phase is render delay, not image load: the LCP elements are text. Later repeat runs rose across every page while measured host main-thread time roughly doubled; those runs are retained as raw evidence but not used as a code-regression comparison. The cause of that host-wide shift is unknown.

Post-review repeat on the final build: 3416 / 3462 / 3450 / 3295 ms. Its Style & Layout time was 922–2095 ms versus 352–735 ms in the acceptance pair, so the host-wide shift repeated and these values are not treated as a code regression. The listing's measured byte weight fell from 620 KB to 347 KB after the final prefetch/link cleanup.

### Final local gates

```text
Frontend: 82 test files, 906 tests passed; typecheck passed; production build passed (156 static pages)
CMS: 159 test files, 1919 tests passed, 3 skipped; typecheck passed; production build passed (3033 modules)
Audit SQL sanitizer: 3/3 tests passed in local PGlite, including nested body/credential redaction
Built /api/navigation: 200 application/json; 5 trees; 152 links checked; non-200=0
```

## Every original requirement

| # | Requirement | Status | One-line evidence |
|---|---|---|---|
| V1 | Footer Government Jobs links all pointed to one page | **done** | Shared `siteLinks.ts` resolver plus live footer links to SSC, Banking, Railway and Defence category URLs. |
| V2 | `/api/search` had no length cap or rate limit | **done** | `MAX_QUERY_LENGTH`, 400 oversize response and 429 + `Retry-After` remain enforced. |
| V3 | Security headers/CSP hardening | **partial** | Frontend sends a real CSP plus host `upgrade-insecure-requests`; CMS remains minimal and report-only is default-off. |
| V4 | `audit_log` had no writer call sites | **partial** | Searchable super-admin UI and atomic trigger/policy proposal exist; live `audit_log_rows=0` because the proposal is unapplied. |
| V5 | `ssc-constable-gd-2` slug mislabels Delhi Police Constable | **blocked on owner** | Published old slug remains; the owner must choose the new slug/redirect. |
| V6 | No module-registry entries for previous-papers/study-material | **blocked on owner** | Live registry still has 22 slugs; the prepared registry proposal is unapproved/unapplied. |
| V7 | `exam_editions.notification_date` is unread by the frontend | **not started** | Frontend still reads `notification_date` only from `sarkari_naukri`; the edition column is a second unread copy. |
| V8 | Content-intern role is too broad and has no review queue | **blocked on owner** | Fresh probe remains rollback-safe but not apply-safe; a verified snapshot and exact apply word are still required. |
| V9 | Date-less rows were silently dropped on save | **done** | `serializeDateRowsForWrite` and its tests preserve the DB-safe behavior. |
| V10 | AI Fill needed preview-before-overwrite | **done** | Browser source policy plus deployed Edge source-quote validation; final `ai-fill` v17 matches disk. |
| V11 | Dashboard counts did not exclude `zz-test` rows | **done** | Dashboard count/list queries still apply `TEST_SLUG_LIKE`. |
| V12 | Header and footer navigation have different sources | **done** | Header summaries and footer known destinations now resolve through `siteLinks.ts`; drift regression tests pass; built API exposes 5 trees / 152 links with non-200=0. |
| V13 | `has_*` flags are dead payload | **partial** | Sitemap/tab decisions use derived data, but the stored booleans remain unconsumed. |
| V14 | Four old backup tables can be dropped | **blocked on owner** | Four backup tables and six RLS-without-policy findings remain; no deletion is approved. |
| V15 | CDS duplicate records | **done** | Legacy CDS URL retires by 308 to the self-canonical winner. |
| V16 | NDA duplicate records | **done** | Legacy NDA URL retires by 308 to `/sarkari-naukri/defence/nda-exam`. |
| V17 | UGC NET duplicate claim/records | **done** | `nta-ugc-net` retires to the submitted, self-canonical UGC NET page. |
| V18 | RPF duplicate records | **done** | Legacy RPF URL retires by 308 to the submitted RPF page. |
| V19 | UPSC CMS / AIIMS NORCET duplicate claims | **done** | UPSC CMS has one canonical winner; AIIMS NORCET remains one record. |
| V20 | Vacancy structured dates and action links are empty | **blocked on owner** | All 361 rows still have 0 notification/start/end/official/apply values. |
| V21 | Thin exam content threshold | **blocked on owner** | 370/392 published exams have <3 FAQs; 310/392 have <2 important-date rows. |
| V22 | Google Discover featured images | **blocked on owner** | CMS worklist and upload/alt validation are ready; all 12 published posts still need real images. |
| V23 | `conducting_body` registry is empty | **not started** | Live count remains 0 while 401/404 exams carry free-text official websites. |
| V24 | `taxonomy_redirects` infrastructure | **done** | Live table exists and permanent redirects remain config-driven. |
| V25 | Legacy pillar aliases need cleanup | **partial** | URL mapping works, but `govt-vacancy` remains load-bearing and legacy vocabulary remains. |
| V26 | Legacy exam editor duplicates the workspace editor | **not started** | `/exams` remains registered and reachable; no retirement decision landed. |
| V27 | News-to-exam many-to-many linking | **not started** | `content_post_exams` is still absent and no implementation exists. |
| V28 | Orphaned CMS routes | **not started** | `/entities`, `/exams`, `/taxonomy` and legacy `/sarkari-bharti` remain outside sidebar reachability. |
| V29 | Bulletin Layer 1 | **done** | Bulletin board/publisher remain shipped with source/draft safety and social sends disabled. |
| V30 | Field/renderer contract audit | **partial** | CI covers nine modules; three known baseline findings remain report-only. |
| V31 | Sitemap lastmod must use content dates | **done** | Sitemap omits lastmod when no real content date exists. |
| V32 | Core Web Vitals/page-weight budget | **partial** | CLS is 0 on three measured pages and 0.027 on the exam page; all four mobile LCPs remain above 2.5 s. |
| V33 | Apex-to-www redirect | **done** | Fresh live apex request returns 308 to `https://www.indianexaminfo.com/`. |
| V34 | Temp-password function live role-gate proof | **blocked on owner** | Function v9 has `verify_jwt=true`; a non-admin 403 proof still needs an approved test identity/token. |
| V35 | Supabase Auth password/leaked-password policy | **blocked on owner** | Security advisor still reports `auth_leaked_password_protection` WARN ×1. |
| V36 | GitHub required typecheck/branch protection | **blocked on owner** | Workflows exist; required-check/branch-protection settings are owner-only. |
| V37 | ELMS `entity_*` remains dormant | **done** | Live `entity_rows=3`; the model remains intentionally dormant. |
| V38 | Google Indexing API for JobPosting pages | **not started** | No IndexingApi/url-inspection implementation exists in either repo. |
| V39 | Hindi first measured step | **partial** | Legal/bulletin/Telegram support is bilingual; `hindi_content_posts=0`. |
| V40 | Trust signals: official source links | **partial** | 401/404 exams have an official website; 0/392 published exams are verified and vacancy official/apply links remain empty. |
| V41 | Markdown sprawl/stale documents | **not started** | Historical snapshots remain; no consolidation pass has been done. |
| V42 | Sitemap under-submission | **done** | Fresh crawl covers 873 URLs, all 200, 0 canonical mismatches and 0 duplicate titles. |
| V43 | `upsc-nda` unmanaged indexed duplicate | **done** | Legacy URL retires by 308 to the NDA winner. |

**Current totals:** 18 done, 8 partial, 7 not started, 10 blocked on owner.

## The previous 9 “not started” — current disposition and smallest unblock

| # | Current status | Smallest action |
|---|---|---|
| V4 | partial | Owner reviews and approves the audit trigger/policy proposal; apply it through the normal migration path. |
| V7 | not started | Choose the canonical notification-date source, then update the frontend reader and tests. |
| V12 | done | Completed in Batch 17 with the shared link authority and drift tests. |
| V23 | not started | Seed `conducting_body` and map free-text values to canonical IDs. |
| V26 | not started | Owner chooses retirement plus redirects for `/exams`. |
| V27 | not started | Approve the link-table schema, then implement the many-to-many editor/service. |
| V28 | not started | Owner chooses retire/redirect/sidebar treatment for the four orphan routes. |
| V38 | not started | Provide Google Indexing API credentials through the dashboard, then implement OAuth submission. |
| V41 | not started | Choose the canonical documentation set; deletion requires separate exact approval. |

## The 10 “blocked on owner” — smallest unblock

| # | Smallest owner action |
|---|---|
| V5 | Choose the correct Delhi Police Constable slug and redirect. |
| V6 | Approve or reject the prepared module-registry proposal. |
| V8 | Verify a fresh snapshot/backup and give the exact intern-SQL apply word. |
| V14 | Give exact deletion approval after reviewing fresh table counts and advisor findings. |
| V20 | Supply official notification/start/end/official/apply values for the 361 vacancy rows. |
| V21 | Author and verify the missing FAQs and important dates. |
| V22 | Provide 12 real featured images and descriptive alt text; the CMS worklist is ready. |
| V34 | Approve a test identity/token for the non-admin 403 proof; no token in chat. |
| V35 | Change the Supabase Auth leaked-password setting. |
| V36 | Enable required checks and branch protection in GitHub settings. |
