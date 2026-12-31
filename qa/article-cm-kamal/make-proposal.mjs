/** make-proposal.mjs — builds the guarded, idempotent data-migration proposal
 *  (supabase/proposed/20261231_article_up_cm_kamal.sql) and the forced-abort
 *  proof script (supabase/proposed/20261231_article_up_cm_kamal.abort-proof.sql)
 *  from the certified package fields.json. Literal escaping is done here so the
 *  Hindi content survives byte-exact. */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(fileURLToPath(import.meta.url)).replace(/[\\/]qa[\\/]+article-cm-kamal$/, "");
const pkg = JSON.parse(readFileSync(join(ROOT, "docs/content-drafts/up-cm-kamal-yojana/fields.json"), "utf8"));
const v = pkg.values;

const q = (s) => `'${String(s).replace(/'/g, "''")}'`;
const jsonb = (x) => `(${q(JSON.stringify(x))}::jsonb)`;
const arr = (xs) => (xs.length ? `array[${xs.map(q).join(",")}]::text[]` : `'{}'::text[]`);

const proposal = `-- 20261231_article_up_cm_kamal.sql
-- ONE-TABLE, ONE-ROW data migration: insert the UP CM-KAMAL Yojana article into
-- blog_posts. A single atomic DO block: the INSERT and its guards live in the
-- SAME transaction — if any guard fires, the whole block rolls back and NOTHING
-- persists. Idempotent: a re-run finds the slug present, inserts 0 rows, and the
-- guards pass without changing anything. No DDL, no other table touched.
-- Owner approval (2026-12-31): inserts and publishes exactly ONE article row,
-- after live preflight counts + forced-abort proof; no other row/table/setting/
-- function may change.
DO $$
DECLARE
  n_before bigint;
  n_after  bigint;
  n_slug   bigint;
BEGIN
  SELECT count(*) INTO n_before FROM public.blog_posts;

  INSERT INTO public.blog_posts (
    slug, title, excerpt, content, section, post_type, author_id,
    featured_image, featured_image_caption, reading_time, word_count,
    tags, related_exam_slugs, table_of_contents, faqs,
    seo_title, seo_description, canonical_url,
    status, is_featured, is_breaking, is_pinned,
    published_at, updated_at
  )
  SELECT
    ${q(v.slug)}, ${q(v.title)}, ${q(v.excerpt)}, ${q(v.content)},
    '${v.section}'::blog_section, '${v.post_type}'::post_type,
    '${v.author_id}'::uuid,
    NULL, NULL,
    ${v.reading_time}, ${v.word_count},
    ${arr(v.tags)}, ${arr(v.related_exam_slugs)},
    ${jsonb(v.table_of_contents)}, ${jsonb(v.faqs)},
    ${q(v.seo_title)}, ${q(v.seo_description)}, NULL,
    'published'::post_status, false, false, false,
    now(), now()
  WHERE NOT EXISTS (SELECT 1 FROM public.blog_posts WHERE slug = ${q(v.slug)});

  SELECT count(*) INTO n_after FROM public.blog_posts;
  SELECT count(*) INTO n_slug  FROM public.blog_posts WHERE slug = ${q(v.slug)};

  IF n_slug <> 1 THEN
    RAISE EXCEPTION 'guard failed: expected exactly 1 row with slug ${v.slug}, found %', n_slug;
  END IF;
  IF n_after NOT IN (n_before, n_before + 1) THEN
    RAISE EXCEPTION 'guard failed: blog_posts count moved from % to % (only +1 or 0 allowed)', n_before, n_after;
  END IF;
END $$;

-- Read-back (expect exactly one row, published, career-guidance/up-cm-kamal-yojana):
SELECT id, slug, section, status, author_id, published_at, updated_at
  FROM public.blog_posts WHERE slug = ${q(v.slug)};
`;

const abortProof = `-- 20261231_article_up_cm_kamal.abort-proof.sql
-- FORCED-ABORT PROOF (run BEFORE the real migration): performs the same INSERT
-- inside a transaction that ALWAYS aborts, then shows the table count is
-- unchanged. Nothing can persist: the RAISE EXCEPTION forces a rollback.
BEGIN;

SELECT count(*)::bigint AS blog_posts_before FROM public.blog_posts;

INSERT INTO public.blog_posts (
  slug, title, excerpt, content, section, post_type, author_id,
  reading_time, word_count, tags, related_exam_slugs,
  table_of_contents, faqs, seo_title, seo_description,
  status, published_at, updated_at
)
SELECT
  ${q(v.slug)}, ${q(v.title)}, ${q(v.excerpt)}, ${q(v.content)},
  '${v.section}'::blog_section, '${v.post_type}'::post_type,
  '${v.author_id}'::uuid,
  ${v.reading_time}, ${v.word_count},
  ${arr(v.tags)}, ${arr(v.related_exam_slugs)},
  ${jsonb(v.table_of_contents)}, ${jsonb(v.faqs)},
  ${q(v.seo_title)}, ${q(v.seo_description)},
  'published'::post_status, now(), now()
WHERE NOT EXISTS (SELECT 1 FROM public.blog_posts WHERE slug = ${q(v.slug)});

DO $$ BEGIN
  RAISE EXCEPTION 'forced-abort proof: rolling this transaction back on purpose';
END $$;

ROLLBACK;

-- After the abort (ROLLBACK ran), this must show the SAME count as
-- blog_posts_before above, and 0 slug rows:
SELECT count(*)::bigint AS blog_posts_after_abort FROM public.blog_posts;
SELECT count(*)::bigint AS slug_rows_after_abort FROM public.blog_posts WHERE slug = ${q(v.slug)};
`;

const outDir = join(ROOT, "supabase/proposed");
writeFileSync(join(outDir, "20261231_article_up_cm_kamal.sql"), proposal);
writeFileSync(join(outDir, "20261231_article_up_cm_kamal.abort-proof.sql"), abortProof);
console.log("wrote supabase/proposed/20261231_article_up_cm_kamal.sql (" + proposal.length + " chars)");
console.log("wrote supabase/proposed/20261231_article_up_cm_kamal.abort-proof.sql (" + abortProof.length + " chars)");
