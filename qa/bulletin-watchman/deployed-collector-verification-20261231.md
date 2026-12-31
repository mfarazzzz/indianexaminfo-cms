# Deployed collector verification — 2026-12-31 (batch 21, item 1)

> **UPDATE 2026-12-31 (MCP session) — the deployed function is now v2, not v1.**
> `list_edge_functions` shows `bulletin-radar-collector` `version=2`, `status=ACTIVE`,
> `verify_jwt=true`, `created_at≈2026-11-30`, `updated_at=1798662794964` (**2026-12-30 20:33 UTC**),
> `entrypoint_path=file:///app/supabase/functions/bulletin-radar-collector/index.ts` (a repo-path form,
> unlike the other functions' `/tmp/user_fn_...` bundles). The on-disk source is **unchanged** — all 9
> deploy-kit pins still match exactly (re-hashed 2026-12-31), and the function directory was last
> touched by commit `d834320` (2026-11-29). So v2 is either a redeploy of identical bytes (Supabase
> bumps the version on every deploy) or an out-of-band/dashboard edit; **this cannot be proven from
> the repo alone**. The owner-run CLI download + byte comparison (§C, `deploy-kit.md §4`) is still the
> only way to close it. Everything below written on 2026-12-31 referring to "v1" describes the disk
> lineage, not the live version. **Radar stays OFF**: no dry run, `RADAR_LIVE` unchanged.

Read-only checks. The collector was **not invoked** (no authenticated dry-run/collect was
sent). `set-cookie: __cf_bm=…` lines trimmed from transcripts below; every other line is verbatim.

## A. On-disk files vs deploy-kit pins — MATCH (all 9)

Recomputed 2026-12-31 with PowerShell `Get-FileHash` in `supabase/functions/bulletin-radar-collector/`;
every hash equals the pinned value in `docs/design/bulletin-radar-deploy-kit.md`:

```text
bundleLayout.test.ts 1186  fff679c220cac69d2403288fc35ae001903c09e286b72efe33c166f08e906dd5
collector.d.mts      1178  5efcbd6fb59f662faf343f02cd00d3f58cb7c0e28f5438f3d035528f7817ec17
collector.mjs       12287  dcc179d25583cf054c85900042d7202a795d2d18f8d24b0c312e2a5639a0913d
core.d.mts          2504  c6cb2f597029c8202ef8076f3ac177faa1f1c72db99a68fad23915ca2255e166
core.mjs           22098  639b4a38573f87b921dca0986bb239c90745c836f84efa85a0e74678576d2431
deployKit.test.ts   1757  be63d916b18c30003f5ab9557dcf87c1f9de6000f31a84e58a23f28154ff5650
index.test.ts      10561  8b31bceab74555de507936313c9a73fad3602fd54b372ca3742d96373c7311ed
index.ts           27572  ef9777a5101978e0524fca12485f1e9ed4363df2ac4f2495dc45a270d8078196
types.ts            5180  763f2ef86cd361727382bcf3c2d15bf0997f2a47251dcb314259b0f3c4b4a5f2
```

No file was added to or changed in the function directory this batch, so the deployed
v1 == disk claim is unbroken from the kit's side. (`deployKit.test.ts` enforces this in CI.)

## B. Gateway probes (re-run 2026-12-31 20:15–20:16 UTC) — gateway still closed

1. POST, no Authorization header:

```text
HTTP/1.1 401 Unauthorized
sb-error-code: UNAUTHORIZED_NO_AUTH_HEADER
access-control-expose-headers: sb-error-code
sb-gateway-version: 1
sb-project-ref: cwbhhcqsrbuoybeaondk
x-sb-edge-region: ap-south-1
x-served-by: supabase-edge-runtime

{"code":"UNAUTHORIZED_NO_AUTH_HEADER","message":"Missing authorization header"}
```

2. POST, `Authorization: Bearer not.a.real.jwt`:

```text
HTTP/1.1 401 Unauthorized
sb-error-code: UNAUTHORIZED_INVALID_JWT_FORMAT

{"code":"UNAUTHORIZED_INVALID_JWT_FORMAT","message":"Invalid JWT"}
```

3. OPTIONS preflight, Origin `https://admincms1.indianexaminfo.com`:

```text
HTTP/1.1 200 OK
Access-Control-Allow-Origin: https://admincms1.indianexaminfo.com
access-control-allow-methods: POST, OPTIONS
access-control-allow-headers: authorization, x-client-info, apikey, content-type
x-deno-execution-id: c510d9e9-2d68-4bf2-8da9-6f55138bd467
x-served-by: supabase-edge-runtime

ok
```

The 401s come from the Supabase gateway (`sb-gateway-version: 1`), before any handler
code — proving the function is registered with JWT enforcement and is live
(the OPTIONS 200 carries a real `x-deno-execution-id`, i.e. the Deno runtime served it).

## C. Owner CLI byte read-back — STILL OPEN; table-state SELECTs now DONE via MCP

The deployed-**bundle** read-back (`supabase functions download` into an empty timestamped folder,
then SHA-256-compare `index.ts`/`collector.mjs`/`core.mjs` against §A) still needs the owner's
machine — no `supabase` CLI here. Exact commands: `docs/design/bulletin-radar-deploy-kit.md` §4
(recompute pins §2, deploy §3, read-back §4, 401 §5, OPTIONS §6, rollback §7). Expected now: **v2**,
ACTIVE, `verify_jwt=true` — not v1.

The **table-state** checks below were completed read-only via MCP on 2026-12-31:
- `radar_settings`: `collection_enabled=false, dry_run=true, kill_switch=false,
  baseline_completed_at=NULL, updated_at=2026-11-29 07:04:07 UTC` `[SQL @2026-12-31]`.
- `radar_sources`: total **20**, `enabled=true` **0** `[SQL @2026-12-31]`.
- `radar_runs`=**0**, `radar_items`=**0**, `radar_page_snapshots`=**0** `[SQL @2026-12-31]`.

So the DB side is confirmed OFF/closed; only the deployed-bundle byte comparison remains.

Honest status: disk-side verification is COMPLETE; the **table-state** checks are now DONE via MCP
(§C — all OFF/zero as expected). Remote verification of the *deployed bundle bytes* is still BLOCKED
on owner CLI access. The probes in B are strong indirect evidence (JWT-enforced gateway, live Deno
runtime) but are not a byte read-back; and the live version is **v2**, which disk alone cannot explain.
