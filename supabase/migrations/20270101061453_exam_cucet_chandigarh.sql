-- 20270101061453_exam_cucet_chandigarh.sql
-- TWO-TABLE, TWO-ROW data migration: publish the CUCET 2027 (Chandigarh
-- University) record under the entrance-exam pillar (Admissions → University
-- Entrance). One atomic DO block: exam row + its current 2027 edition commit
-- together or not at all. Idempotent: a re-run finds the slug present, inserts
-- 0 rows, and the guards pass without changing anything. No DDL, no other
-- table touched.
-- Status: Approved by the owner in chat on 2027-01-01 (exact words not preserved).
-- Rule 11 note: the owner's verbatim sentence was not preserved in the chat record, so this line
-- records the approval without inventing wording (owner's instruction, 2027-01-01). This row reached
-- the live DB BEFORE this file was committed — see docs/PROJECT_CONTEXT.md §F conflict 3, now closed.
-- Whether the applied statement is byte-identical to this file is UNKNOWN: every Supabase MCP call
-- in the 2027-01-01 session returned `code = 40504 message = call mcp tool timeout`, so
-- supabase_migrations.schema_migrations could not be read back. Re-verify with a read-only SELECT
-- when the MCP answers again.
-- Source of every fact: docs/content-drafts/cucet-chandigarh-2027/source-material.md
-- (owner-supplied). Links are direct official URLs (source's Google-redirect
-- wrappers removed) carrying ?utm_source=indianexaminfo for attribution.
DO $$
DECLARE
  v_exam_id uuid;
  v_ed_id   uuid;
  n_exam_before bigint;
  n_ed_before   bigint;
  n_slug        bigint;
  n_current     bigint;
BEGIN
  SELECT count(*) INTO n_exam_before FROM public.exams;
  SELECT count(*) INTO n_ed_before   FROM public.exam_editions;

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
    'd053d44d-ccb9-4724-957f-846679ca9739'::uuid,  -- categories: university-entrance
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
    '[{"question":"What is CUCET 2027 and who must take it?","answer":"CUCET 2027 is the common entrance and scholarship test of Chandigarh University, Mohali, for UG, PG, integrated and doctoral admissions. It is compulsory for B.E./B.Tech, MBA and specialised MBAs, integrated law (BA/BBA/B.Com LLB) and BA (Hons.) Psychology; for other programmes CU may also consider CUET, JEE Main, CAT or qualifying board/degree marks."},{"question":"How do I register for CUCET 2027?","answer":"Create an account on the official portal cucet.cuchd.in, pay the ₹1,000 non-refundable application fee (online or offline), enter academic details, select the programme and book a self-selected online exam slot."},{"question":"What is the CUCET exam pattern?","answer":"CUCET is a 120-minute online test covering English Language, Quantitative Aptitude, Logical Reasoning and General Awareness / domain sections. Results are typically declared on the exam day or within about 24 hours."},{"question":"When are CUCET 2027 Phase I and Phase II?","answer":"Phase I runs from October 2026 to May 2027 and carries the higher scholarship slabs. Phase II runs from June 2027 until admissions close."},{"question":"What scholarships does CUCET 2027 offer?","answer":"Score-based tuition waivers: 90.01-100 gets 100% in both phases; 80-90 gets 50% (Phase I) or 40% (Phase II); 70-79.99 gets 40%/30%; 60-69.99 gets 30%/20%; 50-59.99 gets 25%/15%; 40-49.99 gets 15%/10%; the 30-39.99 band is eligible with a course-varying slab. Select finance/HR/analytics MBA and B.Com (Hons.) tracks use separate slabs."},{"question":"How do I lock the scholarship after the result?","answer":"Pay 30% of the applicable fee within 15 days of result declaration. Scholarships renew annually via a renewal application and generally require at least a 7.5 CGPA plus the prescribed attendance conditions."},{"question":"What are the CUCET 2027 course fees?","answer":"Fees are published per semester and vary by programme - for example B.E. CSE is ₹1,65,000 per semester (about ₹13.2 lakh total), BCA (Hons. Cyber Security) ₹89,900, BBA (Hons.) ₹93,000 and MBA ₹1,69,900-₹2,10,000. The official CU fee directory (cuchd.in/admissions/course-fee.php) lists every branch-level figure."},{"question":"What if I cancel my admission?","answer":"Submit the cancellation through the CU fee refund portal (cuchd.in/refund) using your University Account Number, date of birth and registered mobile number. Refund rules follow the official fee schedule and UGC guidelines."}]'::jsonb,
    'CUCET 2027 — Chandigarh University Admission, Fees & Scholarships | IndianExamInfo',
    'CUCET 2027 (Chandigarh University): registration, 120-min online exam pattern, Phase I & II windows, programme fees, hostel costs and up to 100% merit scholarships.',
    true, 'published'::exam_workflow_status, 'manual', false, false,
    now(), now()
  WHERE NOT EXISTS (SELECT 1 FROM public.exams WHERE slug = 'cucet-chandigarh')
  RETURNING id INTO v_exam_id;

  IF v_exam_id IS NOT NULL THEN
    INSERT INTO public.exam_editions (
      exam_id, year, session, edition_label, is_current, status,
      has_notification, has_application, has_admit_card, has_syllabus,
      has_answer_key, has_result, has_cutoff, has_counselling,
      application_fee, eligibility, important_dates, content_modules, faqs,
      started_at, created_at, updated_at
    ) VALUES (
      v_exam_id, 2027, 'main', '2027', true, 'registration-open'::edition_status,
      true, true, false, true,
      false, false, false, false,
      '{"general": 1000}'::jsonb,
      '{"qualification": "Class 12 or equivalent for UG programmes (10+2 PCM for B.E./B.Tech, with a 60% aggregate reference on core B.E.; B.Pharm needs PCB/PCM with 60%, Pharm.D 50%). Graduation, typically 50% or above, for MBA, MCA and other PG programmes.", "nationality": "Indian and international applicants as per programme rules.", "age": "Programme-specific; refer to the official CUCET 2027 notification."}'::jsonb,
      '[{"date":"2026-10-01","type":"application_start","label":"Phase I window opens (Oct 2026 - May 2027)","state":"expected","isUrgent":false,"verified":false,"stage_label":""},{"date":"2027-05-31","type":"application_end","label":"Phase I window closes (May 2027)","state":"expected","isUrgent":false,"verified":false,"stage_label":""},{"date":"2027-06-01","type":"application_start","label":"Phase II window opens (Jun 2027 - till admissions end)","state":"expected","isUrgent":false,"verified":false,"stage_label":""}]'::jsonb,
      '{"_config":{"modes":{"overview":"manual","eligibility":"manual","exam-pattern":"manual","syllabus":"manual","application-process":"manual","important-dates":"auto","faqs":"auto","news":"auto"},"moduleOrder":["overview","eligibility","important-dates","application-process","exam-pattern","syllabus","faqs"],"enabledModules":["overview","eligibility","important-dates","application-process","exam-pattern","syllabus","faqs"],"syncTimestamps":{}},"overview":{"summary":"CUCET 2027 is the entrance-cum-scholarship test of Chandigarh University, Mohali, for UG, PG, integrated and doctoral admissions with merit fee waivers up to 100%.","body":"<p><strong>Chandigarh University (CU)</strong> is a UGC-recognised private university at Gharuan, Mohali (Punjab), on a 250+ acre campus. The <strong>Chandigarh University Common Entrance Test (CUCET)</strong> is both the admission gateway for flagship programmes and the merit-scholarship test for the 2027-28 intake across UG, PG, integrated and doctoral tracks. CUCET is a 120-minute online test with self-selected exam dates; results are typically declared within about 24 hours. Selected engineering branches hold ABET accreditation. In the QS World University Rankings 2027 CU stands at #526 globally (top 2% worldwide, top 1% in India); NIRF placed the university at rank 19 among universities (2025).</p><h3>CUCET 2027 highlights</h3><ul><li><strong>Application fee:</strong> ₹1,000 (non-refundable), payable online or offline on <a href=\"https://cucet.cuchd.in?utm_source=indianexaminfo\">cucet.cuchd.in</a>.</li><li><strong>Phases:</strong> Phase I runs October 2026 - May 2027 and carries higher scholarship slabs; Phase II runs June 2027 until admissions close.</li><li><strong>Compulsory tracks:</strong> B.E./B.Tech, MBA and specialised MBAs, integrated law (BA/BBA/B.Com LLB) and BA (Hons.) Psychology. CU also references CUET, JEE Main, CAT or board/degree marks for specific admissions or scholarships depending on the programme.</li><li><strong>Seat lock:</strong> pay 30% of the applicable fee within 15 days of result declaration to confirm scholarship benefits; renewal is annual and generally needs at least a 7.5 CGPA plus attendance conditions.</li><li><strong>Hostel (reference):</strong> ₹1,30,000 per year (5-seater non-AC) to ₹2,30,000 (1-seater AC, boys), with a noted revision of about ₹2,500 per year for Indian students; hostel, mess and exam fees are separate from tuition.</li><li><strong>Help:</strong> admissions helpline 1800 1212 88800, student helpline 1800 257 1800, email admissions@cumail.in.</li></ul><h3>Popular programmes - semester fees and estimated tuition (2027-28)</h3><p>CU publishes per-semester tuition across roughly 190-205 programmes. Totals below multiply the published semester fee by the number of semesters, before scholarships, hostel charges or examination fees. Dual entries (such as MBA tracks) and lateral/PhD seats need branch-level confirmation on the <a href=\"https://www.cuchd.in/admissions/course-fee.php?utm_source=indianexaminfo\">CU fee directory</a>.</p><ul><li><strong>B.E. Computer Science &amp; Engineering</strong> - 4 yrs, ₹1,65,000/sem, ~₹13,20,000 total; 10+2 PCM; CUCET 2027 compulsory.</li><li><strong>B.E. (Hons.) CSE - AI &amp; ML</strong> - 4 yrs, ₹1,94,500/sem, ~₹15,56,000 total; 10+2 PCM; CUCET 2027 compulsory.</li><li><strong>B.E. (Hons.) CSE - AI / Data Science</strong> - 4 yrs, ₹1,82,500-₹1,92,500/sem, ~₹14.6L-₹15.4L total.</li><li><strong>B.E. (Hons.) CSE - Cyber / Cloud</strong> - 4 yrs, ₹1,76,500-₹1,77,000/sem, ~₹14.12L-₹14.16L total.</li><li><strong>B.E. Information Technology</strong> - 4 yrs, ₹1,37,500/sem, ~₹11,00,000 total.</li><li><strong>B.E. ECE / Mechanical / Civil / Electrical</strong> - 4 yrs, ₹1,25,000/sem, ~₹10,00,000 total (60% aggregate reference on core B.E.).</li><li><strong>B.Arch</strong> - 5 yrs, ₹1,18,500/sem, ~₹11,85,000 total; verify council/NATA rules on the portal.</li><li><strong>BCA (Hons./Research - Cyber Security)</strong> - 4 yrs, ₹89,900/sem, ~₹7,19,200 total; standard BCA listed at ₹87,000/sem.</li><li><strong>BBA (Hons./Research)</strong> - 4 yrs, ₹93,000/sem, ~₹7,44,000 total; Data Science &amp; AI track at ₹1,02,000/sem.</li><li><strong>BA (General)</strong> - 3 yrs, ₹38,500/sem, ~₹2,31,000 total.</li><li><strong>BA (Hons.) Psychology</strong> - 4 yrs, ₹76,000/sem, ~₹6,08,000 total; CUCET 2027 compulsory.</li><li><strong>BA (Hons.) Journalism &amp; Mass Communication</strong> - 4 yrs, ₹86,500/sem, ~₹6,92,000 total.</li><li><strong>BA + B.Ed Integrated</strong> - 4 yrs, ₹50,000/sem, ~₹4,00,000 total; check NCTE/intake status.</li><li><strong>BA LLB / BBA LLB (Hons.)</strong> - 5 yrs, ₹1,17,500-₹1,22,000/sem, ~₹11.75L-₹12.20L total; CUCET 2027 compulsory.</li><li><strong>MCA</strong> - 2 yrs, ₹98,000/sem, ~₹3,92,000 total; graduation in a computing/relevant stream.</li><li><strong>MBA and specialised MBAs</strong> - 2 yrs, ₹1,69,900-₹2,10,000/sem, ~₹6.80L-₹8.40L total (Agribusiness Management &amp; AI / Branding &amp; Advertising at ₹1,89,900/sem); CUCET 2027 compulsory.</li><li><strong>B.Pharmacy / Pharm.D</strong> - fees to be verified on the portal; B.Pharm needs 10+2 PCB/PCM with 60%, Pharm.D 50%.</li></ul><h3>CUCET 2027 scholarship slabs</h3><ul><li><strong>90.01-100:</strong> 100% tuition waiver (both phases).</li><li><strong>80-90:</strong> 50% in Phase I, 40% in Phase II.</li><li><strong>70-79.99:</strong> 40% in Phase I, 30% in Phase II.</li><li><strong>60-69.99:</strong> 30% in Phase I, 20% in Phase II.</li><li><strong>50-59.99:</strong> 25% in Phase I, 15% in Phase II.</li><li><strong>40-49.99:</strong> 15% in Phase I, 10% in Phase II.</li><li><strong>30-39.99:</strong> eligible - the slab varies by course; check the candidate portal.</li></ul><p>Select finance/HR/analytics MBA and B.Com (Hons.) tracks follow separate scholarship slabs. Scholarships require an annual renewal application and meeting the CGPA and attendance conditions.</p><h3>If you withdraw</h3><p>Cancellations go through the <a href=\"https://www.cuchd.in/refund/?utm_source=indianexaminfo\">CU fee refund portal</a> using the University Account Number, date of birth and registered mobile number; refund rules follow the official fee schedule and UGC guidelines.</p><p>More university entrance guides: <a href=\"/admission/university-entrance\">Admissions - University Entrance</a>.</p>"},"eligibility":{"qualification":"Class 12 or equivalent for UG programmes (10+2 PCM for B.E./B.Tech, with a 60% aggregate reference on core B.E.; B.Pharm needs PCB/PCM with 60%, Pharm.D 50%). Graduation, typically 50% or above, for MBA, MCA and other PG programmes.","nationality":"Indian and international applicants as per programme rules.","ageLimit":"Programme-specific; refer to the official CUCET 2027 notification.","attempts":"No fixed cap stated - CUCET can be taken for each admission cycle.","additionalCriteria":"<p>CUCET 2027 is compulsory for B.E./B.Tech, MBA and specialised MBA, integrated law (BA/BBA/B.Com LLB) and BA (Hons.) Psychology. Depending on the programme, CU also references CUET, JEE Main, CAT or qualifying board/degree marks for admission and scholarships. Check the official notification for subject-specific eligibility (B.Arch council rules, BA+B.Ed NCTE intake status, MCA background requirements).</p>"},"exam-pattern":{"mode":"Online (computer-based test with self-selected exam dates)","duration":"120 minutes","totalMarks":0,"markingScheme":"","sections":["English Language","Quantitative Aptitude","Logical Reasoning","General Awareness / Domain Section"],"notes":"<p>CUCET is taken online on a candidate-chosen slot and results are typically declared on the exam day or within about 24 hours. Course-specific section weights and syllabus details are published on the official CUCET portal.</p>"},"syllabus":{"subjects":["English Language","Quantitative Aptitude","Logical Reasoning","General Awareness / Domain-specific sections"],"notes":"<p>Verify the course-specific syllabus on the official CUCET portal (cucet.cuchd.in) before preparation.</p>"},"application-process":{"description":"<p>CUCET 2027 registration is open on the official portal. The test drives both admission and merit-based fee scholarships.</p>","fee":"<p>₹1,000 (non-refundable); pay online or offline.</p>","steps":[{"title":"Step 1: Create an account","description":"Register on the official CUCET portal with basic details such as name, email and phone number."},{"title":"Step 2: Pay the application fee","description":"Pay the ₹1,000 non-refundable application fee online or offline."},{"title":"Step 3: Submit academic details","description":"Enter Class 10/12 or graduation details and select the preferred programme."},{"title":"Step 4: Book an exam slot","description":"Choose a self-selected date for the 120-minute online test."},{"title":"Step 5: Take CUCET and check the score","description":"Complete the test and review the score in the candidate dashboard; results usually appear within about 24 hours."},{"title":"Step 6: Verify documents and lock the seat","description":"After results, complete document verification, confirm the scholarship slab and pay 30% of the applicable fee within 15 days of result declaration."},{"title":"Step 7: Withdraw safely if needed","description":"If cancelling, apply through the CU fee refund portal using the University Account Number, date of birth and registered mobile number."}],"applyLink":"https://cucet.cuchd.in?utm_source=indianexaminfo"}}'::jsonb,
      '[]'::jsonb,
      now(), now(), now()
    )
    RETURNING id INTO v_ed_id;

    -- Keep exams.current_edition_id coherent (a trigger normally does this on
    -- an is_current edition insert; set it explicitly as belt-and-braces).
    UPDATE public.exams SET current_edition_id = v_ed_id WHERE id = v_exam_id;
  END IF;

  -- Postguards (a re-run passes them with 0 new rows).
  SELECT count(*) INTO n_slug FROM public.exams WHERE slug = 'cucet-chandigarh';
  IF n_slug <> 1 THEN
    RAISE EXCEPTION 'guard failed: expected exactly 1 exam with slug cucet-chandigarh, found %', n_slug;
  END IF;

  SELECT count(*) INTO n_current
    FROM public.exam_editions ed
    JOIN public.exams e ON e.id = ed.exam_id
   WHERE e.slug = 'cucet-chandigarh' AND ed.is_current AND ed.year = 2027;
  IF n_current <> 1 THEN
    RAISE EXCEPTION 'guard failed: expected exactly 1 current 2027 edition, found %', n_current;
  END IF;

  IF (SELECT count(*) FROM public.exams) NOT IN (n_exam_before, n_exam_before + 1) THEN
    RAISE EXCEPTION 'guard failed: exams count moved from % (only +1 or 0 allowed)', n_exam_before;
  END IF;
  IF (SELECT count(*) FROM public.exam_editions) NOT IN (n_ed_before, n_ed_before + 1) THEN
    RAISE EXCEPTION 'guard failed: exam_editions count moved from % (only +1 or 0 allowed)', n_ed_before;
  END IF;
END $$;

-- Read-back (expect exactly one published row with a current 2027 edition):
SELECT e.slug, e.name, e.is_published, e.workflow_status, e.current_edition_id,
       ed.year, ed.status, ed.is_current
  FROM public.exams e
  LEFT JOIN public.exam_editions ed ON ed.id = e.current_edition_id
 WHERE e.slug = 'cucet-chandigarh';
