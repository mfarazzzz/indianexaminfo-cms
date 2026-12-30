# Official feed survey — 2026-12-31 (batch 21, item 2)

Every URL below was probed live with `curl.exe` (UA either default curl/8.23.0 or a plain
browser UA where noted) and the raw response saved in this directory. No URL was invented;
none of these feeds is enabled — proposal only (`supabase/proposed/20261231_radar_upsc_feed_PROPOSAL.sql`).

## Usable

| Feed | Probe result | Saved sample | Expected items/day (honest) |
|---|---|---|---|
| `https://www.upsc.gov.in/rss-feed` | HTTP 200, 1,528 B, valid RSS 2.0 | `feeds/upsc-rss-20261231.xml` (+ `upsc-rss-headers.txt`, `upsc-robots.txt`) | 4 raw `<item>`s = 2 real advertisements (Advt 16 → 2026-12-24, Advt 15 → 2026-12-11) + 2 malformed 1970 duplicates the parser rejects ⇒ **~0–1 new items/day**; the feed only changes when UPSC publishes. |

UPSC robots/terms note: `https://www.upsc.gov.in/robots.txt` answers HTTP 200 but
`content-type: text/html` (an error/interstitial page, same behaviour seen in earlier
batches); no Disallow lines are present in it for the feed path. Terms page not locable as
text (site serves Angular shell). The feed publishes only title+PDF-link facts; we store
title/link/date only — consistent with the existing cautious posture on this source.

## Reachable but not useful today

| Feed | Why not usable |
|---|---|
| `https://www.pmindia.gov.in/en/feed/` | HTTP 200, 1 item only, `pubDate: Sat, 22 Jun 2024` — two years stale; robots.txt → HTTP 403. PM news updates come via other channels anyway. Not relevant to exam readers. (`feeds/pmindia-feed.raw`, `feeds/pmindia-robots.txt`) |

## Not usable (live probe evidence, 2026-12-31)

| Candidate URL | Real outcome |
|---|---|
| `https://www.ibps.in/feed/` | `curl: (35) schannel: failed to receive handshake, SSL/TLS connection failed` — twice, incl. `--tlsv1.2`. (HTTP 200 in the 2026-11-28 audit; unreachable from this runtime today.) |
| `https://nta.ac.in/rss` | HTTP 404 |
| `https://ssc.gov.in/feed` | HTTP 200 but Angular app shell HTML, no `<item>` |
| `https://www.employmentnews.gov.in/RssFeed_C.aspx` | HTML SPA page, no feed |
| `https://pib.gov.in/RssFeedNew.aspx` / `https://pib.gov.in/rss.aspx` | redirect → ErrorPage |
| `https://www.ignou.ac.in/feed` | HTTP 404 |
| `https://www.upsc.gov.in/VacancyRSS` | HTTP 404 |
| `https://www.caluniv.ac.in/feed` | HTTP 404 |
| `https://bhu.ac.in/feed` | HTTP 200 but HTML homepage |
| `https://www.du.ac.in/feed` | HTML (815 KB page shell, no feed; raw too large to commit) |
| `https://www.ncs.gov.in/feed` | HTML (Angular app shell). Raw not committed — the page embeds opaque base64 state; only the probe outcome matters: no feed. |

Raws kept: `feeds/nta-rss.raw`, `feeds/ssc-feed.raw`, `feeds/employmentnews-rss.raw`,
`feeds/pib-rss.raw`, `feeds/pib-rsspage.raw`, `feeds/ignou-feed.raw`,
`feeds/upsc-vacancy-rss.raw`, `feeds/caluniv-feed.raw`, `feeds/bhu-feed.raw`. Terms
evidence is kept as tag-stripped text excerpts
(`feeds/sarkariresult-terms-excerpt-20261231.txt`, `feeds/freejobalert-terms-excerpt-20261231.txt`),
not full HTML.

## Conclusion

Exactly **one** new official feed is worth a proposal row: UPSC `/rss-feed`. It is
low-volume (fine for a watchman), verified live today, and the already-deployed parser
rejects its malformed entries without any function change (`feeds/parse-check.mjs` output:
4 raw → 2 accepted, 0 epoch rows leaked, verdict REJECTED-OK). Other exam bodies
(NTA, CBSE, SSC, IBPS, state boards) publish notices as HTML/PDF only — they stay on the
owner-lead path, which is exactly the smaller watchman design the owner approved.
