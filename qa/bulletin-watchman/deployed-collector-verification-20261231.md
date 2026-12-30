# Deployed collector verification — 2026-12-31 (batch 21, item 1)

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

## C. BLOCKED — needs the owner's machine (no CLI, no dashboard session here)

These kit steps cannot be run from this workstation (no `supabase` CLI installed; the
browser dashboard has no login session — navigating to the project functions page
redirects to sign-in). They are listed with exact commands in
`docs/design/bulletin-radar-next-live-steps.md` §0:

- `supabase functions list --remote=cwbhhcqsrbuoybeaondk` → confirm v1 / ACTIVE / verify_jwt=true.
- Deployed-bundle read-back: download and byte-compare against section A hashes.
- Table-state SELECTs: `radar_settings` (`collection_enabled=false, dry_run=true,
  kill_switch=false`), `SELECT count(*) FROM radar_sources WHERE enabled;` → expect 0,
  `cron.job` → no collector entry.

Honest status: disk-side verification is COMPLETE; remote verification of the *deployed*
bytes and the *table state* is BLOCKED on owner access. The probes in B are strong
indirect evidence (JWT-enforced gateway, live Deno runtime) but are not a byte read-back.
