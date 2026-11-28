# Batch 16 — complete requirements refresh

**Source register:** the 43 original requirements V1–V43 in `docs/status/backlog-refresh-2026-11.md`.  
**Re-checked:** 28 Nov 2026 against current code, live HTTP, live Supabase counts, and Batch 16 gates.  
**Vocabulary:** done / partial / not started / blocked on owner. “Blocked on owner” means a safe code change cannot supply the missing decision, content, credential proof, or backup.

## Fresh evidence

```text
Live crawl: 873 URLs; HTTP 200=873; orphans=2; canonical mismatches=0; duplicate titles=0
Live DB: published_exams=392; verified_exams=0; thin_faq_exams=370; thin_date_exams=310
Live DB: vacancy_rows=361; notification/start/end/official/apply links=0/0/0/0/0
Live DB: blog_published=12; blog_without_image=12; hindi_content_posts=0
Live DB: official_website_exams=401/404; conducting_body_rows=0; audit_log_rows=0
Live DB: module_registry=22 slugs; previous-papers/study-material absent; content_post_exams absent
Live DB: backup tables=4; security advisor RLS-without-policy findings=6
Frontend production audit: found 0 vulnerabilities
CMS tests: 156 files / 1911 passed / 3 skipped; frontend tests: 80 files / 899 passed
```

## Every original requirement

| # | Requirement | Status | One-line evidence |
|---|---|---|---|
| V1 | Footer Government Jobs links all pointed to one page | **done** | Live `footer-nav` now links SSC, Banking, Railway and Defence to `/sarkari-naukri/{ssc,banking,railways,defence}`. |
| V2 | `/api/search` had no length cap or rate limit | **done** | `app/api/search/route.ts` uses `MAX_QUERY_LENGTH`, returns 400 for oversize input and 429 + `Retry-After` from the shared limiter. |
| V3 | Security headers/CSP hardening | **partial** | Frontend sends a real CSP plus a second host `upgrade-insecure-requests`; CMS still sends only that minimal directive and report-only remains default-off. |
| V4 | `audit_log` had no writer call sites | **not started** | `logAction()` exists, but live `audit_log_rows=0` and grep finds no caller outside its definition. |
| V5 | `ssc-constable-gd-2` slug mislabels Delhi Police Constable | **blocked on owner** | The row is still published at the old slug; changing a live indexed URL requires the owner's slug/redirect decision. |
| V6 | No module-registry entries for previous-papers/study-material | **blocked on owner** | Live registry still has 22 slugs and neither entry; the prepared registry proposal has not been approved/applied. |
| V7 | `exam_editions.notification_date` is unread by the frontend | **not started** | Current frontend grep reads `notification_date` only from `sarkari_naukri`; the edition column remains a second unread copy. |
| V8 | Content-intern role is too broad and has no review queue | **blocked on owner** | Fresh probe: `intern_users=0`, `intern_grants=7`; the scoped proposal is unapplied and a fresh backup is still unverified. |
| V9 | Date-less rows were silently dropped on save | **done** | `serializeDateRowsForWrite` intentionally filters empty dates and `serializeDateRows.test.ts` pins the DB-safe behavior. |
| V10 | AI Fill needed preview-before-overwrite | **done** | Notice review plus Batch 16 legacy/module draft gates require explicit acceptance; unsourced facts are dropped before review. |
| V11 | Dashboard counts did not exclude `zz-test` rows | **done** | `DashboardPage` applies `TEST_SLUG_LIKE` to the nine counts/lists for tables that currently contain test rows. |
| V12 | Header and footer navigation have different sources | **not started** | `HeaderWithMenu` still builds from static/DB navigation while `Footer` still reads `footer-nav`; no consolidation landed. |
| V13 | `has_*` flags are dead payload | **partial** | Sitemap/tab decisions now use `ctHasData`/the derived view, but the booleans remain stored and unconsumed. |
| V14 | Four old backup tables can be dropped | **blocked on owner** | Four backup tables remain and the advisor reports six RLS-without-policy findings; no deletion has been approved. |
| V15 | CDS duplicate records | **done** | `/admission/defence-entrance/cds` retires by 308 to the submitted, self-canonical `/sarkari-naukri/defence/cds-exam`. |
| V16 | NDA duplicate records | **done** | Fresh live check: `/sarkari-naukri/upsc/upsc-nda` returns 308 to `/sarkari-naukri/defence/nda-exam`, which returns 200. |
| V17 | UGC NET duplicate claim/records | **done** | `nta-ugc-net` retires to the submitted, self-canonical `/admission/research-fellowships/ugc-net`. |
| V18 | RPF duplicate records | **done** | `rpf-constable-si-recruitment` retires by 308 to the submitted `/sarkari-naukri/railways/rpf-constable`. |
| V19 | UPSC CMS / AIIMS NORCET duplicate claims | **done** | UPSC CMS has one canonical winner with a 308 retire rule; AIIMS NORCET remains a single record. |
| V20 | Vacancy structured dates and action links are empty | **blocked on owner** | Fresh live counts: all 361 rows still have 0 notification dates, 0 application starts, 0 ends, 0 official links and 0 apply links. |
| V21 | Thin exam content threshold | **blocked on owner** | Fresh live counts: 370/392 published exams have <3 FAQs and 310/392 have <2 important-date rows; authoring/verification is owner content work. |
| V22 | Google Discover featured images | **blocked on owner** | Fresh live counts: 12 published blog posts and all 12 still lack a featured image. |
| V23 | `conducting_body` registry is empty | **not started** | Fresh live count remains 0 while 401/404 exams carry a free-text official website. |
| V24 | `taxonomy_redirects` infrastructure | **done** | Live table exists and is empty/ready; permanent redirects are handled by the committed config rules. |
| V25 | Legacy pillar aliases need cleanup | **partial** | URL mapping works, but `govt-vacancy` remains load-bearing and the unused legacy vocabulary has not been removed. |
| V26 | Legacy exam editor duplicates the workspace editor | **not started** | `/exams` remains registered and reachable from dashboard/list entry points; no retirement decision landed. |
| V27 | News-to-exam many-to-many linking | **not started** | Fresh live `to_regclass('public.content_post_exams')` is false and no implementation exists. |
| V28 | Orphaned CMS routes | **not started** | Current route graph still finds `/entities`, `/exams`, `/taxonomy` and legacy `/sarkari-bharti` outside sidebar reachability. |
| V29 | Bulletin Layer 1 | **done** | Bulletin board and public bulletin publisher are shipped; Batch 16 adds source/draft safety without enabling social sends. |
| V30 | Field/renderer contract audit | **partial** | CI covers nine modules and blocks new competing/rendering drift, but three known baseline findings remain report-only. |
| V31 | Sitemap lastmod must use content dates | **done** | `app/sitemap.ts` omits lastmod when no real content date exists and never substitutes deploy time. |
| V32 | Core Web Vitals/page-weight budget | **partial** | LCP/CLS/weight are measured repeatedly and CLS is 0, but mobile LCP remains above 2.5 s and INP/field CrUX are not measured. |
| V33 | Apex-to-www redirect | **done** | Fresh live check: `https://indianexaminfo.com/` returns 308 to `https://www.indianexaminfo.com/`. |
| V34 | Temp-password function live role-gate proof | **blocked on owner** | Live function version 9 has `verify_jwt=true`; a non-admin 403 proof still needs an owner-approved test identity/token. |
| V35 | Supabase Auth password/leaked-password policy | **blocked on owner** | Fresh security advisor still reports `auth_leaked_password_protection` WARN ×1; only the owner can change Auth settings. |
| V36 | GitHub required typecheck/branch protection | **blocked on owner** | CI workflows exist, but required-check/branch-protection settings are not readable from the repositories. |
| V37 | ELMS `entity_*` remains dormant | **done** | Fresh live `entity_rows=3`; the model remains intentionally dormant per the approved incremental roadmap. |
| V38 | Google Indexing API for JobPosting pages | **not started** | No `indexing.googleapis.com`, IndexingApi or url-inspection implementation exists in either repo. |
| V39 | Hindi first measured step | **partial** | Legal, bulletin and Telegram support is bilingual, but fresh `hindi_content_posts=0`, so editorial Hindi coverage is unmeasured. |
| V40 | Trust signals: official source links | **partial** | 401/404 exams have an official website and 0/392 published exams are verified; all 361 vacancy official/apply links remain empty. |
| V41 | Markdown sprawl/stale documents | **not started** | Historical snapshots remain alongside current reports; no consolidation pass has been done. |
| V42 | Sitemap under-submission | **done** | Current live/local crawl covers 873 URLs with all 200, 0 canonical mismatches and 0 duplicate titles. |
| V43 | `upsc-nda` unmanaged indexed duplicate | **done** | Same evidence as V16: fresh live 308 to the NDA winner; the loser is no longer a second indexable page. |

**Totals:** 17 done, 7 partial, 9 not started, 10 blocked on owner.

## Batch 16 changes that close former owner decisions

- Homepage simplification, empty-hub gating and neutral trust wording: **done** with 360/1366 captures and fresh phone/desktop metrics.
- Shared header/footer tap targets and 9–10 px badges: **done** with measured effective hit areas and no accessibility regression.
- AI source rule at every CMS content entry point: **done** in code/tests; the Edge source change is not deployed.
- Vacancy/resource/syllabus/bulletin stale-write and refresh recovery: **done** in local commit `add2523`.
- Frontend same-major production dependencies: **done**, ending at `found 0 vulnerabilities`.
- Intern proposal: **probe-safe, not apply-safe** until the owner verifies a fresh snapshot/backup and gives the exact apply word.
