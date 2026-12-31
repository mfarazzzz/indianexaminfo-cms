# Bulletin radar collector — owner-run CLI deploy kit

Status: **PREPARATION ONLY. Nothing was deployed from this kit.** The owner must run the CLI on the owner's machine. No MCP deployment or manual transcription is part of this kit.

> **LIVE STATE 2026-12-31**: this kit was written 2026-11-29 when the function was absent and expected
> to land as **v1**. It is now deployed as **v2** (`updated_at` 2026-12-30 20:33 UTC, `verify_jwt=true`,
> ACTIVE) `[MCP list_edge_functions]`. On-disk source still matches all 9 pins below, so v2 is a
> redeploy of the same bytes or an out-of-band edit — the read-back §4 resolves which. Treat every
> "expect v1" in this kit as "expect v2, ACTIVE, verify_jwt=true"; do not re-deploy without the owner's
> approval.

Project: `cwbhhcqsrbuoybeaondk`  
Function: `bulletin-radar-collector`  
CMS origin: `https://admincms1.indianexaminfo.com`

## 1. Approval and preconditions

Do not start unless the owner has separately approved, in exact words:

1. Applying `supabase/proposed/20261129_bulletin_radar_PROPOSAL.sql`.
2. Deploying this collector with the owner-run Supabase CLI.

The proposal must be applied and read back first. It creates no schedule and enables no source. `RADAR_LIVE` remains `false` in this preparation batch. The database defaults remain collection OFF, dry-run ON, kill switch OFF, and every source OFF.

Fresh read-only preparation snapshot, 2026-11-29: the live function list contained `ai-fill` v17, `social-candidate` v6, `social-publish` v6, `admin-set-temp-password` v9, `submit-message` v4, and `revalidate-frontend` v10. `bulletin-radar-collector` was absent.

Expected version:

- Before: **absent**. If it is present, stop and report its version; do not assume v1.
- After the first approved deploy: **v1**, `status=ACTIVE`, `verify_jwt=true`.

## 2. Frozen on-disk files

Run from PowerShell. These are the exact bytes prepared on 2026-11-29. The runtime dependency closure is `index.ts`, `collector.mjs`, and `core.mjs`; the other files are pinned for repository/type/test integrity and are not runtime dependencies.

| file | bytes | SHA-256 |
|---|---:|---|
| `bundleLayout.test.ts` | 1186 | `fff679c220cac69d2403288fc35ae001903c09e286b72efe33c166f08e906dd5` |
| `collector.d.mts` | 1178 | `5efcbd6fb59f662faf343f02cd00d3f58cb7c0e28f5438f3d035528f7817ec17` |
| `collector.mjs` | 12287 | `dcc179d25583cf054c85900042d7202a795d2d18f8d24b0c312e2a5639a0913d` |
| `core.d.mts` | 2504 | `c6cb2f597029c8202ef8076f3ac177faa1f1c72db99a68fad23915ca2255e166` |
| `core.mjs` | 22098 | `639b4a38573f87b921dca0986bb239c90745c836f84efa85a0e74678576d2431` |
| `deployKit.test.ts` | 1757 | `be63d916b18c30003f5ab9557dcf87c1f9de6000f31a84e58a23f28154ff5650` |
| `index.test.ts` | 10561 | `8b31bceab74555de507936313c9a73fad3602fd54b372ca3742d96373c7311ed` |
| `index.ts` | 27572 | `ef9777a5101978e0524fca12485f1e9ed4363df2ac4f2495dc45a270d8078196` |
| `types.ts` | 5180 | `763f2ef86cd361727382bcf3c2d15bf0997f2a47251dcb314259b0f3c4b4a5f2` |

Recompute before deploy:

```powershell
Set-Location D:\GitHub\indianexaminfo-cms
Get-ChildItem .\supabase\functions\bulletin-radar-collector -File |
  Sort-Object Name |
  ForEach-Object {
    $hash = Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256
    [pscustomobject]@{ File=$_.Name; Bytes=$_.Length; SHA256=$hash.Hash.ToLowerInvariant() }
  } | Format-Table -AutoSize
```

Every row must match. The repository test `deployKit.test.ts` fails if a collector file is added, removed, or changed without updating the table.

## 3. Exact owner-run deploy command

Record the CLI version and the before-state:

```powershell
Set-Location D:\GitHub\indianexaminfo-cms
supabase --version
supabase functions list --remote=cwbhhcqsrbuoybeaondk
```

If `bulletin-radar-collector` is absent, run exactly:

```powershell
supabase functions deploy bulletin-radar-collector --remote=cwbhhcqsrbuoybeaondk --use-api
```

The CLI may ask for confirmation. Check that its target is exactly `cwbhhcqsrbuoybeaondk`; only then answer yes. The command intentionally uses the JWT-verification default. Do not add an option that disables JWT verification, and do not deploy or delete any other function.

## 4. Read back version, JWT setting, and bytes

Read the list again:

```powershell
supabase functions list --remote=cwbhhcqsrbuoybeaondk
```

In the Supabase dashboard, open **Edge Functions → bulletin-radar-collector** and record the version and JWT setting. Expected: version **1**, ACTIVE, `verify_jwt=true`. If any value differs, stop and roll back.

Download into a new timestamped folder so the repository source cannot be overwritten:

```powershell
$stamp = Get-Date -Format "yyyyMMdd-HHmmss"
$readbackRoot = "D:\radar-readback-$stamp"
New-Item -ItemType Directory -Path $readbackRoot | Out-Null
Push-Location $readbackRoot
try {
  supabase functions download bulletin-radar-collector --remote=cwbhhcqsrbuoybeaondk --use-api
  if ($LASTEXITCODE -ne 0) { throw "Read-back download failed." }
} finally {
  Pop-Location
}

$local = "D:\GitHub\indianexaminfo-cms\supabase\functions\bulletin-radar-collector"
$deployed = Join-Path $readbackRoot "supabase\functions\bulletin-radar-collector"
$runtimeFiles = @("index.ts", "collector.mjs", "core.mjs")
$comparison = foreach ($name in $runtimeFiles) {
  $remoteFile = Join-Path $deployed $name
  if (-not (Test-Path -LiteralPath $remoteFile)) { throw "Read-back is missing $name." }
  $localHash = (Get-FileHash -LiteralPath (Join-Path $local $name) -Algorithm SHA256).Hash
  $remoteHash = (Get-FileHash -LiteralPath $remoteFile -Algorithm SHA256).Hash
  [pscustomobject]@{ File=$name; Local=$localHash; ReadBack=$remoteHash; Exact=($localHash -eq $remoteHash) }
}
$comparison | Format-Table -AutoSize
if ($comparison.Exact -contains $false) { throw "Deployed bytes differ from disk. Roll back now." }
```

All three `Exact` values must be `True`. If the download exposes another runtime source file, compare it to the frozen table too; an unexplained extra runtime file is a stop condition. A mismatch is not “close enough.”

## 5. Unauthenticated 401 probe

This probe sends no token, key, or owner session:

```powershell
curl.exe --silent --show-error --include --request POST "https://cwbhhcqsrbuoybeaondk.supabase.co/functions/v1/bulletin-radar-collector" --header "Content-Type: application/json" --data '{"action":"dry-run"}'
```

Expected: HTTP **401** before the handler runs. Record the real status and body.

## 6. CMS-origin preflight probe

```powershell
curl.exe --silent --show-error --include --request OPTIONS "https://cwbhhcqsrbuoybeaondk.supabase.co/functions/v1/bulletin-radar-collector" --header "Origin: https://admincms1.indianexaminfo.com" --header "Access-Control-Request-Method: POST" --header "Access-Control-Request-Headers: authorization,x-client-info,apikey,content-type"
```

Expected: HTTP **200**, `Access-Control-Allow-Origin: https://admincms1.indianexaminfo.com`, methods including `POST, OPTIONS`, and the requested headers allowed. Record the real output.

## 7. Rollback

The prepared before-state was “function absent,” so the exact rollback is:

```powershell
supabase functions delete bulletin-radar-collector --remote=cwbhhcqsrbuoybeaondk
supabase functions list --remote=cwbhhcqsrbuoybeaondk
```

Confirm the function is absent. This removes the endpoint only; it does not remove radar tables or any future schedule. Set the CMS kill switch ON, collection OFF, and dry-run ON as the first data-side stop. Disable the specific approved schedule separately if one exists.

If a deploy became live but failed any version, JWT, byte, 401, or preflight check, roll back immediately and report the version, failed check, and exact UTC interval during which the bad version was reachable. Do not hide a briefly live bad version and do not continue to a dry run.
