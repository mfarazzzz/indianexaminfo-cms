-- A3 ROLLBACK-PROOF PROBE — content-intern scope, WITHOUT auth-schema writes.
-- Owner batch 15. Proposal only. Run as one statement. The final RAISE EXCEPTION aborts
-- the transaction, so every temp table, policy, grant and row disappears. No COMMIT.
-- The error text is the report. Expected: OTHER_GRANTS=1, FOREIGN_CHILD_WRITES=0,
-- OWN_CHILD_WRITES=4, VACANCY_NULL_CREATED_BY=REFUSED, VACANCY_SELF_CREATED_BY=OK.

BEGIN;
CREATE TEMP TABLE a3_roles (id text PRIMARY KEY, slug text UNIQUE);
CREATE TEMP TABLE a3_permissions (id text PRIMARY KEY, slug text UNIQUE);
CREATE TEMP TABLE a3_role_permissions (role_id text REFERENCES a3_roles(id), permission_id text REFERENCES a3_permissions(id), PRIMARY KEY (role_id, permission_id));
CREATE TEMP TABLE a3_exams (id text PRIMARY KEY, created_by text);
CREATE TEMP TABLE a3_exam_editions (id text PRIMARY KEY, exam_id text REFERENCES a3_exams(id));
CREATE TEMP TABLE a3_exam_resources (id text PRIMARY KEY, exam_id text REFERENCES a3_exams(id));
CREATE TEMP TABLE a3_exam_syllabus (id text PRIMARY KEY, exam_id text REFERENCES a3_exams(id));
CREATE TEMP TABLE a3_exam_syllabus_subjects (id text PRIMARY KEY, exam_id text REFERENCES a3_exams(id));
CREATE TEMP TABLE a3_sarkari_naukri (id text PRIMARY KEY, created_by text, workflow_status text);

CREATE FUNCTION pg_temp.probe_uid() RETURNS text LANGUAGE sql STABLE AS $$
  SELECT current_setting('request.jwt.claim.sub', true)
$$;
CREATE FUNCTION pg_temp.probe_perm(slug text) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT CASE slug
    WHEN 'create_exam' THEN current_setting('probe.create_exam', true) = 'true'
    WHEN 'edit_any_exam' THEN current_setting('probe.edit_any_exam', true) = 'true'
    WHEN 'create_post' THEN current_setting('probe.create_post', true) = 'true'
    WHEN 'edit_any_post' THEN current_setting('probe.edit_any_post', true) = 'true'
    WHEN 'publish_post' THEN current_setting('probe.publish_post', true) = 'true'
    ELSE false END
$$;

INSERT INTO a3_roles VALUES ('intern-role', 'content-intern'), ('other-role', 'editor');
INSERT INTO a3_permissions VALUES ('p-create-exam', 'create_exam'), ('p-any-exam', 'edit_any_exam'),
  ('p-create-post', 'create_post'), ('p-any-post', 'edit_any_post'), ('p-own-post', 'edit_own_post');
INSERT INTO a3_role_permissions VALUES
  ('intern-role', 'p-create-exam'), ('intern-role', 'p-any-exam'),
  ('intern-role', 'p-create-post'), ('intern-role', 'p-any-post'), ('intern-role', 'p-own-post'),
  ('other-role', 'p-any-exam'), ('other-role', 'p-any-post');
INSERT INTO a3_exams VALUES ('exam-own', 'intern-user'), ('exam-foreign', 'admin-user');
INSERT INTO a3_exam_editions VALUES ('ed-own', 'exam-own'), ('ed-foreign', 'exam-foreign');
INSERT INTO a3_exam_resources VALUES ('res-own', 'exam-own'), ('res-foreign', 'exam-foreign');
INSERT INTO a3_exam_syllabus VALUES ('syl-own', 'exam-own'), ('syl-foreign', 'exam-foreign');
INSERT INTO a3_exam_syllabus_subjects VALUES ('sub-own', 'exam-own'), ('sub-foreign', 'exam-foreign');

ALTER TABLE a3_exam_editions ENABLE ROW LEVEL SECURITY;
ALTER TABLE a3_exam_editions FORCE ROW LEVEL SECURITY;
ALTER TABLE a3_exam_resources ENABLE ROW LEVEL SECURITY;
ALTER TABLE a3_exam_resources FORCE ROW LEVEL SECURITY;
ALTER TABLE a3_exam_syllabus ENABLE ROW LEVEL SECURITY;
ALTER TABLE a3_exam_syllabus FORCE ROW LEVEL SECURITY;
ALTER TABLE a3_exam_syllabus_subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE a3_exam_syllabus_subjects FORCE ROW LEVEL SECURITY;
ALTER TABLE a3_sarkari_naukri ENABLE ROW LEVEL SECURITY;
ALTER TABLE a3_sarkari_naukri FORCE ROW LEVEL SECURITY;

CREATE POLICY a3_ed_select ON a3_exam_editions FOR SELECT TO authenticated USING (pg_temp.probe_perm('edit_any_exam') OR (pg_temp.probe_perm('create_exam') AND EXISTS (SELECT 1 FROM a3_exams e WHERE e.id=a3_exam_editions.exam_id AND e.created_by=pg_temp.probe_uid())));
CREATE POLICY a3_ed_write ON a3_exam_editions FOR UPDATE TO authenticated USING (pg_temp.probe_perm('edit_any_exam') OR (pg_temp.probe_perm('create_exam') AND EXISTS (SELECT 1 FROM a3_exams e WHERE e.id=a3_exam_editions.exam_id AND e.created_by=pg_temp.probe_uid()))) WITH CHECK (pg_temp.probe_perm('edit_any_exam') OR (pg_temp.probe_perm('create_exam') AND EXISTS (SELECT 1 FROM a3_exams e WHERE e.id=a3_exam_editions.exam_id AND e.created_by=pg_temp.probe_uid())));
CREATE POLICY a3_res_select ON a3_exam_resources FOR SELECT TO authenticated USING (pg_temp.probe_perm('edit_any_exam') OR (pg_temp.probe_perm('create_exam') AND EXISTS (SELECT 1 FROM a3_exams e WHERE e.id=a3_exam_resources.exam_id AND e.created_by=pg_temp.probe_uid())));
CREATE POLICY a3_syl_select ON a3_exam_syllabus FOR SELECT TO authenticated USING (pg_temp.probe_perm('edit_any_exam') OR (pg_temp.probe_perm('create_exam') AND EXISTS (SELECT 1 FROM a3_exams e WHERE e.id=a3_exam_syllabus.exam_id AND e.created_by=pg_temp.probe_uid())));
CREATE POLICY a3_sub_select ON a3_exam_syllabus_subjects FOR SELECT TO authenticated USING (pg_temp.probe_perm('edit_any_exam') OR (pg_temp.probe_perm('create_exam') AND EXISTS (SELECT 1 FROM a3_exams e WHERE e.id=a3_exam_syllabus_subjects.exam_id AND e.created_by=pg_temp.probe_uid())));
CREATE POLICY a3_res_write ON a3_exam_resources FOR UPDATE TO authenticated USING (pg_temp.probe_perm('edit_any_exam') OR (pg_temp.probe_perm('create_exam') AND EXISTS (SELECT 1 FROM a3_exams e WHERE e.id=a3_exam_resources.exam_id AND e.created_by=pg_temp.probe_uid()))) WITH CHECK (pg_temp.probe_perm('edit_any_exam') OR (pg_temp.probe_perm('create_exam') AND EXISTS (SELECT 1 FROM a3_exams e WHERE e.id=a3_exam_resources.exam_id AND e.created_by=pg_temp.probe_uid())));
CREATE POLICY a3_syl_write ON a3_exam_syllabus FOR UPDATE TO authenticated USING (pg_temp.probe_perm('edit_any_exam') OR (pg_temp.probe_perm('create_exam') AND EXISTS (SELECT 1 FROM a3_exams e WHERE e.id=a3_exam_syllabus.exam_id AND e.created_by=pg_temp.probe_uid()))) WITH CHECK (pg_temp.probe_perm('edit_any_exam') OR (pg_temp.probe_perm('create_exam') AND EXISTS (SELECT 1 FROM a3_exams e WHERE e.id=a3_exam_syllabus.exam_id AND e.created_by=pg_temp.probe_uid())));
CREATE POLICY a3_sub_write ON a3_exam_syllabus_subjects FOR UPDATE TO authenticated USING (pg_temp.probe_perm('edit_any_exam') OR (pg_temp.probe_perm('create_exam') AND EXISTS (SELECT 1 FROM a3_exams e WHERE e.id=a3_exam_syllabus_subjects.exam_id AND e.created_by=pg_temp.probe_uid()))) WITH CHECK (pg_temp.probe_perm('edit_any_exam') OR (pg_temp.probe_perm('create_exam') AND EXISTS (SELECT 1 FROM a3_exams e WHERE e.id=a3_exam_syllabus_subjects.exam_id AND e.created_by=pg_temp.probe_uid())));
CREATE POLICY a3_vac_insert ON a3_sarkari_naukri FOR INSERT TO authenticated WITH CHECK (pg_temp.probe_perm('create_post') AND (created_by=pg_temp.probe_uid() OR pg_temp.probe_perm('edit_any_post')) AND (workflow_status <> 'published' OR pg_temp.probe_perm('publish_post')));
GRANT SELECT ON a3_exams, a3_role_permissions TO authenticated;
GRANT SELECT, INSERT, UPDATE ON a3_exam_editions, a3_exam_resources, a3_exam_syllabus, a3_exam_syllabus_subjects, a3_sarkari_naukri TO authenticated;

-- The corrected delete must not touch another role's grants.
DELETE FROM a3_role_permissions rp USING a3_roles r, a3_permissions p
WHERE rp.role_id=r.id AND rp.permission_id=p.id AND r.slug='content-intern'
  AND p.slug IN ('edit_any_exam','edit_any_post');

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'intern-user', true),
       set_config('probe.create_exam', 'true', true),
       set_config('probe.edit_any_exam', 'false', true),
       set_config('probe.create_post', 'true', true),
       set_config('probe.edit_any_post', 'false', true),
       set_config('probe.publish_post', 'false', true);

DO $probe$
DECLARE n int; own_writes int := 0; foreign_writes int := 0; vacancy_state text;
BEGIN
  UPDATE a3_exam_editions SET id=id WHERE id='ed-foreign'; GET DIAGNOSTICS n=ROW_COUNT; foreign_writes := foreign_writes+n;
  UPDATE a3_exam_resources SET id=id WHERE id='res-foreign'; GET DIAGNOSTICS n=ROW_COUNT; foreign_writes := foreign_writes+n;
  UPDATE a3_exam_syllabus SET id=id WHERE id='syl-foreign'; GET DIAGNOSTICS n=ROW_COUNT; foreign_writes := foreign_writes+n;
  UPDATE a3_exam_syllabus_subjects SET id=id WHERE id='sub-foreign'; GET DIAGNOSTICS n=ROW_COUNT; foreign_writes := foreign_writes+n;
  UPDATE a3_exam_editions SET id=id WHERE id='ed-own'; GET DIAGNOSTICS n=ROW_COUNT; own_writes := own_writes+n;
  UPDATE a3_exam_resources SET id=id WHERE id='res-own'; GET DIAGNOSTICS n=ROW_COUNT; own_writes := own_writes+n;
  UPDATE a3_exam_syllabus SET id=id WHERE id='syl-own'; GET DIAGNOSTICS n=ROW_COUNT; own_writes := own_writes+n;
  UPDATE a3_exam_syllabus_subjects SET id=id WHERE id='sub-own'; GET DIAGNOSTICS n=ROW_COUNT; own_writes := own_writes+n;
  BEGIN
    INSERT INTO a3_sarkari_naukri VALUES ('vac-null', null, 'draft'); vacancy_state := 'UNEXPECTED_OK';
  EXCEPTION WHEN insufficient_privilege THEN vacancy_state := 'REFUSED'; END;
  BEGIN
    INSERT INTO a3_sarkari_naukri VALUES ('vac-self', pg_temp.probe_uid(), 'draft'); vacancy_state := vacancy_state || '/SELF_OK';
  EXCEPTION WHEN others THEN vacancy_state := vacancy_state || '/SELF_FAILED'; END;
  IF foreign_writes <> 0 OR own_writes <> 4 OR vacancy_state <> 'REFUSED/SELF_OK' THEN
    RAISE EXCEPTION 'A3-PROBE-FAILED foreign=% own=% vacancy=%', foreign_writes, own_writes, vacancy_state;
  END IF;
  RAISE EXCEPTION 'IEI-A3-PROBE (rolled back on purpose): OTHER_GRANTS=% FOREIGN_CHILD_WRITES=% OWN_CHILD_WRITES=% VACANCY_NULL_CREATED_BY=%',
    (SELECT count(*) FROM a3_role_permissions WHERE role_id='other-role'), foreign_writes, own_writes, vacancy_state;
END
$probe$;
