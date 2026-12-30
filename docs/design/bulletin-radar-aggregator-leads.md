# Bulletin radar — aggregator leads-only design

Status: **design only; owner decision pending. No aggregator is enabled.**

## Purpose

SarkariResult and Free Job Alert may help an editor discover a possible notice. They are never proof that a fact is official, and their article text is never copied.

## Verified position from the saved audit

| Source | Feed | Robots position | Terms/privacy position | Current state |
|---|---|---|---|---|
| SarkariResult | RSS reachable in the P1 audit | HTTP 200; no applicable `*` block found | Terms HTTP 200; no explicit automated-access prohibition found | Conditional, `enabled=false` |
| Free Job Alert | RSS reachable in the P1 audit | HTTP 200; feed path allowed | Privacy HTTP 200; feed path allowed | Conditional, `enabled=false` |

“No prohibition found” is not legal clearance. The owner must approve any future use, and a fresh terms/robots check is required before enablement.

## Lead-only rules

1. Store only the headline title, link, date if present, guessed type, body/exam name, and aggregator origin.
2. Never store article prose, screenshots, PDFs, or copied descriptions.
3. Set `is_official=false` and `official=false`. The inbox label is always **“unconfirmed - find the official notice.”**
4. Never show an aggregator-only item publicly as verified.
5. Never use an aggregator link as the official evidence URL for a result, admit card, answer key, date change, corrigendum, withdrawal, or vacancy fact.
6. De-duplicate against official and news occurrences. One notice remains one canonical item with multiple origins.
7. If an official occurrence is later attached by collection or by an editor, the item may show “official source present”; the aggregator occurrence itself remains non-official.
8. Refuse test/QA content and stale/noise items using the same collector rules.

## Editor flow

1. Open the lead in the radar inbox.
2. Use **Open source** to inspect it.
3. Find the official body’s notice independently.
4. Click **Create draft**. The existing Quick Add or exam AI Fill editor opens with the lead title/link prefilled.
5. Replace the aggregator link with the official notice URL, verify every fact, and explicitly confirm the official source.
6. Create a draft only after the existing official-source and verification checks pass. Publishing remains a separate human action.

No lead is automatically drafted, published, added to the public bulletin, or sent to social.

## What stays off

- Both aggregator sources remain `enabled=false`.
- No aggregator schedule or collector is created.
- No public rendering path exists.
- No automatic dismissal, drafting, verification, publishing, or social posting.
- No AI/provider, PET, or `social_config` change.

## Owner decision required later

The owner may approve a limited discovery-only trial with named sources, a request cap, and a fixed review window. Until that exact approval, this design remains inactive.

## Batch 21 no-write dry run — 2026-12-31 (real output, nothing enabled)

`scripts/bulletin-radar-aggregator-leads-dry-run.mjs` fetched both feeds and scored them
leads-only (title + link). Full JSON: `qa/bulletin-watchman/aggregator-leads-dryrun-20261231.json`;
raw XML samples saved under `qa/bulletin-watchman/feeds/`. No database write, no source enabled.

| Feed | HTTP | Parsed | New-vacancy-type | Duplicates of held items | Official-host links | Junk (noise rules) |
|---|---|---|---|---|---|---|
| sarkariresult.com | 200 (10,948 B) | 10 | 2 | 0 | 0 | 0 |
| freejobalert.com | 200 (89,732 B) | 60 | 57 | 0 | 0 | 0 |

Volume, honestly: the SR sample spans ~2.8 h for 10 items (~85/day if typical, likely
inflated by a results-day spike); the FJA raw body carries 100 `pubDate`s across ~8.25 h
(≈12/h → order of 250+/day on busy days). Zero duplicate hits because our held snapshots
are from 2026-11-28/29 and both feeds had fully rolled over — real-world duplicate rate
against a live inbox would be much higher. FJA titles carry mojibake (`GÇô` for en-dash),
so its encoding needs handling before any use. Neither feed links to gov.in hosts —
every lead would still require finding the official notice manually.

Terms position re-checked 2026-12-31 (tag-stripped text excerpts in `qa/bulletin-watchman/feeds/`):

- SarkariResult `/terms-and-conditions/` (HTTP 200), current quote: *"This website is not
  affiliated with any government organization and provides information for reference
  purposes only."* plus a registered-trademark notice (Word Mark Application No. 5569166,
  Intellectual Property India) adding that *"any unauthorized use may violate applicable laws."*
  No explicit scraping prohibition found — but the trademark stance plus this document's
  never-copy-prose rule mean any future use stays title-and-link facts only.
- Free Job Alert `/privacy-policy/` (HTTP 200): the only rights line found is
  *"Copyright © 2026 FreeJobAlert."*; no scraping/robot/crawl/automation clause found.

Status unchanged: both rows stay `enabled=false`; the owner decides afterwards.

**Owner-position note (2026-12-31 hygiene batch):** the aggregator rows stay OFF.
Free Job Alert's measured volume — ~100 items in an ~8.25 h sample, order **250+/day**
on busy days (see the table above and `qa/bulletin-watchman/aggregator-leads-dryrun-20261231.json`)
— makes it **unsuitable as an inbox source**: it would swamp a human-reviewed inbox that
the radar caps at 25 items/day and 2,500 requests/day, and none of its links point to an
official host, so every item would still need manual official-source hunting. The
owner-lead intake path already covers that need without the flood.
