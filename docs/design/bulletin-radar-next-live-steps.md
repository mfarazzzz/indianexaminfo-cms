# Bulletin Radar — Next Live Steps (plan only, no action taken)

Written 2026-12-31 (batch 21). **Nothing in this file has been executed.** Every step
below needs the owner's exact word before anyone runs it. Standing rules apply: no
migration, schedule, source enablement or Edge deploy without the owner; `RADAR_LIVE`
is a source constant (`src/config/featureFlags.ts` line 36) — flipping it is a code
change plus a CMS rebuild, not a setting.

## 0. Pre-check (blocker for everything below) — batch 21 item 1

Before any live step, the deployed collector must be fully verified. Done on 2026-12-31:

- [x] On-disk files match the pinned SHA-256s in `docs/design/bulletin-radar-deploy-kit.md`
      — all 9 files, recomputed with `Get-FileHash`, zero mismatches.
- [x] Gateway is closed: POST without auth → 401 `UNAUTHORIZED_NO_AUTH_HEADER`;
      POST with a garbage JWT → 401 `UNAUTHORIZED_INVALID_JWT_FORMAT`;
      OPTIONS from `https://admincms1.indianexaminfo.com` → 200 with
      `Access-Control-Allow-Origin: https://admincms1.indianexaminfo.com` and a real
      `x-deno-execution-id` (function is live). Full transcripts:
      `qa/bulletin-watchman/deployed-collector-verification-20261231.md`.

Still OPEN (needs the owner's CLI/dashboard — this workstation has no session):

- [ ] Owner runs `supabase functions list --remote=cwbhhcqsrbuoybeaondk` and confirms
      `bulletin-radar-collector` v1, ACTIVE, `verify_jwt=true`.
- [ ] Owner downloads the deployed bundle and byte-compares with disk (kit section "Read back").
- [ ] Owner runs the read-only SELECTs confirming `radar_settings` still shows
      `collection_enabled=false, dry_run=true, kill_switch=false`, `radar_sources`
      shows `enabled=false` for all 20 rows, and no `cron.job` row references the collector.

**Do not proceed past item 0 while any box above is unchecked.**

## 1. Flipping RADAR_LIVE=true (CMS rebuild)

Owner's exact words needed: something explicit like *"enable RADAR_LIVE"*. Then:

1. Edit `src/config/featureFlags.ts`: `RADAR_LIVE: false` → `true`. One line, one commit.
2. `npm run build` and deploy the CMS build per `docs/DEPLOYMENT_GUIDE.md` (Vite inlines
   the flag; a rebuild is mandatory — an edited .ts on disk changes nothing live).
3. What to look at after: the Bulletin radar route now reads/writes the radar tables as
   the signed-in user instead of fixtures. `radar_add_manual_lead` becomes usable (this
   is the point — owner leads land in real rows). Reading live tables does NOT make the
   collector run: it is only invoked explicitly, and every guard below still applies.
4. Undo: set the flag back to `false`, rebuild, redeploy. No data is destroyed by
   either direction.

## 2. First radar dry run from the Supabase runtime (nta, upsc, cbse)

Owner's exact words needed: *"run the radar dry run on nta, upsc and cbse"*. A dry run
names at most 3 sources (`MAX_DRY_RUN_SOURCES = 3` in `index.ts`), which is exactly these.

Before running, apply (owner's word again) `supabase/proposed/20261231_radar_upsc_feed_PROPOSAL.sql`
so `upsc` has its verified `feed_url`; it leaves `enabled=false` untouched — a dry run
forces named sources on in-memory only (`index.ts` lines 422-424), never in the table.

Invocation (from the Supabase dashboard function tester, authenticated as owner, or
`supabase functions invoke bulletin-radar-collector` with the same body):

```json
{ "action": "dry-run", "sourceIds": ["nta", "upsc", "cbse"] }
```

What to look at in the response (all real fields of the handler's JSON):

- `wrote` must be **false** — line 510 makes any dry run write nothing to the tables.
- `dryRun` true, `killed` false, `budgetExhausted` false.
- `sources[]` per source: `status`, `httpStatus`, `itemCount`. Expect `upsc` 200 with
  2 items (verified feed today); `nta`/`cbse` depend on their HTML page-parse — any
  `http_error` there is information, not a failure of the run.
- `items[]` preview (max 25): titles/links must look like real notices; the malformed
  1970 UPSC rows must NOT appear (proven by `qa/bulletin-watchman/feeds/parse-check.mjs`).

Afterwards in the database: `radar_items` and `radar_runs` must still show **zero** new
rows (dry run writes nothing). If anything appears in the tables from a dry run, stop —
that is a deployed-code mismatch; flip the kill switch (step 3) and re-verify item 0.

## 3. How to switch everything off (in order, fastest first)

1. Kill switch ON: CMS → Bulletin radar → Settings (RPC `radar_set_kill_switch`), or SQL
   `UPDATE public.radar_settings SET kill_switch = true;`. The handler checks it before
   and during a run and returns `killed:true` (lines 414, 513).
2. Collection OFF + dry-run ON: `radar_set_collection_enabled(false)`,
   `radar_set_dry_run(true)` — the DB-side defaults this batch started from.
3. Disable any named source again: `radar_set_source_enabled(<id>, false)`.
4. If a schedule was ever added (none exists today): unschedule it explicitly — separate
   owner decision, not part of this plan.
5. Nuclear (last resort, kit section 7): `supabase functions delete
   bulletin-radar-collector --project-ref cwbhhcqsrbuoybeaondk` — removes the endpoint
   only, tables stay.
6. Front end: flip `RADAR_LIVE` back to `false`, rebuild, redeploy.

## 4. What this plan deliberately does NOT include

- No aggregator enablement, ever, without a fresh owner decision (leads-only evidence:
  `docs/design/bulletin-radar-aggregator-leads.md`, batch 21 update).
- No broad-search automation (Gemini grounding is not usable — recorded correction).
- No new Edge deploy: the collector stays byte-identical to the verified v1. If any of
  these steps ever needs a function change, it becomes a v2 with a new deploy kit table.
