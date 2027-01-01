/**
 * make-proposal.mjs — generates the two proposed SQL files for the Jharkhand
 * Forest Guard content update FROM the draft package, so the SQL can never drift
 * from the reviewed HTML (standing rule: no hand-transcribed production content).
 *
 * Run:  node qa/jharkhand-forest-guard/make-proposal.mjs
 * Writes:
 *   supabase/proposed/20270101_vacancy_jharkhand_forest_guard.abort-proof.sql
 *   supabase/proposed/20270101_vacancy_jharkhand_forest_guard.sql
 *
 * The payload is an UPDATE of ONE row of public.sarkari_naukri. It writes only
 * prose/SEO columns: no date column, no application/official link, no
 * verified_at, no vacancy_count, no workflow_status, no recruitment_type.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const cmsRoot = resolve(here, '..', '..');
const draftDir = join(cmsRoot, 'docs', 'content-drafts', 'jharkhand-forest-guard-2026');
const outDir = join(cmsRoot, 'supabase', 'proposed');

const html = readFileSync(join(draftDir, 'details-body.html'), 'utf8').trim();
const f = JSON.parse(readFileSync(join(draftDir, 'fields.json'), 'utf8'));

const q = (s) => `'${String(s).replace(/'/g, "''")}'`;
const textArray = (list) => `array[${list.map(q).join(', ')}]::text[]`;

const SLUG = f.slug;
const TABLE = 'public.sarkari_naukri';

const sets = [
  `    title = ${q(f.title)}`,
  `    title_hindi = ${q(f.title_hindi)}`,
  `    organization = ${q(f.organization)}`,
  `    organization_hindi = ${q(f.organization_hindi)}`,
  `    department = ${q(f.department)}`,
  `    state = ${q(f.state)}`,
  `    eligibility = ${q(f.eligibility)}`,
  `    age_limit = ${q(f.age_limit)}`,
  `    pay_scale = ${q(f.pay_scale)}`,
  `    description = ${q(html)}`,
  `    tags = ${textArray(f.tags)}`,
  `    search_keywords = ${textArray(f.search_keywords)}`,
  `    seo_title = ${q(f.seo_title)}`,
  `    seo_description = ${q(f.seo_description)}`,
].join(',\n');

const header = (what) => `-- ${what}
-- VACANCY CONTENT UPDATE — jharkhand-forest-guard-2026 (sarkari_naukri, ONE row, data only)
-- Status: DRAFT — NOT approved, NOT applied. Per docs/PROJECT_CONTEXT.md §C rule 3 this
-- runs ONLY after the owner's exact publish words are recorded in the migration header.
--
-- WHAT IT CHANGES: title/title_hindi, organization(+hindi), department, state
-- (all-india -> jharkhand, so the row appears on the Jharkhand state page), eligibility,
-- age_limit, pay_scale, description (the full Hindi guide), tags, search_keywords,
-- seo_title, seo_description.
-- WHAT IT NEVER TOUCHES: any *_date column, application_url, official_notification_url,
-- verified_at, vacancy_count, workflow_status, recruitment_type, slug. The row therefore
-- keeps rendering "Dates Awaited" + the unverified notice, and JobPosting JSON-LD stays
-- absent until the notification is actually out (lib/seo/structured-data.ts gates on
-- verified_at + dates + official link).
--
-- SOURCE OF TRUTH: docs/content-drafts/${'jharkhand-forest-guard-2026'}/ (details-body.html
-- + fields.json). Regenerate this file with: node qa/jharkhand-forest-guard/make-proposal.mjs
-- Pre-publish validator must be green first: node qa/jharkhand-forest-guard/check.mjs
`;

const preflight = `-- ------------------------------------------------------------- PRE-FLIGHT (read only)
--   select count(*) from ${TABLE};                                   -- 361
--   select count(*) from ${TABLE} where slug = '${SLUG}';            -- 1
--   select title, state, organization, verified_at, notification_date,
--          application_url, length(coalesce(description,'')) as desc_len
--     from ${TABLE} where slug = '${SLUG}';                          -- verified_at NULL, dates NULL
--   select count(*) from ${TABLE} where workflow_status = 'published'; -- 361
`;

const guards = `  -- The row must exist exactly once and be the published vacancy we think it is.
  IF n_target <> 1 THEN
    RAISE EXCEPTION 'target row missing or duplicated: slug %  rows %', '${SLUG}', n_target;
  END IF;
  IF n_updated <> 1 THEN
    RAISE EXCEPTION 'expected to update exactly 1 row, updated %', n_updated;
  END IF;
  IF n_total <> n_before THEN
    RAISE EXCEPTION 'row count changed (% -> %) — this must be an UPDATE, never an INSERT', n_before, n_total;
  END IF;
  -- Guard the columns this migration is forbidden to move.
  SELECT count(*) INTO n_still_clean FROM ${TABLE}
   WHERE slug = '${SLUG}'
     AND verified_at IS NULL
     AND notification_date IS NULL
     AND application_start_date IS NULL
     AND application_end_date IS NULL
     AND application_url IS NULL
     AND official_notification_url IS NULL
     AND workflow_status = 'published';
  IF n_still_clean <> 1 THEN
    RAISE EXCEPTION 'forbidden column moved on % — aborting', '${SLUG}';
  END IF;`;

const body = `DO $$
DECLARE
  n_before      bigint;
  n_total       bigint;
  n_target      bigint;
  n_updated     integer;
  n_still_clean bigint;
BEGIN
  SELECT count(*) INTO n_before FROM ${TABLE};
  SELECT count(*) INTO n_target  FROM ${TABLE} WHERE slug = '${SLUG}';
  IF n_target <> 1 THEN
    RAISE EXCEPTION 'target row missing or duplicated: slug %  rows %', '${SLUG}', n_target;
  END IF;

  UPDATE ${TABLE} SET
${sets}
  WHERE slug = '${SLUG}';
  GET DIAGNOSTICS n_updated = ROW_COUNT;

  SELECT count(*) INTO n_total FROM ${TABLE};
${guards}

  RAISE NOTICE 'jharkhand-forest-guard-2026 content updated: rows=%  table_total=%', n_updated, n_total;
END $$;`;

const abortFile = `${header('20270101_vacancy_jharkhand_forest_guard.abort-proof.sql')}
-- FORCED-ABORT PROOF (run BEFORE the real migration): performs the same UPDATE inside
-- a transaction that ALWAYS aborts, then re-reads the row. Nothing can persist: the
-- RAISE EXCEPTION forces a rollback. After this runs, the title/description must still
-- show the OLD values.
BEGIN;

${preflight}
SELECT title AS before_title, length(coalesce(description,'')) AS before_desc_len
  FROM ${TABLE} WHERE slug = '${SLUG}';

${body}

RAISE EXCEPTION 'forced-abort proof: rolling this transaction back on purpose';

ROLLBACK;

-- After the abort these must be IDENTICAL to the before_* values above:
SELECT title AS after_rollback_title, length(coalesce(description,'')) AS after_rollback_desc_len,
       state AS after_rollback_state, verified_at AS after_rollback_verified_at
  FROM ${TABLE} WHERE slug = '${SLUG}';
`;

const mainFile = `${header('20270101_vacancy_jharkhand_forest_guard.sql')}
-- ONE TABLE, ONE ROW, data only — no DDL, no other table touched. Idempotent in effect
-- (re-running writes the same values), atomic by construction (the DO block rolls back
-- entirely if any guard fires).
${preflight}
${body}

-- ----------------------------------------------------------------------- READ-BACK
SELECT slug, title, title_hindi, organization, state, category,
       length(description) AS description_len,
       array_length(tags, 1) AS tags, array_length(search_keywords, 1) AS keywords,
       seo_title, length(seo_description) AS seo_description_len,
       workflow_status, verified_at, notification_date, application_url, updated_at
  FROM ${TABLE} WHERE slug = '${SLUG}';

-- Row count must be unchanged (361) and nothing may have become verified:
SELECT count(*)::bigint AS total_rows FROM ${TABLE};
SELECT count(*)::bigint AS verified_rows FROM ${TABLE} WHERE verified_at IS NOT NULL;
`;

writeFileSync(join(outDir, '20270101_vacancy_jharkhand_forest_guard.abort-proof.sql'), abortFile, 'utf8');
writeFileSync(join(outDir, '20270101_vacancy_jharkhand_forest_guard.sql'), mainFile, 'utf8');
process.stdout.write(
  `wrote supabase/proposed/20270101_vacancy_jharkhand_forest_guard.abort-proof.sql (${abortFile.length} chars)\n` +
  `wrote supabase/proposed/20270101_vacancy_jharkhand_forest_guard.sql (${mainFile.length} chars)\n` +
  `description_html_chars=${html.length} (code points ${Array.from(html).length})\n`,
);
