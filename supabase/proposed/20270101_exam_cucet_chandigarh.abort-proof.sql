-- 20270101_exam_cucet_chandigarh.abort-proof.sql
-- FORCED-ABORT PROOF (run BEFORE the real migration): performs the same two
-- INSERTs inside a transaction that ALWAYS aborts, then shows both table
-- counts are unchanged. Nothing can persist: the RAISE EXCEPTION forces a
-- rollback. Body identical to 20270101_exam_cucet_chandigarh.sql except the
-- guards are replaced by one deliberate RAISE EXCEPTION and an explicit
-- ROLLBACK.
BEGIN;

SELECT count(*)::bigint AS exams_before FROM public.exams;
SELECT count(*)::bigint AS editions_before FROM public.exam_editions;

INSERT INTO public.exams (
  slug, name, short_name, pillar, category_id, entity_type,
  conducting_body, official_website, admission_to, region,
  cycle_frequency, selection_model, selection_process,
  tags, search_keywords, faqs, seo_title, seo_description,
  is_published, workflow_status, content_source, is_featured, is_verified,
  created_at, updated_at
)
SELECT
  'cucet-chandigarh',
  'Chandigarh University Common Entrance Test (CUCET) 2027',
  'CUCET',
  'entrance-exam'::pillar_type,
  'd053d44d-ccb9-4724-957f-846679ca9739'::uuid,
  'exam'::entity_type,
  'Chandigarh University',
  'https://cucet.cuchd.in',
  'UG, PG, Integrated & Doctoral programmes at Chandigarh University, Mohali',
  'all-india',
  'annual',
  'written-exam'::selection_model,
  ARRAY['CUCET 2027 online test (120 minutes, self-selected slot)','Document verification and scholarship slab confirmation','Pay 30% of applicable fee within 15 days of result to lock the seat'],
  array['cucet','chandigarh-university','cu-mohali','punjab','entrance-scholarship']::text[],
  array['cucet 2027','chandigarh university admission','cu entrance exam','cucet registration','chandigarh university fees 2027']::text[],
  '[{"question":"What is CUCET 2027 and who must take it?","answer":"Abbreviated copy for the abort proof; the real migration file carries the full 8 FAQs."}]'::jsonb,
  'CUCET 2027 — Chandigarh University Admission, Fees & Scholarships | IndianExamInfo',
  'CUCET 2027 (Chandigarh University): registration, 120-min online exam pattern, Phase I & II windows, programme fees, hostel costs and up to 100% merit scholarships.',
  true, 'published'::exam_workflow_status, 'manual', false, false,
  now(), now()
WHERE NOT EXISTS (SELECT 1 FROM public.exams WHERE slug = 'cucet-chandigarh');

INSERT INTO public.exam_editions (
  exam_id, year, session, edition_label, is_current, status,
  has_notification, has_application, has_admit_card, has_syllabus,
  has_answer_key, has_result, has_cutoff, has_counselling,
  application_fee, eligibility, important_dates, content_modules, faqs,
  started_at, created_at, updated_at
)
SELECT
  e.id, 2027, 'main', '2027', true, 'registration-open'::edition_status,
  true, true, false, true,
  false, false, false, false,
  '{"general": 1000}'::jsonb,
  '{"qualification": "Class 12 or equivalent (abbreviated copy; the real file carries the full text).", "nationality": "Indian and international applicants.", "age": "Programme-specific."}'::jsonb,
  '[{"date":"2026-10-01","type":"application_start","label":"Phase I window opens (Oct 2026 - May 2027)","state":"expected","isUrgent":false,"verified":false,"stage_label":""}]'::jsonb,
  '{"_config":{"modes":{"overview":"manual"},"moduleOrder":["overview"],"enabledModules":["overview"],"syncTimestamps":{}},"overview":{"summary":"Abbreviated copy — proves the jsonb column accepts the real payload shape.","body":"<p>Abort-proof stub.</p>"}}'::jsonb,
  '[]'::jsonb,
  now(), now(), now()
FROM public.exams e
WHERE e.slug = 'cucet-chandigarh'
  AND NOT EXISTS (SELECT 1 FROM public.exam_editions ed WHERE ed.exam_id = e.id AND ed.year = 2027);

DO $$ BEGIN
  RAISE EXCEPTION 'forced-abort proof: rolling this transaction back on purpose';
END $$;

ROLLBACK;

-- After the abort (ROLLBACK ran), these must show the SAME counts as
-- exams_before / editions_before above, and 0 slug rows:
SELECT count(*)::bigint AS exams_after_abort FROM public.exams;
SELECT count(*)::bigint AS editions_after_abort FROM public.exam_editions;
SELECT count(*)::bigint AS slug_rows_after_abort FROM public.exams WHERE slug = 'cucet-chandigarh';
