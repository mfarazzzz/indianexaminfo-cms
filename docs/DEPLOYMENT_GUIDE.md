# Deployment Guide

> How to deploy IndianExamInfo CMS across all environments.

---

## 1. Environments

| Environment | URL | Purpose |
|------------|-----|---------|
| Development | `localhost:5173` | Local development with HMR |
| Staging | `staging-cms.indianexaminfo.com` | Pre-production testing |
| Production | `admincms.indianexaminfo.com` | Live editorial system. **Measured 2027-01-01:** this is the name that resolves (93.127.173.21, 88.222.243.66) and serves the current build; the `admincms1.…` name used throughout this repo's older docs does **not** resolve — see "Which host is canonical" below. |

---

## 1b. Production deployment — how it actually works

The CMS is a **Hostinger "Web App" connected to GitHub**. Deploys are automatic;
there is no manual build/upload in normal operation.

1. Push to `main` on GitHub.
2. Hostinger detects the push, clones the repo and **builds on the Hostinger
   server** (Vite → `dist/`), then serves it.
3. Track or re-run it on **Hostinger → Web Apps → your app → Deployments**, which
   has a **Redeploy** button.
4. **A failed build leaves the previous successful build live** — a bad push does
   not take the live admin (`admincms.indianexaminfo.com`) down; it just does not go *current*.

**Node version and the exact build command Hostinger uses: `TODO`** — to be
filled in from the owner's Hostinger screenshot. The `serve` / PM2 / Nginx /
`rsync` procedure and `deploy-cms.sh` in section 4 are **legacy, not what runs**.

### Which host is canonical — OWNER DECISION NEEDED

The repo has always named `admincms1.indianexaminfo.com`: `src/config/site.ts` `SITE.cmsUrl`, the
allow-list examples in `supabase/functions/ai-fill/index.ts` and `revalidate-frontend/index.ts`, and
the sample nginx `server_name` in section 4. Measured 2027-01-01, that host is **gone at the DNS
level** — `Resolve-DnsName admincms1.indianexaminfo.com -Server 8.8.8.8 -Type A` → *DNS name does not
exist*, while `admincms.indianexaminfo.com` answers and serves `<meta name="build" content="7da9fc3…>`.

The consequence is not cosmetic. The Edge Functions read their CORS allow-list from the
`ALLOWED_ORIGINS` secret and **fail closed**, measured 2027-01-01 with an unauthenticated
`OPTIONS` preflight against `functions/v1/ai-fill`:

| `Origin` sent | Result |
|---|---|
| `https://admincms1.indianexaminfo.com` | 200 + `Access-Control-Allow-Origin` (but nobody can browser from a host with no DNS) |
| `https://admincms.indianexaminfo.com` | **403, no `Access-Control-Allow-Origin`** |
| `http://localhost:5177` | 200 + `Access-Control-Allow-Origin` |

So AI Fill (and, by the same allow-list rule, `social-publish` and `revalidate-frontend`) is blocked
by the browser for anyone using the live admin. Two ways out, owner's choice — **either** add
`https://admincms.indianexaminfo.com` to `ALLOWED_ORIGINS` on the three functions (dashboard → Edge
Functions → secrets, or `supabase secrets set`; no schema change, no migration), **or** restore the
`admincms1` DNS record and serve the admin from it. Until one is done, do not rewrite
`SITE.cmsUrl` to match reality: it is unused in `src/` (grep `SITE.cmsUrl` → definition only), so it
would change nothing except the docs' claim about which host is authoritative.

### Verify what is live (no login, view-source)

The build injects a stamp into the served HTML head (`vite.config.ts` →
`build-stamp` plugin):

```html
<meta name="build" content="<sha> <clean|dirty> <iso time>" />
```

- Open `view-source:https://admincms.indianexaminfo.com` (the resolving host, see above) and search `name="build"`.
  From PowerShell: `curl.exe -s https://admincms.indianexaminfo.com/ | Select-String 'name="build"'`.
- The `sha` is the commit Hostinger built; if it is not what you expect, the
  deploy is not current — check the Deployments page for a failed build.
- `dirty` = uncommitted changes at build time; the build log also prints the
  offending `git status --porcelain` file list.

### Environment variables (set in Hostinger, not committed)

Vite bakes these into the bundle at build time. Names only:

```
VITE_SUPABASE_URL
VITE_SUPABASE_ANON_KEY
VITE_FRONTEND_URL
```

---

## 2. Development Setup

### Prerequisites
- Node.js 20+ (LTS)
- npm 9+
- Supabase project (free tier for dev)

### Steps

```bash
# 1. Clone and install
git clone <repo-url>
cd indianexaminfo-cms
npm ci

# 2. Configure environment
cp .env.example .env
# Edit .env:
#   VITE_SUPABASE_URL=https://your-project.supabase.co
#   VITE_SUPABASE_ANON_KEY=your-anon-key

# 3. Start dev server
npm run dev
# → http://localhost:5173
```

### Development Database

Use a separate Supabase project for development. Apply migrations from the `seeds/` directory for test data.

---

## 3. Build Process

```bash
# Full production build (TypeScript compile + Vite bundle)
npm run build

# Output: dist/
#   ├── index.html
#   └── assets/
#       ├── index-[hash].js
#       ├── index-[hash].css
#       └── [chunk]-[hash].js (code-split chunks)
```

The build process:
1. TypeScript compilation (`tsc`) — fails on type errors
2. Vite production bundling — tree-shaking, minification, code-splitting
3. Output to `dist/` directory

### Build Verification

```bash
# Preview production build locally
npm run preview
# → http://localhost:4173
```

---

## 4. Production Deployment (OBSOLETE — never run any of this)

> **Not the live mechanism, and not a procedure anymore.** The real deploy is the Hostinger
> GitHub auto-deploy in section 1b: push to `main`, the host builds, the build log is the log.
>
> The self-managed VPS path this section used to document — global `pm2` + `serve`, `rsync` of
> `dist/`, an `ecosystem.config.js` process, an Nginx site, and the `deploy-cms.sh` helper —
> **does not exist on the live host**. `deploy-cms.sh` has since been deleted from the repo, and
> `ecosystem.config.js` remains only as a stub marked obsolete. The command blocks are removed
> deliberately: a copy-pasteable `pm2 restart` in a document invites someone to run it against a
> server that has no pm2, and to believe a deploy succeeded because the command printed nothing.

### 4.1 What the old server needed (history)

Ubuntu 22.04, Node 20+, Nginx with SSL, and a process manager for the `serve` static handler.
None of these are operator-managed any more; the hosting platform owns them.

### 4.2 What the old sequence was (history, not instructions)

Build locally or in CI, `rsync` the `dist/` into `/var/www/indianexaminfo-cms/`, then start or
reload it under pm2 and roll back with `mv dist dist-previous`. Stopped being true when the host
took over building. To ship a change today: **push to `main`** (section 1b).

### 4.4 Nginx Configuration

```nginx
server {
    listen 80;
    server_name admincms1.indianexaminfo.com;
    root /var/www/indianexaminfo-cms/dist;
    index index.html;

    # SPA fallback
    location / {
        try_files $uri $uri/ /index.html;
    }

    # Cache static assets (1 year, immutable hashes)
    location /assets/ {
        expires 1y;
        add_header Cache-Control "public, immutable";
    }

    # Security headers
    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;
}
```

For HTTPS, add SSL configuration with certbot/Let's Encrypt.

---

## 5. Environment Variables (Production)

The production `.env` is baked into the build at compile time (Vite replaces `import.meta.env.*` at build):

| Variable | Production Value |
|----------|-----------------|
| `VITE_SUPABASE_URL` | `https://your-prod-project.supabase.co` |
| `VITE_SUPABASE_ANON_KEY` | Production anon key |
| `VITE_FRONTEND_URL` | `https://indianexaminfo.com` |
| `VITE_ENABLE_HTML_BLOCK` | `false` (or omit) |

**Important:** Since this is an SPA, environment variables are embedded in the JavaScript bundle. The `ANON_KEY` is safe to expose (RLS enforces access). Never embed service keys.

---

## 6. Database Migrations

### Applying Migrations

Migrations are managed via the Supabase dashboard or CLI:

```bash
# Using Supabase CLI
supabase db push  # Apply all pending migrations

# Or via dashboard:
# Supabase Dashboard → SQL Editor → paste migration SQL
```

### Migration Principles

1. One concern per migration
2. Always use `IF NOT EXISTS` / `ON CONFLICT DO NOTHING`
3. Never drop columns without a deprecation migration first
4. Test on a Supabase branch before production
5. Keep a rollback script for every migration

---

## 7. Backup Strategy

### Database Backups

Supabase provides automatic daily backups (Pro plan). For additional safety:

```bash
# Manual backup via pg_dump (requires direct DB connection)
pg_dump postgresql://postgres:[password]@db.[ref].supabase.co:5432/postgres \
  --format=custom --file=backup-$(date +%Y%m%d).dump
```

### Storage Backups

Supabase Storage files can be synced to S3/GCS:
```bash
# Use Supabase CLI or custom script to list and download all media files
```

### Code Backups

- Git repository with remote origin
- GitHub/GitLab automatic backup

---

## 8. Rollback Procedure

### Code Rollback

Rollback is a revert plus a push — the host rebuilds, and that rebuild IS the rollback. There is
no `dist/` on a server to swap and no process to restart.

```bash
git revert <sha>        # or git revert <oldest>..<newest> for a range
git push origin main    # the host builds and serves it
```

Then confirm it landed, from outside, with no login:

```powershell
Invoke-WebRequest https://admincms.indianexaminfo.com/ -UseBasicParsing | Select-Object -ExpandProperty Content | Select-String -Pattern 'name="build" content="([^"]+)"'
```

The sha in that tag must be the reverted commit. If it is not, the host build did not run or
failed — read its log in the hosting panel. (§4 keeps the retired VPS sequence as history only; it
has no commands to run.)

### Database Rollback

```sql
-- Reverse the last migration (specific to each migration)
-- Example: DROP the newly added column
ALTER TABLE entity DROP COLUMN IF EXISTS new_column;
```

For critical rollbacks, restore from Supabase point-in-time recovery (Pro plan).

---

## 9. CI/CD Pipeline

### GitHub Actions (`.github/workflows/ci.yml`)

```yaml
name: CI
on: [push, pull_request]

jobs:
  ci:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: "20", cache: "npm" }
      - run: npm ci
      - run: npm run lint
      - run: npm run typecheck
      - run: npm run test:coverage
      - run: npm run build
```

All 4 quality gates must pass before merge:
1. **Lint** — ESLint
2. **Typecheck** — TypeScript
3. **Tests** — Vitest with coverage
4. **Build** — Production build succeeds

> **Note:** CI is a quality gate only. Its `dist/` is built with *placeholder*
> Supabase env and is **never** deployed — production builds happen on Hostinger
> (section 1b), which does **not** use `npm ci`.

---

## 10. Release Checklist

### Pre-Deployment

- [ ] All CI checks pass on the release branch
- [ ] Manual smoke test on staging
- [ ] Database migrations applied to staging and verified
- [ ] Environment variables confirmed for production
- [ ] No breaking changes to Supabase schema
- [ ] Backup current production database

### Deployment

There is nothing to build or upload by hand — see §1b. The deployment steps ARE the push.

- [ ] Push the intended commits to `main`
- [ ] Confirm the host build ran and succeeded (hosting panel → the site's build log)
- [ ] Confirm the admin build stamp matches the pushed sha (`<meta name="build">` in the served HTML)
- [ ] Confirm the frontend build stamp likewise, if both repos were pushed

### Post-Deployment

- [ ] Verify login works
- [ ] Verify entity creation works
- [ ] Verify AI features work (if API key configured)
- [ ] Verify media upload works
- [ ] Check the Supabase logs (API / database / edge functions) for errors — the CMS is a static
      bundle and the frontend process is host-managed, so there are no `pm2 logs` to read
- [ ] Verify revalidation is triggering (if frontend configured)
- [ ] Monitor for 30 minutes

---

## 11. Monitoring

### What to monitor on this platform

| Signal | Where it comes from |
|--------|--------------------|
| Deployed version | `<meta name="build" content="<sha> <sync> <iso>">` in the served HTML of each app |
| Build success/failure | Hostinger hosting panel → the site's build log |
| Availability | An external check on the CMS URL and the frontend URL (200, not 5xx) |
| Database health and slow queries | Supabase dashboard → Database → Query Performance / Health |
| API and edge-function errors | Supabase dashboard → Logs |
| Host resource usage | Hostinger panel (CPU/RAM/disk for the site) |

There is no PM2 process, no `/var/log/pm2/*` and no restart counter on either app: the live
mechanism is §1b. The old VPS log paths and `pm2 status|monit|logs` commands belong to §4 and are
listed there as legacy reference only.
