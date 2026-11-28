import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(__dirname, "../../..");
const proposal = readFileSync(resolve(root, "supabase/proposed/20261201_content_intern_scope_PROPOSAL.sql"), "utf8");
const probe = readFileSync(resolve(root, "supabase/proposed/20261201_content_intern_scope_PROBE.sql"), "utf8");

describe("content-intern proposal safety", () => {
  it("scopes permission removal by both role and permission ids", () => {
    expect(proposal).toContain("rp.role_id = r.id");
    expect(proposal).toContain("rp.permission_id = p.id");
    expect(proposal).toContain("r.slug = 'content-intern'");
  });
  it("closes vacancy attribution and all four child ownership paths", () => {
    expect(proposal).toContain("created_by = auth.uid() OR current_user_has_permission('edit_any_post')");
    for (const table of ["exam_editions", "exam_resources", "exam_syllabus", "exam_syllabus_subjects"]) {
      expect(proposal).toContain(`e.id = ${table}.exam_id AND e.created_by = auth.uid()`);
    }
  });
  it("never writes auth users and the probe always rolls itself back", () => {
    expect(proposal).not.toContain("auth.users");
    expect(probe).not.toContain("auth.users");
    expect(probe).not.toMatch(/^\s*COMMIT\s*;/im);
    expect(probe).toContain("RAISE EXCEPTION 'IEI-A3-PROBE (rolled back on purpose)");
  });
});
