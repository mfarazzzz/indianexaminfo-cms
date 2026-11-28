// @vitest-environment node
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { PGlite } from "@electric-sql/pglite";

const sql = readFileSync(resolve(__dirname, "../../supabase/proposed/20261128_audit_trail_PROPOSAL.sql"), "utf8");
const triggerSection = sql.slice(sql.indexOf("FOREACH t IN ARRAY ARRAY["));

describe("Batch 17 audit proposal", () => {
  it("covers active CMS content tables without touching excluded systems", () => {
    for (const table of ["exams", "exam_editions", "sarkari_naukri", "content_posts", "blog_posts", "categories", "menus", "menu_items", "media", "reader_messages", "exam_resources", "exam_syllabus", "exam_syllabus_subjects", "settings", "roles", "user_profiles", "bulletin_rules", "bulletin_editor_state", "page_traffic", "cms_education_news", "cms_system_config", "taxonomy_nodes", "navigation_revisions"]) {
      expect(triggerSection).toContain(`'${table}'`);
    }
    for (const table of ["ai_providers", "ai_request_logs", "social_config", "social_posts", "entity"]) {
      expect(triggerSection).not.toContain(`'${table}'`);
    }
  });

  it("records semantic actions and sanitizes bodies and secrets", () => {
    expect(sql).toContain("v_action := 'create'");
    expect(sql).toContain("THEN 'publish' ELSE 'verify' END");
    expect(sql).toContain("v_action := 'verify'");
    expect(sql).toContain("v_action := 'delete'");
    expect(sql).toContain("'_redacted', true");
    expect(sql).toContain("'body', 'content', 'html', 'markdown'");
    expect(sql).toContain("public.current_user_role() = 'super-admin'");
    expect(sql).toContain("REVOKE INSERT, UPDATE, DELETE");
  });

  it("executes the sanitizer and redacts nested bodies and credentials", async () => {
    const start = sql.indexOf("CREATE OR REPLACE FUNCTION public.audit_safe_value");
    const end = sql.indexOf("REVOKE ALL ON FUNCTION public.audit_safe_value");
    expect(start).toBeGreaterThanOrEqual(0);
    expect(end).toBeGreaterThan(start);
    const db = new PGlite();
    try {
      await db.exec(sql.slice(start, end));
      const result = await db.query<{ safe: Record<string, unknown> }>(
        "SELECT public.audit_safe_value('{\"body\":\"full article\",\"title\":\"Visible title\",\"nested\":{\"api_key\":\"secret\"}}'::jsonb) AS safe",
      );
      expect(result.rows[0].safe).toEqual({
        body: { _redacted: true, _type: "string", _length: 12 },
        title: "Visible title",
        nested: { api_key: { _redacted: true, _type: "string", _length: 6 } },
      });
    } finally {
      await db.close();
    }
  });
});
