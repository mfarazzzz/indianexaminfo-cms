-- =====================================================================================
-- A3 PROPOSAL — content-intern scope (NOT APPLIED)
-- Owner batch 15. Waits for the owner's exact word: "APPLY INTERN ROLE".
-- =====================================================================================
--
-- SAFE TO APPLY ONLY WHEN ALL ARE TRUE:
--   1. public.user_profiles still shows 0 content-intern users;
--   2. the read-only pre-flight counts below match the current database;
--   3. the rollback-proof temp-table probe has passed and its final RAISE rolled back;
--   4. a snapshot/backup exists and the statement is run as one transaction;
--   5. the post-apply VERIFY returns exactly the five intended permission slugs.
-- Existing vacancies with created_by IS NULL stay admin/editor-only. No owner is guessed
-- and no backfill is performed. New vacancy inserts must carry created_by=auth.uid().
--
-- READ-ONLY PRE-FLIGHT (run first; expected values are from 27 Nov 2026):
--   select count(*) from user_profiles up join roles r on r.id=up.role_id
--    where r.slug='content-intern';                                      -- 0
--   select array_agg(p.slug order by p.slug)
--     from roles r join role_permissions rp on rp.role_id=r.id
--     join permissions p on p.id=rp.permission_id where r.slug='content-intern';
--   -- create_exam, create_post, edit_any_exam, edit_any_post, edit_own_post,
--   -- handle_messages, upload_media
--   select count(*) from sarkari_naukri where created_by is null;          -- 361
--   select count(*) from exams where created_by is null;                   -- fresh count required
--
-- CHILD OWNERSHIP RULE:
--   edit_any_exam OR (create_exam AND the parent exams.created_by=auth.uid()).
--   This closes editions, resources, syllabi and syllabus subjects without adding a
--   second ownership column. Public-read policies remain unchanged.

BEGIN;
LOCK TABLE public.role_permissions IN SHARE ROW EXCLUSIVE MODE;

-- Remove only the two permissions belonging to the intern role. The permission id
-- join is mandatory: without it a role with no matching permission rows can delete
-- every role_permission row.
DELETE FROM public.role_permissions rp
USING public.roles r, public.permissions p
WHERE rp.role_id = r.id
  AND rp.permission_id = p.id
  AND r.slug = 'content-intern'
  AND p.slug IN ('edit_any_exam', 'edit_any_post');

-- New vacancy attribution. Existing update ownership already uses created_by.
DROP POLICY IF EXISTS staff_insert_sarkari ON public.sarkari_naukri;
CREATE POLICY staff_insert_sarkari ON public.sarkari_naukri
FOR INSERT TO authenticated
WITH CHECK (
  current_user_has_permission('create_post')
  AND (created_by = auth.uid() OR current_user_has_permission('edit_any_post'))
  AND (workflow_status <> 'published' OR current_user_has_permission('publish_post'))
);

-- Editions: ownership follows the parent exam for SELECT, INSERT and UPDATE.
DROP POLICY IF EXISTS staff_read_all_exam_editions ON public.exam_editions;
CREATE POLICY staff_read_all_exam_editions ON public.exam_editions
FOR SELECT TO authenticated
USING (
  current_user_has_permission('edit_any_exam')
  OR (current_user_has_permission('create_exam') AND EXISTS (
    SELECT 1 FROM public.exams e WHERE e.id = exam_editions.exam_id AND e.created_by = auth.uid()
  ))
);
DROP POLICY IF EXISTS exam_editions_insert ON public.exam_editions;
CREATE POLICY exam_editions_insert ON public.exam_editions
FOR INSERT TO authenticated
WITH CHECK (
  current_user_has_permission('edit_any_exam')
  OR (current_user_has_permission('create_exam') AND EXISTS (
    SELECT 1 FROM public.exams e WHERE e.id = exam_editions.exam_id AND e.created_by = auth.uid()
  ))
);
DROP POLICY IF EXISTS exam_editions_update ON public.exam_editions;
CREATE POLICY exam_editions_update ON public.exam_editions
FOR UPDATE TO authenticated
USING (
  current_user_has_permission('edit_any_exam')
  OR (current_user_has_permission('create_exam') AND EXISTS (
    SELECT 1 FROM public.exams e WHERE e.id = exam_editions.exam_id AND e.created_by = auth.uid()
  ))
)
WITH CHECK (
  current_user_has_permission('edit_any_exam')
  OR (current_user_has_permission('create_exam') AND EXISTS (
    SELECT 1 FROM public.exams e WHERE e.id = exam_editions.exam_id AND e.created_by = auth.uid()
  ))
);

-- Resources: ownership follows the parent exam, not the resource creator.
DROP POLICY IF EXISTS staff_read_all_exam_resources ON public.exam_resources;
CREATE POLICY staff_read_all_exam_resources ON public.exam_resources
FOR SELECT TO authenticated
USING (
  current_user_has_permission('edit_any_exam')
  OR (current_user_has_permission('create_exam') AND EXISTS (
    SELECT 1 FROM public.exams e WHERE e.id = exam_resources.exam_id AND e.created_by = auth.uid()
  ))
);
DROP POLICY IF EXISTS exam_resources_insert ON public.exam_resources;
CREATE POLICY exam_resources_insert ON public.exam_resources
FOR INSERT TO authenticated
WITH CHECK (
  current_user_has_permission('edit_any_exam')
  OR (current_user_has_permission('create_exam') AND EXISTS (
    SELECT 1 FROM public.exams e WHERE e.id = exam_resources.exam_id AND e.created_by = auth.uid()
  ))
);
DROP POLICY IF EXISTS exam_resources_update ON public.exam_resources;
CREATE POLICY exam_resources_update ON public.exam_resources
FOR UPDATE TO authenticated
USING (
  current_user_has_permission('edit_any_exam')
  OR (current_user_has_permission('create_exam') AND EXISTS (
    SELECT 1 FROM public.exams e WHERE e.id = exam_resources.exam_id AND e.created_by = auth.uid()
  ))
)
WITH CHECK (
  current_user_has_permission('edit_any_exam')
  OR (current_user_has_permission('create_exam') AND EXISTS (
    SELECT 1 FROM public.exams e WHERE e.id = exam_resources.exam_id AND e.created_by = auth.uid()
  ))
);

-- Syllabus and subjects: ownership follows the parent exam.
DROP POLICY IF EXISTS staff_read_all_exam_syllabus ON public.exam_syllabus;
CREATE POLICY staff_read_all_exam_syllabus ON public.exam_syllabus
FOR SELECT TO authenticated
USING (
  current_user_has_permission('edit_any_exam')
  OR (current_user_has_permission('create_exam') AND EXISTS (
    SELECT 1 FROM public.exams e WHERE e.id = exam_syllabus.exam_id AND e.created_by = auth.uid()
  ))
);
DROP POLICY IF EXISTS exam_syllabus_insert ON public.exam_syllabus;
CREATE POLICY exam_syllabus_insert ON public.exam_syllabus
FOR INSERT TO authenticated
WITH CHECK (
  current_user_has_permission('edit_any_exam')
  OR (current_user_has_permission('create_exam') AND EXISTS (
    SELECT 1 FROM public.exams e WHERE e.id = exam_syllabus.exam_id AND e.created_by = auth.uid()
  ))
);
DROP POLICY IF EXISTS exam_syllabus_update ON public.exam_syllabus;
CREATE POLICY exam_syllabus_update ON public.exam_syllabus
FOR UPDATE TO authenticated
USING (
  current_user_has_permission('edit_any_exam')
  OR (current_user_has_permission('create_exam') AND EXISTS (
    SELECT 1 FROM public.exams e WHERE e.id = exam_syllabus.exam_id AND e.created_by = auth.uid()
  ))
)
WITH CHECK (
  current_user_has_permission('edit_any_exam')
  OR (current_user_has_permission('create_exam') AND EXISTS (
    SELECT 1 FROM public.exams e WHERE e.id = exam_syllabus.exam_id AND e.created_by = auth.uid()
  ))
);

DROP POLICY IF EXISTS staff_read_all_exam_syllabus_subjects ON public.exam_syllabus_subjects;
CREATE POLICY staff_read_all_exam_syllabus_subjects ON public.exam_syllabus_subjects
FOR SELECT TO authenticated
USING (
  current_user_has_permission('edit_any_exam')
  OR (current_user_has_permission('create_exam') AND EXISTS (
    SELECT 1 FROM public.exams e WHERE e.id = exam_syllabus_subjects.exam_id AND e.created_by = auth.uid()
  ))
);
DROP POLICY IF EXISTS exam_syllabus_subjects_insert ON public.exam_syllabus_subjects;
CREATE POLICY exam_syllabus_subjects_insert ON public.exam_syllabus_subjects
FOR INSERT TO authenticated
WITH CHECK (
  current_user_has_permission('edit_any_exam')
  OR (current_user_has_permission('create_exam') AND EXISTS (
    SELECT 1 FROM public.exams e WHERE e.id = exam_syllabus_subjects.exam_id AND e.created_by = auth.uid()
  ))
);
DROP POLICY IF EXISTS exam_syllabus_subjects_update ON public.exam_syllabus_subjects;
CREATE POLICY exam_syllabus_subjects_update ON public.exam_syllabus_subjects
FOR UPDATE TO authenticated
USING (
  current_user_has_permission('edit_any_exam')
  OR (current_user_has_permission('create_exam') AND EXISTS (
    SELECT 1 FROM public.exams e WHERE e.id = exam_syllabus_subjects.exam_id AND e.created_by = auth.uid()
  ))
)
WITH CHECK (
  current_user_has_permission('edit_any_exam')
  OR (current_user_has_permission('create_exam') AND EXISTS (
    SELECT 1 FROM public.exams e WHERE e.id = exam_syllabus_subjects.exam_id AND e.created_by = auth.uid()
  ))
);

-- VERIFY: exactly five slugs, in this order.
SELECT array_agg(p.slug ORDER BY p.slug) AS content_intern_perms_after
FROM public.roles r
JOIN public.role_permissions rp ON rp.role_id = r.id
JOIN public.permissions p ON p.id = rp.permission_id
WHERE r.slug = 'content-intern';

COMMIT;

-- =====================================================================================
-- ROLLBACK — owner approval and fresh counts required. Restores the prior policies.
-- =====================================================================================
-- BEGIN;
-- INSERT INTO public.role_permissions (role_id, permission_id)
-- SELECT r.id, p.id FROM public.roles r JOIN public.permissions p
--   ON p.slug IN ('edit_any_exam','edit_any_post')
-- WHERE r.slug='content-intern' ON CONFLICT (role_id, permission_id) DO NOTHING;
-- DROP POLICY IF EXISTS staff_insert_sarkari ON public.sarkari_naukri;
-- CREATE POLICY staff_insert_sarkari ON public.sarkari_naukri FOR INSERT TO authenticated
-- WITH CHECK (current_user_has_permission('create_post')
--   AND (workflow_status <> 'published' OR current_user_has_permission('publish_post')));
-- DROP POLICY IF EXISTS staff_read_all_exam_editions ON public.exam_editions;
-- CREATE POLICY staff_read_all_exam_editions ON public.exam_editions FOR SELECT TO authenticated
-- USING (current_user_has_permission('create_exam') OR current_user_has_permission('edit_any_exam'));
-- DROP POLICY IF EXISTS exam_editions_insert ON public.exam_editions;
-- CREATE POLICY exam_editions_insert ON public.exam_editions FOR INSERT TO authenticated
-- WITH CHECK (current_user_has_permission('create_exam') OR current_user_has_permission('edit_any_exam'));
-- DROP POLICY IF EXISTS exam_editions_update ON public.exam_editions;
-- CREATE POLICY exam_editions_update ON public.exam_editions FOR UPDATE TO authenticated
-- USING (current_user_has_permission('edit_any_exam') OR current_user_has_permission('create_exam'))
-- WITH CHECK (current_user_has_permission('edit_any_exam') OR current_user_has_permission('create_exam'));
-- DROP POLICY IF EXISTS staff_read_all_exam_resources ON public.exam_resources;
-- CREATE POLICY staff_read_all_exam_resources ON public.exam_resources FOR SELECT TO authenticated USING (auth.uid() IS NOT NULL);
-- DROP POLICY IF EXISTS exam_resources_insert ON public.exam_resources;
-- CREATE POLICY exam_resources_insert ON public.exam_resources FOR INSERT TO authenticated
-- WITH CHECK (current_user_has_permission('create_exam') OR current_user_has_permission('edit_any_exam'));
-- DROP POLICY IF EXISTS exam_resources_update ON public.exam_resources;
-- CREATE POLICY exam_resources_update ON public.exam_resources FOR UPDATE TO authenticated
-- USING (current_user_has_permission('create_exam') OR current_user_has_permission('edit_any_exam'))
-- WITH CHECK (current_user_has_permission('create_exam') OR current_user_has_permission('edit_any_exam'));
-- DROP POLICY IF EXISTS staff_read_all_exam_syllabus ON public.exam_syllabus;
-- CREATE POLICY staff_read_all_exam_syllabus ON public.exam_syllabus FOR SELECT TO authenticated USING (auth.uid() IS NOT NULL);
-- DROP POLICY IF EXISTS exam_syllabus_insert ON public.exam_syllabus;
-- CREATE POLICY exam_syllabus_insert ON public.exam_syllabus FOR INSERT TO authenticated
-- WITH CHECK (current_user_has_permission('create_exam') OR current_user_has_permission('edit_any_exam'));
-- DROP POLICY IF EXISTS exam_syllabus_update ON public.exam_syllabus;
-- CREATE POLICY exam_syllabus_update ON public.exam_syllabus FOR UPDATE TO authenticated
-- USING (current_user_has_permission('create_exam') OR current_user_has_permission('edit_any_exam'))
-- WITH CHECK (current_user_has_permission('create_exam') OR current_user_has_permission('edit_any_exam'));
-- DROP POLICY IF EXISTS staff_read_all_exam_syllabus_subjects ON public.exam_syllabus_subjects;
-- CREATE POLICY staff_read_all_exam_syllabus_subjects ON public.exam_syllabus_subjects FOR SELECT TO authenticated USING (auth.uid() IS NOT NULL);
-- DROP POLICY IF EXISTS exam_syllabus_subjects_insert ON public.exam_syllabus_subjects;
-- CREATE POLICY exam_syllabus_subjects_insert ON public.exam_syllabus_subjects FOR INSERT TO authenticated
-- WITH CHECK (current_user_has_permission('create_exam') OR current_user_has_permission('edit_any_exam'));
-- DROP POLICY IF EXISTS exam_syllabus_subjects_update ON public.exam_syllabus_subjects;
-- CREATE POLICY exam_syllabus_subjects_update ON public.exam_syllabus_subjects FOR UPDATE TO authenticated
-- USING (current_user_has_permission('create_exam') OR current_user_has_permission('edit_any_exam'))
-- WITH CHECK (current_user_has_permission('create_exam') OR current_user_has_permission('edit_any_exam'));
-- COMMIT;
