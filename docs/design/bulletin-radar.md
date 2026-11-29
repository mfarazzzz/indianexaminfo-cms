# Bulletin Web Radar — P1 design and evidence

**Status:** proposal only. No table, policy, extension, Edge Function, cron job, schedule, source enablement, or live write was created.  
**Audit date:** 29 Nov 2026.  
**Existing public bulletin:** retained unchanged as the optional public “Latest updates” flow for human-verified items.

## 1. Existing Bulletin audit

The current CMS Bulletin is an **internal date/content-gap work queue**, not a web radar.

| Existing piece | Current behavior | Reuse decision |
|---|---|---|
| `bulletin_signals` proposal | Computes arrived/upcoming/backlog windows from dates already stored in `exam_editions` and `sarkari_naukri`; checks whether the target content already exists. | Reuse as the internal completeness queue. Do not replace it. |
| `bulletin_editor_state` proposal | Assignment, snooze and done-by-hand state; no content and no publish right. | Reuse the permission and human-action pattern. |
| `page_traffic` | Search Console click totals; newest period only. | Reuse for ranking and top-20 watch priority. Live rows are currently 0. |
| Verification queue | Unverified vacancies ranked by clicks; names the official-link and end-date blockers. | Reuse. Radar never bypasses verification. |
| Reader reports | Open page-error reports, newest first. | Reuse unchanged. |
| DEV `?mock=1` fixtures | Same presentational board and pure model, no network or DB writes. | Reuse this offline-review pattern for the radar inbox. |
| Public bulletins | Human-authored `content_posts` entries with official link, publish gate and optional social draft. | Retain unchanged; radar may offer a human action later, never auto-publish. |
| Quick add / AI Fill | Human reviews extracted facts and explicitly creates a draft. | Reuse; radar only pre-fills source link/title and never writes. |

**Live read-only schema/count probe:**

```text
bulletin_rules=null; bulletin_editor_state=null; bulletin_signals=null
page_traffic=present; cron.job=null; pg_cron=false; pg_net=true
page_traffic_rows=0; published_exams=397; verified_exams=5
published_vacancies=361; verified_vacancies=0
vacancies_with_official_link=0; exams_with_official_website=401
```

Consequences:

- The old Bulletin tables are still unapplied proposals.
- There is no existing web collector, source registry, deduplication, external matching, change detector, run-health log, kill switch, or schedule.
- Vacancy change-watching cannot start until official links exist; all 361 currently have none.
- Exam watching can start from 401 stored official websites, but only 5 exams are verified, so “affects a published page” must remain a separate confidence/state field.

## 2. Verified source audit

The audit used a polite named user agent, sequential requests, a 25-second timeout and a 750 ms gap. It saved only real titles, links and dates — no article body or copied prose — under `qa/bulletin-radar/`.

**All sources are OFF in the proposal.** “Usable” means technically collectable from this audit environment under the applicable robots rules and with no explicit automated-access prohibition found. It does not mean the source is official or that an item is verified.

| Source | Kind | Region/body | Offers | Robots position | Terms position | Use |
|---|---|---|---|---|---|---|
| UPSC | official | India / UPSC | none | HTTP 403 | not reached | **No** today |
| SSC | official | India / SSC | page | robots 404; no file | none found | **Conditional:** root has no extractable notice links/feed |
| UPSSSC | official | Uttar Pradesh / UPSSSC | none | not reached | not reached | **No** from this environment (`fetch failed`) |
| RSMSSB | official | Rajasthan / RSMSSB | none | not reached | not reached | **No** from this environment (`fetch failed`) |
| AIIMS Exams | official | India / AIIMS | page | robots 404 | privacy 200; no automated-access prohibition found | **Yes**, default off |
| IBPS | official | India / IBPS | feed | robots 404 | none found | **Yes**, default off |
| NTA | official | India / NTA | page | robots 404 | none found | **Yes**, default off |
| CBSE | official | India / CBSE | none | HTTP 403 | not reached | **No** today |
| UP Board | official | Uttar Pradesh / UP Board | page | `User-agent: * Allow: /`; bot-specific AI disallows do not match this collector UA | none found | **Yes**, default off |
| MPBSE | official | Madhya Pradesh / MPBSE | none | not reached | not reached | **No** from this environment (`fetch failed`) |
| CGBSE | official | Chhattisgarh / CGBSE | page | robots 404 | none found | **Yes**, default off |
| Rajasthan Board | official | Rajasthan / RBSE | page | robots 200; no applicable rule parsed | none found | **Conditional:** root yielded no item links |
| GSEB | official | Gujarat / GSEB | page | robots 404 | none found | **Yes**, default off |
| IGNOU | official | India / IGNOU | page | robots 404 | none found | **Yes**, default off |
| UP Police | official | Uttar Pradesh / UP Police | none in final run | timed out | not reached | **Intermittent:** one earlier audit returned 200; final run timed out |
| Indian Express Education | news | India / Indian Express | feed | robots 200; feed path allowed | none found | **Yes**, default off; never official proof |
| The Hindu Education | news | India / The Hindu | none | robots 200 | readers/editor terms 200 | **No:** audited feed URL returned 404 |
| Employment News | official | India / Ministry of I&B | none | not reached | not reached | **No** from this environment (`fetch failed`) |
| SarkariResult | aggregator | India / SarkariResult | feed | robots 200; no applicable `*` block found | terms 200; no automated-access prohibition found | **Conditional and off:** aggregator-only proof is never official |
| Free Job Alert | aggregator | India / FreeJobAlert | feed | robots 200; feed path allowed | privacy 200; no automated-access prohibition found | **Conditional and off:** aggregator-only proof is never official |

### Proposed initial check frequency

| Group | Sources | Frequency |
|---|---|---:|
| Fast official/news | NTA, Indian Express Education | every 6 hours |
| Slower official | AIIMS Exams, IBPS, UP Board, CGBSE, GSEB, IGNOU | every 12 hours |
| Conditional official roots | SSC, Rajasthan Board | off until a real notice URL is verified |
| Aggregators | SarkariResult, Free Job Alert | off unless the owner explicitly approves; still never official proof |
| Failed/intermittent | UPSC, UPSSSC, RSMSSB, CBSE, MPBSE, UP Police, The Hindu feed, Employment News | off; retry manually before any seed enablement |

Evidence: [source audit](file:///D:/GitHub/indianexaminfo-cms/qa/bulletin-radar/source-audit.json) and the per-source sanitized snapshots beside it.

## 3. Data design

### Source registry — `radar_sources`

One managed row per source: name, `official/news/aggregator`, region, body, entry URL, optional feed URL, check interval, enabled flag, usability state, robots/terms status and check time, last success, consecutive failures and notes. Secrets are not stored.

### One item, many sources

- `radar_items`: fingerprint, title, primary link, published date, guessed type, body/exam name, official flag, usefulness score, first/last seen and editor state.
- `radar_item_sources`: one row per source occurrence with that source’s title, link, date and official flag.
- There is **no article-body column**. Only facts and links are stored.

### Duplicate decision

1. Normalize the URL: lowercase host, remove hash, trailing slash and tracking parameters.
2. Exact normalized official URL is the strongest duplicate key.
3. Otherwise compare normalized title core + extracted body/exam name + guessed type; publication dates may differ by up to 3 days.
4. Generic titles such as “Result” or “Admit Card” cannot merge without a distinctive body/exam token.
5. The canonical item prefers an official source URL, then the earliest credible date. All source occurrences remain attached.

### Match to an existing portal page

- Exact normalized stored official URL/domain match: highest confidence.
- Exact normalized exam/vacancy name core: high confidence.
- Distinctive token overlap plus body/exam name and region: medium confidence.
- A match below threshold stays “candidate not on our portal”; it is never silently attached.
- Every match stores confidence and the reason so an editor can reject it.

### Change detection

For each published exam/vacancy official link:

1. Fetch only the official page/link.
2. Remove scripts, styles, header, nav and footer before extraction.
3. Extract typed facts only: dated labels, official URLs and explicit status words.
4. Hash the normalized fact object, not the HTML.
5. Compare with the previous fact snapshot and emit result/admit-card/answer-key/date-change/corrigendum/withdrawn/link-dead flags.

False-alarm controls:

- Footer copyright years, build stamps, view counters, ad IDs and session parameters are excluded.
- Navigation labels such as “Result” are ignored unless they are in the main content and have a real link/date.
- A date without an event label is not a date-change flag.
- HTML class/layout changes alone do not create a flag.
- A dead link is a link-health flag, not proof that the exam was cancelled.

Watch priority is `page_traffic.clicks DESC`, then verified/published state and recency. With zero traffic rows, the CMS must say “traffic unavailable” and use a deterministic verified/recent fallback rather than pretending it is a traffic ranking.

### Human actions

- **Dismiss:** remember the fingerprint and keep it in handled history.
- **Create draft:** open the existing Quick add or exam editor with source link/title pre-filled. No insert occurs until the editor explicitly creates a draft.
- **Open affected page:** show the proposed field-level change for review, then open the existing CMS page. No field is changed by the radar.
- **Public bulletin/social draft:** optional later human action through the existing flows, after official-source and verification checks. Nothing automatic.

## 4. CMS screen

A `/bulletin/radar` sub-screen inside the Bulletin section will provide:

- Daily summary: new items, official items, unconfirmed aggregator items, affected published pages, source errors.
- “New since last visit” inbox with a 25-item daily cap and “show more”.
- Filters: type, state/body, pillar and official-only.
- Separate “not on our portal” and “updates to existing” lists.
- Already-handled history, including dismissals.
- Source/run health: last run, per-source errors, budget state and kill-switch state.
- Phone-sized cards rather than the existing wide work-queue table.

P2 renders this from saved real fixtures. It does not read or write the proposed tables.

## 5. Schedule options on free tiers

| Option | What it needs | Free-tier fit | Decision |
|---|---|---|---|
| Manual / dry run | Local CLI or owner-approved CMS action | No schedule, no background compute | **Safest first live step** |
| Supabase Cron + `pg_net` | Enable `pg_cron`; create one cron job; store service credential in Vault | `pg_net` is present; `pg_cron` is absent. Four runs/day is tiny against 500,000 Edge invocations/month. | Proposal only; owner must approve extension + exact schedule + credential handling |
| GitHub Actions schedule | Workflow file, owner-managed secret, four daily runs | Public standard runners are free; private usage draws included compute. Minimum schedule interval is 5 minutes, but this design needs only 6 hours. | Alternative only; no workflow/schedule created |
| Always-on VPS process | Server and process manager | Violates free-tier/minimal-infra intent | Rejected |

Supabase documents 150 s free Edge wall time, 2 s CPU, 256 MB memory, 500,000 free Edge invocations/month, 500 MB DB and 5 GB egress. The collector must stay below 120 s per run and use asynchronous I/O.

## 6. Request/compute budget and quota behavior

Proposed steady state with eight enabled official/news sources and four runs/day:

- 2 fast sources × 4 checks/day = 8 requests/day.
- 6 slower sources × 2 checks/day = 12 requests/day.
- Top-20 official page watch, five pages per run = 20 requests/day.
- Robots/terms cached; refresh at most daily = 8 requests/day initially.
- **Total: about 48 source requests/day, 1,440/month**, plus a small weekly recache.
- **Edge invocations: 4/day = 120/month.**
- Hard caps: 150 requests/run, 2,500/day, 25 new editor items/day, eight sources/run, 120 s/run, 750 ms between fetches, concurrency 2.

When a quota or budget is exhausted:

1. Stop before the next fetch.
2. Record `budget_exhausted` or `quota_exhausted` in run health.
3. Keep already collected facts; do not partially write an item.
4. Show a plain CMS banner and preserve the last successful run time.
5. Resume only after the next budget window or an owner-approved reset.

Kill switch: `radar_settings.kill_switch=true` prevents every fetch and write immediately, including scheduled and manual collection. The proposal defaults collection OFF, dry-run ON, kill switch OFF.

## 7. Honest editor-volume estimate

The 12 technically reachable snapshots contained 69 current titles/links, not 69 new items per day. At four checks/day, exact-link and title/body deduplication should collapse repeated feed/page entries.

**Planning estimate, not a measured promise:**

- 10–40 raw relevant candidates/day.
- 4–12 distinct radar items/day.
- 2–8 items/day requiring editor attention after official-only and existing-page filtering.
- A 25-item daily cap prevents a flood; “show more” remains explicit.

P2’s dry run will report actual observed counts from a few real sources without writing.

## 8. Safety rules

- Test slugs/titles (`zz-test`, test fixtures and QA markers) are refused.
- No copied article prose is stored or displayed.
- Aggregator/news items are always `unconfirmed - find the official notice` until an official occurrence is attached.
- No fact is published without an official source and human verification.
- Source failure is isolated to that source; the rest of the run continues.
- Logs contain source ID, status and sanitized error category only — no tokens, credentials or full URLs with secrets.
- The collector never calls AI providers, changes PET/entity records, touches `ai_providers` or `social_config`, or posts socially.
- The existing public bulletin remains optional and unchanged.

## 9. Proposal

[`supabase/proposed/20261129_bulletin_radar_PROPOSAL.sql`](file:///D:/GitHub/indianexaminfo-cms/supabase/proposed/20261129_bulletin_radar_PROPOSAL.sql) contains:

- A read-only preflight probe with fresh collision/count checks.
- A single guarded transaction that aborts unless the owner-approval setting is explicitly present and no radar object already exists.
- Source/item/source-occurrence/dismissal/match/change/snapshot/run-health tables.
- Super-admin/editor RLS using existing permission functions.
- Default OFF sources, collection OFF, dry-run ON.
- No cron, schedule, extension creation, Edge deployment, social/AI/PET changes or live data writes.

## 10. P2 offline build and verification

The offline implementation lives in `src/lib/bulletin/radar/`: source-interval selection, polite sequential collection, per-source failure isolation, URL/secret cleanup, feed/page fact extraction, deadline extraction, deduplication, existing-page matching, usefulness ranking, top-20 page selection, fact-hash change detection and a live kill-switch callback. The CMS route `/bulletin/radar` reads saved P1 snapshots plus clearly labelled fake page/traffic fixtures. Dismiss and review change only local React state; draft buttons open the existing Quick Add or `/exams/new` AI Fill editor with safe query prefill and no status/verification state.

`scripts/bulletin-radar-dry-run.mjs` has no database or write interface. Final verification output:

```text
Test Files  164 passed (164)
Tests       1974 passed | 3 skipped (1977)
CMS typecheck passed
CMS production build passed (3039 modules; built in 40.20s)
Frontend typecheck passed

mode=fixtures
sources=20; rawCandidates=40; noiseRejected=29; distinctItems=39; officialItems=15; matchedItems=0

mode=live-dry-run
dryRunNoWrites=true; duplicateSourceOccurrences=0
requestCount=3; itemCount=25; errorCount=0; budgetExhausted=false
nta: HTTP 200, itemCount=2
indian-express-education: HTTP 200, itemCount=50
cgbse: HTTP 200, itemCount=23
```

Observed limitation: the first live baseline can contain older official notice links whose page supplies no publication date. The 25-item cap and “show more” keep this bounded, but the radar does not silently dismiss or age them out. Batch 18 implements the owner’s decision: the first successful collection stores those items as `seen`, shows them only in the separate baseline view, and never auto-dismisses them.

P3 is intentionally stopped: the proposal is unapplied, no collector Edge Function or schedule exists, every source remains OFF, collection remains OFF, dry-run remains ON, and nothing was pushed.

## 11. Batch 18 fresh preflight and guarded apply plan

Fresh read-only preflight at `2026-11-29 05:03:38.744031+00`:

```text
all radar tables/functions = absent
page_traffic_rows=0; page_traffic_urls=0; page_traffic_periods=0
exams_total=404; published_exams=397; verified_exams=5
exams_with_official_website=401; published_exams_with_official_website=394
published_exams_without_official_website=3
vacancies_total=361; published_vacancies=361; verified_vacancies=0
vacancies_with_official_link=0; published_vacancies_without_official_link=361
cron_job=null; pg_cron=false; pg_net=true
page_traffic_policies=3; page_traffic_rls=true
```

Guarded apply order, only after the owner’s exact approval and another fresh preflight:

1. Read the proposal bytes from `supabase/proposed/20261129_bulletin_radar_PROPOSAL.sql` and record their SHA-256: `C25AAB7A91D645F37D0F081983033859A7379AE17D0A22AC77DC1C67E4CEF8BB`.
2. Run the proposal’s preflight `SELECT` by itself and show the owner the fresh object/collision counts.
3. Call MCP `apply_migration` with name `bulletin_radar_20261129` and a query consisting of `SET bulletin_radar.owner_approved = 'on';` followed by the exact proposal text. The proposal’s own `BEGIN`/guard/`COMMIT` remains intact.
4. Verify the created object set, singleton settings, zero enabled sources, null `baseline_completed_at`, RLS, and controlled RPC grants.
5. Run no collector, enable no source, create no schedule/extension/Vault secret, and push nothing.

Rollback: any error before `COMMIT` aborts the proposal transaction and rolls back every DDL/DML statement. A post-apply rollback would require a separate owner approval and fresh counts; it is not pre-authorized. What stays OFF: `collection_enabled=false`, `dry_run=true`, `kill_switch=false`, every `radar_sources.enabled=false`, `baseline_completed_at=null`, and all collector/schedule/source actions.

## 12. Batch 18 blocked-source and discovery-feed evidence

The sanitized recheck is saved in `qa/bulletin-radar/blocked-source-recheck-20261129.json`. UPSC and CBSE returned HTTP 403 while their robots requests also returned 403, so no applicable robots disallow was available; an edge/WAF/geolocation/datacenter block is suspected but not proven. UPSSSC and RSMSSB failed with `ERR_SSL_UNSAFE_LEGACY_RENEGOTIATION_DISABLED`, a TLS compatibility failure rather than robots. MPBSE, UP Police and Employment News timed out; outage, route failure and datacenter blocking cannot be distinguished from one environment.

`qa/bulletin-radar/google-news-discovery-20261129.json` saves real title/link/date samples for nine search queries. Eight returned HTTP 200 with five saved items each; the UPSC query returned HTTP 429. Google News robots contains `Disallow: /` with only narrow allowed paths, not `/rss/search`, and Google Terms returned 200 with automated/scraping/robot language. Therefore Google News RSS search is **not usable for automated collection** without explicit Google permission and owner approval. It was evaluated only; no search-feed collector was built. News/search items are never official proof.

## 13. Batch 18 offline screen and traffic changes

- The first successful collection uses `baseline=true`: every found item is stored as `seen`, `item_count=0`, and `baseline_item_count` records the baseline size. Later runs keep old items `seen` and mark only newly appearing fingerprints `new`. No dismissal is created. The CMS has a separate “Baseline (already there)” tab, and `bulletin-radar-dry-run.mjs --baseline` prints the statuses it would store.
- “Add a lead” accepts a managed source, notice link, title or pasted text. Only the first line is used as the title; the remaining prose is discarded. An official body selection is not enough: the editor must explicitly check “I verified this lead comes from the selected official body” before the occurrence can carry `is_official=true`. Duplicate links/fingerprints merge into the existing canonical item.
- Exam page watching can be restricted with `kind: "exam"`. The screen shows how many published exams have official links and lists each published vacancy missing one with a link to the existing vacancy bulk-fill screen.
- The Search Console importer accepts CSV/XLSX/XLS through `readSpreadsheetUpload`, retaining the shared 5 MiB/5,000-row guards. It previews valid/skipped rows, totals and the first five pages, writes nothing during preview, and the service refuses to write without `{ confirmed: true }`. The real saved sample `docs/seo/gsc-pages-2026-09-27.csv` produces 315 valid rows and 0 skipped.

Final Batch 18 verification:

```text
Test Files  167 passed (167)
Tests       1993 passed | 3 skipped (1996)
CMS typecheck passed
CMS production build passed (3040 modules; built in 14.60s)
Frontend typecheck passed
```
