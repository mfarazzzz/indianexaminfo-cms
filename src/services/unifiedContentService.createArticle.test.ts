/**
 * Regression test — super-admin creates a Hindi article with FAQs.
 *
 * Owner bug (2026-12-31): creating an article (or any news/blog/guide/opinion
 * content) from the unified editor ALWAYS failed at the database:
 *   content_posts.pillar           is `pillar_type NOT NULL` (no default) and
 *   content_posts.exam_entity_name is `text NOT NULL DEFAULT ''`,
 * but createUnifiedContent sent explicit NULLs for both whenever no exam was
 * linked — and an article must NOT be linked to an exam (the public generic
 * readers filter `.is("exam_id", null)`). Every "Create" click died with a raw
 * not-null-violation toast. A third failure hid in plain sight: the auto-slug
 * is built with ASCII-only slugify(), so a Devanagari title yields "" — the
 * row then either violates slug's NOT NULL/UNIQUE or ships an empty URL slug.
 *
 * The service must therefore derive a valid pillar (article-family content
 * lives on the site's "news" pillar — same rule as publicBulletinService and
 * the blog_posts→content_posts migration), never null out exam_entity_name,
 * and reject a missing slug with a readable message BEFORE touching the DB.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const insert = vi.fn();
const fromCalls: string[] = [];

vi.mock("@/lib/supabase/client", () => ({
  db: {
    from(table: string) {
      fromCalls.push(table);
      return {
        insert(payload: unknown) {
          insert(payload);
          return {
            select() {
              return {
                async single() {
                  return {
                    data: { id: "new-post-1", ...(payload as Record<string, unknown>) },
                    error: null,
                  };
                },
              };
            },
          };
        },
      };
    },
  },
}));

import { createUnifiedContent } from "./unifiedContentService";

/** Exactly what UnifiedContentEditorPage.onSubmit sends for a brand-new
 *  Hindi article with FAQs, no exam link, no explicit author. */
const HINDI_ARTICLE_PAYLOAD = {
  slug: "up-cm-kamal-yojana",
  title: "मुख्यमंत्री कर्मशील आत्मनिर्भर महिला लाभ योजना (CM Kamal Yojana)",
  contentHindi: "<p>₹20,000 अनुदान और ₹10 लाख ब्याज-मुक्त लोन…</p>",
  contentType: "article" as const,
  status: "draft" as const,
  faqs: [
    { question: "सीएम कमल योजना क्या है?", answer: "उत्तर प्रदेश की महिलाओं के लिए ₹20,000 अनुदान और ब्याज-मुक्त लोन की योजना।" },
    { question: "आवेदन कैसे करें?", answer: "आधिकारिक पोर्टल cmkamal.up.gov.in पर निःशुल्क आवेदन करें।" },
  ],
  tags: ["cm-kamal-yojana", "up-scheme"],
};

beforeEach(() => {
  insert.mockReset();
  fromCalls.length = 0;
});

describe("createUnifiedContent — unlinked article (the owner's failing save)", () => {
  it("never sends NULL for the NOT NULL columns pillar / exam_entity_name", async () => {
    await createUnifiedContent(HINDI_ARTICLE_PAYLOAD);
    expect(insert).toHaveBeenCalledTimes(1);
    const row = insert.mock.calls[0][0] as Record<string, unknown>;
    // Articles live on the site's "news" pillar (publicBulletinService precedent).
    expect(row.pillar).toBe("news");
    // NOT NULL DEFAULT '' — an explicit null violates it, the default only
    // applies when the column is omitted; '' is the value the migrated rows carry.
    expect(row.exam_entity_name).toBe("");
    // The FAQs and Hindi body must survive untouched.
    expect(row.faqs).toHaveLength(2);
    expect(row.content_hindi).toContain("₹20,000");
  });

  it("rejects an empty slug (Hindi title + ASCII-only auto-slug) with a readable error, before any DB call", async () => {
    await expect(
      createUnifiedContent({ ...HINDI_ARTICLE_PAYLOAD, slug: "" }),
    ).rejects.toThrow(/slug/i);
    expect(insert).not.toHaveBeenCalled();
    expect(fromCalls).toHaveLength(0);
  });

  it("rejects exam-family content without an exam link instead of hitting a raw not-null error", async () => {
    await expect(
      createUnifiedContent({
        slug: "some-exam-notification",
        title: "Some Exam Notification",
        contentType: "notification",
      }),
    ).rejects.toThrow(/exam/i);
    expect(insert).not.toHaveBeenCalled();
  });

  it("keeps an explicitly chosen pillar instead of forcing 'news'", async () => {
    await createUnifiedContent({ ...HINDI_ARTICLE_PAYLOAD, pillar: "government-exam" });
    const row = insert.mock.calls[0][0] as Record<string, unknown>;
    expect(row.pillar).toBe("government-exam");
  });
});
