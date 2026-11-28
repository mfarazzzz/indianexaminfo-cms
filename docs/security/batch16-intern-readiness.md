# Batch 16 — intern readiness re-check

Read-only live counts on 28 Nov 2026:

```json
{
  "intern_users": 0,
  "intern_grants": 7,
  "intern_permission_slugs": [
    "create_exam",
    "create_post",
    "edit_any_exam",
    "edit_any_post",
    "edit_own_post",
    "handle_messages",
    "upload_media"
  ],
  "vacancy_null_created_by": 361,
  "exam_null_created_by": 398,
  "exam_editions": 412,
  "exam_resources": 2,
  "exam_syllabus": 6,
  "exam_syllabus_subjects": 44
}
```

The rollback-proof probe was run as one statement and ended with its intentional exception:

```text
P0001: IEI-A3-PROBE (rolled back on purpose):
OTHER_GRANTS=2
FOREIGN_CHILD_WRITES=0
OWN_CHILD_WRITES=4
VACANCY_NULL_CREATED_BY=REFUSED/SELF_OK
```

A post-probe read confirmed the persistent state was unchanged: `intern_users=0`, `intern_grants=7`, `vacancy_null_created_by=361`, `exam_null_created_by=398`, and `staff_insert_sarkari` still exists.

**Readiness:** probe-safe, but not yet apply-safe because the proposal's required fresh snapshot/backup was not verified. No SQL was applied.
