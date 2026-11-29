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
