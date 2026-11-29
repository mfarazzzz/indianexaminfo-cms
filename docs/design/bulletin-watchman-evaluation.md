# Bulletin Watchman evaluation and smaller design

Status: **read-only research and saved evidence. Nothing built, migrated, deployed, scheduled, enabled, or pushed.**  
Evaluation date: 2026-11-29.  
Recommendation: **BUILD A SMALLER VERSION — official RSS expansion plus owner-lead intake. Do not build a Gemini/GDELT broad-discovery watchman now.**

## 1. Decision summary

| Option | Current free position | Terms/operability | Decision |
|---|---|---|---|
| Gemini 3/3.5 Search grounding | Not available on Free Tier; 5,000/month is a paid-tier allowance, then $14/1,000 searches | Terms prohibit automated collection of Links for indexing/crawling and lead databases | **Do not build** |
| Gemini 2.5 Flash/Flash-Lite grounding | 500 RPD free shared with Flash/Flash-Lite, but 2.5 access is limited to existing users; Flash is deprecated | Same Grounding terms problem; not future-safe | **Do not build** |
| Official RSS/notice feeds | Free to subscribe; live UPSC RSS verified | Official feed publication supports subscription; source-specific robots/terms still checked | **Build smaller official-source expansion** |
| GDELT DOC 2.0 | Official site says free/open; no numeric per-user quota published | Live sample returned HTTP 429; no separate prohibition found on reviewed official pages | **Research later; not reliable enough now** |
| Google Custom Search JSON API | 100/day for existing customers only | Closed to new customers; ends January 1, 2027 | **Unavailable** |
| NewsAPI Developer | 100/day, 24-hour delay | Development/testing only; production and internal staging prohibited | **Do not build** |
| Email alerts via Resend receiving | 3,000/month, 100/day, 3 inboxes | Resend supports inbound webhooks; alert-provider terms vary; body retrieval needs a server secret | **Owner-lead layer only, later** |

## 2. Gemini grounding facts

Official evidence is saved in `qa/bulletin-watchman/gemini-grounding-evidence.md`.

- [Pricing](https://ai.google.dev/gemini-api/docs/pricing): Gemini 3+ Search grounding is **Not available** in the Free Tier. The 5,000 free searches/month are a paid-tier allowance, then $14 per 1,000 searches, with a 1,500 RPD paid-tier cap.
- [Tools pricing](https://ai.google.dev/gemini-api/docs/tools#pricing): legacy Gemini 2.5 Flash/Flash-Lite has 500 RPD free, shared. [The 2.5 Flash-Lite page](https://ai.google.dev/gemini-api/docs/models/gemini-2.5-flash-lite) now limits 2.5 access to existing users and directs new projects to 3.5 Flash-Lite or 3.8 Flash.
- [Rate limits](https://ai.google.dev/gemini-api/docs/rate-limits): quotas are per project, reset at midnight Pacific, and active limits are visible in AI Studio.
- [Additional Terms, effective March 23, 2026](https://ai.google.dev/gemini-api/terms#grounding-with-google-search): automated collection of Links for indexing/crawling is prohibited; Grounded Results cannot be used to create a database; limited display/history storage exceptions do not authorize a watchman lead store.
- [Grounding response docs](https://ai.google.dev/gemini-api/docs/google-search): current `url_citation` examples show direct source URLs. The [API schema](https://ai.google.dev/api/generate-content) only promises a URI reference, so redirects are possible. A permitted future use would resolve redirects with a capped request, validate the final host, and store title plus final URL only.

No Gemini sample was run. No key was requested or handled. An API test key would belong in Supabase Dashboard → Edge Functions → Secrets, but adding one would not make the prohibited watchman use permissible.

### Budget effect of AI Fill

Read-only `ai_request_logs` output:

```json
{
  "total_calls": 138,
  "calls_last_7_days": 0,
  "calls_last_30_days": 0,
  "successful_calls": 66,
  "error_calls": 72,
  "active_days": 12,
  "peak_calls_in_one_day": 33,
  "average_calls_per_active_day": 11.5
}
```

If the legacy 500 RPD shared grounding tier were otherwise usable, a 25 RPD radar cap would leave 475 RPD for AI Fill, or 750 radar requests per 30-day month. That is **hypothetical only**: the actual current Gemini 3+ free grounding budget is zero, and the terms prohibit this use.

## 3. Saved sample quality

Full raw evidence: `qa/bulletin-watchman/free-options-samples.json`.

### UPSC recruitment RSS — verified and useful

URL: `https://www.upsc.gov.in/rss-feed`

The feed returned three raw items:

- Advertisement 14, PDF link live, dated 2026-11-27: real, recent, relevant, official.
- One malformed duplicate with no title/link and a 1970 date: reject.
- Advertisement 13, PDF link live, dated 2026-11-13: real, recent, relevant, official.

Score: **2 real, 2 recent, 2 relevant, 2 official, 1 malformed duplicate, 0 dead, 1 wrong/malformed.**

This feed URL was not configured in the existing source row, although UPSC itself was already listed as unusable from its blocked root. The working RSS feed is the strongest immediate official-source finding.

### MIB RSS — live but irrelevant

URL: `https://www.mib.gov.in/rss.xml`

Two real, recent, official items were returned, but both were Mann Ki Baat programmes: **0 relevant to vacancies/exams**. Reject for watchman noise.

### NIB vacancy notice page — live but stale

URL: `https://nib.gov.in/advertisement.aspx`

Seven vacancy rows were present, all with an online-submission date of 2026-04-08. **0 recent.** This is an HTML notice page, not RSS; no automated polling is approved.

### Income Tax recruitment RSS — documented but blocked here

The official tax-feeds page documents:

`https://wm.incometaxindia.gov.in/recruitment-notices-rss-feed/-/asset_publisher/bxhj/rss`

This runtime received HTTP 403, so no sample was saved.

### Search/news APIs

- GDELT: official page says free/open and describes live JSON APIs, but the live DOC request returned **HTTP 429 Too Many Requests**. No sample exists.
- Google Custom Search JSON API: official page says **closed to new customers**; existing customers have until January 1, 2027.
- NewsAPI: 100 requests/day Developer plan, 24-hour delay; official terms limit it to development/testing, not production or internal staging.

### Expected items per day

The saved official sample contains **2 valid UPSC leads across the observed 30-day window**, approximately **0.07 valid official items/day** from that one feed. This is an evidence-limited estimate, not a guarantee. NIB contributed 0 recent items; MIB contributed 0 relevant items. GDELT discovery volume is unknown because no sample was obtained. There is not enough evidence to promise a high-volume automated watchman.

## 4. Smaller layered watchman design

### Layer 1 — official-source layer

Keep the existing offline collector, budgets, kill switch, silent baseline, page watching, and official/news trust rules.

Add only verified official feeds after a fresh owner approval. First candidate: UPSC RSS. Store title, final link, date, type, body, and source occurrence only. Never store feed description/prose. A malformed item without title+link is rejected.

### Layer 2 — discovery layer

No broad discovery provider is enabled in the smaller version.

If GDELT is reconsidered later, it may produce **unconfirmed leads only**: title + link + source date + provider name. It enters the existing inbox through the same lead path, with `official=false` and the label **“unconfirmed - find the official notice.”** It is never public proof and never auto-drafted.

The existing `radar_items` and `radar_item_sources` tables can represent this without a schema change: a provider can be a disabled `radar_sources` row of kind `aggregator` until a later approval. No proposal is needed now.

### Layer 3 — owner-lead layer

Keep the existing manual lead form and Quick Add flow. The owner/editor may paste a title and link from any alert email, news item, or tip. The editor must independently find the official notice before creating a draft.

Resend inbound email is technically feasible on the stack, but automatic body ingestion would add secrets and prose-handling risk. The smaller version keeps email **manual**: the owner forwards or pastes the title/link. No email body is stored.

### De-duplication across the three layers

1. Normalize the URL: remove tracking parameters, lower-case host, resolve a redirect only when permitted, and retain the final destination.
2. Compute the existing facts-only fingerprint from normalized link/title/date/body.
3. Against official items: same official URL attaches another occurrence and may show “official source present.”
4. Against discovery items: same URL or near-identical title/date collapses to one canonical lead with multiple origins.
5. Against owner leads and portal pages: link match and exam/body match surface the existing page instead of creating a duplicate.
6. Never merge or store prose.

### Noise controls and ranking

- Reject missing title/link, malformed dates, test/QA content, stale deadlines, obvious irrelevant topics, and duplicates.
- Rank official + recent + matched portal page + official-link completeness + reader traffic + deadline proximity highest.
- Discovery leads cannot outrank a direct official occurrence solely because the wording is newer.
- Show at most 10 discovery leads and 25 total new editor items per day.
- Keep baseline `seen` items separate from the short new/handled list.

### Quota guard and graceful degradation

- Existing global kill switch remains the first stop.
- Proposed envelope for a later approved pilot: **25 discovery requests/day, 750/month**, plus **150 official feed polls/month**; total **900 external requests/month**.
- Hard daily item cap: 25; discovery-only cap: 10.
- If a provider quota ends or returns 429/5xx, stop only that provider and show: **“Discovery quota unavailable; official sources only.”**
- Never spend AI Fill’s reserved model quota on radar discovery. The smaller official/RSS design does not consume Gemini model quota.
- Nothing starts automatically. No schedule exists in this design.

### What it still will not catch

- Sites with no feed/API, login/captcha, TLS blocks, or frequent 403/429 responses.
- JavaScript-only notices, unscanned PDFs, regional-language pages, and pages with no usable date.
- Items removed or changed before the next poll.
- Same-day notices not yet indexed by a news/search provider.
- Paywalled sources and email alerts delayed or filtered by the provider.
- Wrong or stale aggregator/news reports.
- A guarantee of completeness. The watchman is a ranked lead queue, not an authoritative government gazette.

## 5. Exact owner approvals for later

No approval below is granted by this document.

1. **Accept the smaller design:**  
   “I approve the smaller watchman design: official RSS expansion plus owner-lead intake only, with no broad-search automation.”
2. **Build offline only:**  
   “I approve building the smaller watchman offline, with no migration, source enablement, schedule, deploy, or push.”
3. **Enable a named official feed later:**  
   “I approve enabling only radar source `<exact source ID>` for collection OFF, dry-run ON, with no schedule.”
4. **Deploy later:**  
   “I approve the owner-run CLI deploy of `<exact function>` version `<exact version>`, after byte/JWT/probe verification.”
5. **First dry run later:**  
   “I approve the first radar dry run from the Supabase runtime for sources `<exact IDs>`.”
6. **Schedule later:**  
   “I approve creating the Bulletin radar schedule `<exact job name>` with command `<exact command>` and interval `<exact interval>`.”
7. **Email inbound later, if desired:**  
   “I approve configuring one Resend inbound address and verified webhook for manual owner leads only.”  
   Any required `RESEND_API_KEY` and webhook verification secret must be entered by the owner in Supabase Dashboard → Edge Functions → Secrets; no key is requested in chat.

## 6. Schema decision

**No schema proposal is required for the smaller version.** Existing radar tables already hold facts-only items, source occurrences, settings, runs, dismissals, and matches. If a later provider needs query/provider audit columns, that will be a separate proposal with the mandatory `REVOKE EXECUTE ... FROM PUBLIC, anon` rule for any function.
