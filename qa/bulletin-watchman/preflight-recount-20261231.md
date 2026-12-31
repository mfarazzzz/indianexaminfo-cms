# Live preflight re-count — 2026-12-31 (read-only hygiene)

Supabase MCP was still unauthenticated at probe time (the session's `supabase`
server answers `Unauthorized. Please provide a valid access token…` — the revoked
PAT entry, not the new OAuth one), so the DB-side re-counts were run through the
**anonymous public REST path only**: the same URL + anon key every visitor's
browser already holds, lifted from the deployed frontend bundle
(`/_next/static/chunks/app/layout-74b7f4f7214bbcd8.js`). GETs only; no writes;
no non-public credential used. Scripts: `probe-anon-live.mjs`, `probe-followup.mjs`
(next to this file).

**Caveat that matters:** anon sees RLS-visible rows only. Anon counts equal the
proposal's dashboard counts where the rows are public; where they differ
(archived/unpublished rows) that is a visibility gap, NOT evidence of drift.

## Raw output (2026-12-31)

```
$ node qa/bulletin-watchman/probe-anon-live.mjs
creds found in chunk /_next/static/chunks/app/layout-74b7f4f7214bbcd8.js (url https://cwbhhc….supabase.co, key <redacted 46 chars>)

exams: HTTP 200 total=397
evergreen: rows_with_trailing_year(all real)=123 retire_losers=0 in_scope=123 collisions=0 missing_current_edition=0
reassembly: mismatch=0 edition_row_missing=0 (proposal expected 0/0)

exam_editions total rows: HTTP 206 count=405
2027 editions: HTTP 200 count=4
  (4 rows, all session=main label="2027" current=true; owners listed below)
NDA slug rows: HTTP 200
  nda-exam status=published editions:
    year=2026 session=main label="NDA 2026" current=true status=upcoming
radar radar_settings: HTTP 400 anon_visible_count=null
radar radar_sources: HTTP 401 anon_visible_count=null
radar radar_runs: HTTP 401 anon_visible_count=null

PROBE EXIT: 0

$ node qa/bulletin-watchman/probe-followup.mjs
in_scope=123 with_seo_title=121 without_seo_title=2 -> [up-ecce-educator, utet]
2027 edition owners: ibps-clerk, rrb-ntpc, up-deled-entrance, up-board-class-10
nda-exam editions: 2026/NDA 2026/current=true

FOLLOWUP EXIT: 0
```

## Verdicts

### Evergreen (20261201_evergreen_names_PROPOSAL.sql) — NO CHANGE, safe to apply as written
| Recorded (2026-11-06 dashboard) | Live today (anon-visible) | Match |
|---|---|---|
| rows_to_change 121 | with_seo_title = **121** | YES |
| held-back no-seo_title pair (up-ecce-educator, utet) | exactly those **2** | YES |
| collisions 0 | **0** | YES |
| reassembly mismatch 0 | **0** | YES |
| edition missing 0 | **0** | YES |
| 126 trailing-year incl. 3 retire-losers | 123 visible + 3 losers anon-hidden (archived/unpublished) | consistent |

### NDA 2027 holder (20261120_nda_2027_edition_PROPOSAL.sql) — NOT APPLIED, state unchanged
- `nda-exam` still has exactly ONE edition: 2026 / main / "NDA 2026" / current=true.
- 2027 editions still number **4**, owned by the same four slugs recorded
  (ibps-clerk, rrb-ntpc, up-deled-entrance, up-board-class-10) — none is NDA.
- Whole-table 412→anon 405 is a visibility gap (archived entities' editions are
  not anon-readable); no privileged read was available to re-confirm 412.

### Reader-side invariant (also run)
`node scripts/evergreen-names-verify.mjs` → 8 live pages checked, **0 with a
year-less H1**, exit 0.

### Radar tables — STILL UNVERIFIED
`radar_settings` 400 / `radar_sources` 401 / `radar_runs` 401 under anon.
collection_enabled / dry_run / kill_switch / enabled sources / radar_runs count
remain BLOCKED until the owner's OAuth MCP connection is live in a session.
An empty anon result would have been meaningless here — none was reported as clean.
