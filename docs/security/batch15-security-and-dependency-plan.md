# Batch 15 — security state and dependency-upgrade plan

**Scope:** `indianexaminfo-frontend` and `indianexaminfo-cms`. This is a state report and an upgrade plan only. No dependency was upgraded, no header was changed, no database migration was applied, and no Edge Function was deployed.

## 1. State of security

| Area | State | What is protected or missing | Evidence / reason |
|---|---|---|---|
| Supabase authorization | **Protected, previously verified** | RLS is enabled on the content tables; public reads are restricted to published rows; writes require authentication and permission checks. The anon key is public-safe because RLS is the authority. | `PLATFORM_AUDIT_REPORT.md`; `indianexaminfo-cms/PRODUCTION_CERTIFICATION.md`; Supabase SDK queries are parameterized. This was not re-audited against every live policy in Batch 15. |
| Intern role | **Latent gap; proposal only** | The role still has seven grants, including broad exam/post edits. There are currently zero intern users, so exposure is latent. The scoped deletion and ownership proposal is unapplied. | Rollback-proof probe output: `intern_users=0`, `intern_grants=7`; `supabase/proposed/20261201_content_intern_scope_PROPOSAL.sql`. |
| Secrets and service-role access | **Protected in code** | CMS/frontend bundles use the Supabase anon key only. Revalidation and AI/provider secrets stay server-side. No service-role key was found in client source. | `cms/src/config/env.ts`, `cms/src/lib/revalidate.ts`, `frontend/config/env.ts`; source grep for `service_role`/`SERVICE_ROLE` found no client use. Secret values were not read or printed. |
| Social publishing | **Protected / fail-closed** | Telegram remains manual-draft only; the queue has a kill switch and dry-run mode. Nothing was switched on. | Existing `social-publish` tests and Batch 15 bulletin dry-run tests. Owner-controlled `social_config.kill_switch=true` and `dry_run=true` were not changed. |
| AI notice extraction | **Protected for the notice path** | Missing source quotes are dropped/rejected; provider failure falls through; total failure returns no answer; review rows require explicit acceptance before Save. | `cms/src/lib/ai/noticePipeline.ts`, `noticeReview.ts`, `supabase/functions/ai-fill/providerChain.ts` and Batch 15 tests. `ai_providers` was not touched and no real provider was called. |
| Generative module AI fill | **Partial** | A human now sees a preview and must accept before the module is saved. However, this older generative path does not attach a source quote to every generated value, so it is outside the notice-provenance guarantee. | `cms/src/components/content-modules/ModulePanel.tsx`; explicit Accept/Cancel confirmation precedes `saveModuleContent`. |
| Editor concurrency and recovery | **Protected for page, exam, and module editors** | Stale page/exam/module writes are rejected; failed saves show an error id; page/exam/News/module drafts survive refresh and require restore/discard. Other CMS screens have not yet been migrated to this shared guard. | Batch 15 `saveSafety`, `draftStorage`, `useLocalDraft`, page/exam/module service tests. |
| Contact and analytics abuse controls | **Partial** | Contact submission has a honeypot, timing check, validation, consent, and server-side handling. Analytics is consent-gated. These are not a substitute for a WAF or distributed rate limiter. | `frontend/components/contact/ContactForm.tsx`, `frontend/lib/analytics/consent.ts`, existing submit-message tests. |
| Frontend browser headers | **Partial** | The app sends CSP, HSTS, frame protection, MIME-sniffing protection, referrer and permissions policies. CSP still allows `'unsafe-inline'` for scripts/styles. Hostinger also emits a second CSP header; its append path has lacked a semicolon. | Live raw-header check below; `frontend/config/csp.ts`; `frontend/docs/security/csp-plan.md`. |
| CMS browser headers | **Not protected by a real CSP** | The live CMS sends only `Content-Security-Policy: upgrade-insecure-requests`. The committed nginx file is a dormant template, not the live edge. The live HEAD also did not show the nginx template's frame/MIME/referrer headers. | Live raw-header check below; `cms/nginx.conf`; `cms/docs/PROGRAMME_BACKLOG.md`. |
| Dependencies | **Not protected** | Production audit reports remain non-zero; dev tooling has additional findings, including a critical frontend Vitest advisory that applies to the Vitest UI server, not the production site bundle. | Exact `npm audit` counts below. No upgrades were performed. |
| Audit trail and backups | **Not verified** | `audit_log` has previously been observed at zero rows with no writer. Backup/restore evidence was not produced in Batch 15. | `cms/docs/PROGRAMME_BACKLOG.md`; no live backup claim is made here. |
| Auth policy and GitHub branch protection | **Not verified / owner action** | Supabase password policy and required GitHub checks were not verified from code. | `cms/docs/PROGRAMME_BACKLOG.md`. |

## 2. Dependency audit output

Commands run read-only:

```text
npm --prefix indianexaminfo-frontend audit --json
npm --prefix indianexaminfo-cms audit --json
npm --prefix indianexaminfo-frontend audit --omit=dev
npm --prefix indianexaminfo-cms audit --omit=dev
```

| Repo / scope | Critical | High | Moderate | Total |
|---|---:|---:|---:|---:|
| Frontend, full tree | 2 | 7 | 12 | 21 |
| Frontend, production only | 0 | 3 | 2 | 5 |
| CMS, full tree | 0 | 6 | 47 | 53 |
| CMS, production only | 0 | 1 | 33 | 34 |

Important production findings:

- Frontend: `next@15.5.28`, nested `postcss@8.4.31`, and `sharp@0.35.5` are called out by the audit. The audit suggests `next@15.5.29` for the Next/PostCSS chain. Direct PostCSS is already `8.5.31`; `postcss-selector-parser` is `6.1.5`; `source-map-js` is `1.2.2`.
- CMS: `zod@3.25.76` has a high-severity constrained-collection memory-exhaustion advisory. `@tiptap/core@2.27.2` and `react-router-dom@6.30.6` have moderate advisories with major-version fixes.
- Dev-only: frontend `vitest@2.1.9` has a critical advisory for the Vitest UI server. CMS `vite@5.4.21` has dev-server advisories; CMS `vitest@4.1.11` has moderate advisories. Neither dev server is a production web server.

`npm audit fix` and `npm audit fix --force` were **not** run.

## 3. Dependency-upgrade plan — order, risk, tests, rollback

Each row is a separate reviewed change and lockfile commit. Do not combine major upgrades.

| Order | Repo / change | Risk | Required tests before merge | Rollback |
|---:|---|---|---|---|
| 1 | Frontend: Next `15.5.28` → `15.5.29`; let it replace vulnerable nested PostCSS `8.4.31`. | **Medium** — framework patch, but it changes rendering and build internals. | Both typechecks; full frontend Vitest; production build; home/exam/vacancy/listing smoke at 360 and 1366; raw CSP/HSTS headers; sitemap/crawl; image-optimization route. | Revert the dependency commit and `package-lock.json`; redeploy the previous immutable build artifact. |
| 2 | Frontend: Sharp `0.35.5` → current patched non-RC release selected from the advisory. | **Medium** — native image library and Hostinger Linux binaries. | Clean install on the deploy OS; production build; `/_next/image` responses for local and Supabase images; full crawl for image 4xx/5xx. | Revert the Sharp/Next lockfile change and redeploy the previous artifact. |
| 3 | Frontend: re-run production audit after rows 1–2; resolve any remaining `source-map-js` / selector-parser finding with compatible patches only. | **Low–Medium** — mostly build-time code. | Full tests, typecheck, production build, audit re-run. | Revert only the lockfile/package commit; previous artifact remains deployable. |
| 4 | CMS: Zod `3.25.76` → `4.6.7`. | **High** — major validation API change. | Full CMS suite; both typechecks; every form validation path; AI notice pipeline; Edge Function tests that share validation assumptions; production build. | Revert source compatibility changes plus lockfile; restore previous CMS artifact. |
| 5 | CMS: Tiptap `2.27.2` → aligned `3.35.1` packages. | **High** — major editor API/schema change and stored HTML compatibility. | RichEditor create/edit round-trip; paste/link/table behavior; page and module content save/reload; sanitizer/XSS tests; full CMS suite and build. | Revert editor migration commit and lockfile; redeploy previous CMS artifact. Stored HTML is not rewritten by the upgrade itself. |
| 6 | CMS: React Router `6.30.6` → `7.18.7`. | **High** — major routing API change; unsaved-change blocker is critical. | All deep links; auth redirects; `useBlocker` guard; tab/edition switches; back/forward behavior; full CMS suite and build. | Revert router migration commit and lockfile; previous artifact. |
| 7 | CMS: Vite `5.4.21` → supported patched major (audit currently suggests `8.4.0`) with compatible React plugin. | **High** — build tool major; dev-server findings are not production exposure. | Clean install; dev server; production build; chunk/manualChunks output; build stamp; full CMS suite. | Revert Vite/plugin commit and lockfile; build with the previous toolchain. |
| 8 | Test tooling: frontend Vitest `2.1.9` and CMS Vitest `4.1.11` → reviewed current major (audit suggests `5.1.2`), one repo at a time. | **Medium–High** — test config and mock API changes. | Full suites in both repos; jsdom setup; Edge Function mocks; worker/min-thread configuration; CI command parity. | Revert the test-tool commit and lockfile; CI returns to the prior runner. |

## 4. Host CSP evidence and copy-ready Hostinger wording

Read-only raw-header check during Batch 15:

```text
Frontend /sarkari-naukri:
Content-Security-Policy: default-src 'self'; ...; base-uri 'self'; form-action 'self'
Content-Security-Policy: upgrade-insecure-requests

CMS /:
Content-Security-Policy: upgrade-insecure-requests
```

The frontend application policy is real, but Hostinger adds a second policy. The owner-reported defect is the host append path without a semicolon (`form-action 'self',upgrade-insecure-requests`). The current raw check showed two separate header lines; support should ensure it stays separate, or use `; upgrade-insecure-requests` if the host appends to the first value. The CMS has no effective script/style CSP at all.

**Send to Hostinger support — frontend:**

> On www.indianexaminfo.com, the application sends a complete Content-Security-Policy ending in `base-uri 'self'; form-action 'self'`. Hostinger also injects `Content-Security-Policy: upgrade-insecure-requests`. In the observed append path it is joined without a semicolon, producing `form-action 'self',upgrade-insecure-requests`. Please remove the extra host-injected CSP header so the application policy is delivered byte-for-byte. If the directive must remain, send it as its own separate header or append it with a semicolon: `; upgrade-insecure-requests`. Please confirm the raw response headers on both `/` and `/sarkari-naukri` after the change.

**Send to Hostinger support — CMS:**

> On admincms1.indianexaminfo.com, the only Content-Security-Policy directive is `upgrade-insecure-requests`. This is not an effective XSS policy and it prevents us from rolling out a tested application CSP. Please remove the automatically injected minimal CSP header, or tell us exactly where it is configured so it can be disabled. We will stage a real CMS policy in report-only mode before enforcement. Please confirm that `/` and a deep CMS route no longer receive the minimal `upgrade-insecure-requests`-only policy after the change.

No support request was sent and no host setting was changed.
