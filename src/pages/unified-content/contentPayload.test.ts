/**
 * contentPayload.test.ts — Phase 2 step 0, design §8 test **T-2** (the golden payload).
 *
 * The design allows step 0 to move code and nothing else: "extract it without changing behaviour
 * (golden test: same input → same object)". So this file does not test business logic — it pins the
 * shape. If a later step adds a mode that renders three fields, the object this form writes must
 * still be identical, and that is exactly what fails here if someone threads mode through the
 * builder.
 *
 * The three load-bearing details, each of which is a bug if "tidied":
 *  • empty string → undefined, because `updateUnifiedContent` skips undefined keys, so `undefined`
 *    means "leave the column alone" and `""` means "write an empty value";
 *  • the slug fallback to `slugify(title)`, which is what a Devanagari title breaks;
 *  • `contentTypeData` and `attachmentUrls` are absent, so an article save cannot overwrite the
 *    structured data a bulletin or radar flow owns.
 */
import { describe, expect, it } from "vitest";
import { CONTENT_DEFAULT_VALUES, buildContentPostPayload, type ContentFormData } from "./contentPayload";
import { EXAM_CONTENT_TYPES } from "@/services/unifiedContentService";

function form(over: Partial<ContentFormData> = {}): ContentFormData {
  return { ...CONTENT_DEFAULT_VALUES, ...over };
}

/** The exact key set the inline object used to produce. A change here is a deliberate act. */
const EXPECTED_KEYS = [
  "slug", "title", "excerpt", "content", "contentType", "section", "postType", "pillar", "status",
  "examId", "examEntityName", "authorId", "authorName", "tags", "seoTitle", "seoDescription",
  "isFeatured", "isBreaking", "isPinned", "publishedAt", "source", "sourceLink",
  "titleHindi", "contentHindi", "quickLinks", "importantDates", "faqs",
];

describe("golden payload", () => {
  it("writes exactly the keys the pre-extraction editor wrote, in nothing else", () => {
    const payload = buildContentPostPayload(form({ title: "X", slug: "x" }));
    expect(Object.keys(payload).sort()).toEqual([...EXPECTED_KEYS].sort());
  });

  it("maps a fully-populated article field for field", () => {
    const payload = buildContentPostPayload(form({
      slug: "up-police-constable-result-2026",
      title: "UP Police Constable Result 2026",
      excerpt: "The result has been declared.",
      content: "<p>Details inside.</p>",
      contentType: "result",
      section: "results",
      postType: "updates",
      pillar: "government-exams",
      status: "published",
      examId: "e1",
      examEntityName: "UP Police Constable",
      authorId: "a1",
      authorName: "Editor",
      tags: "  up police, result ,, 2026 ",
      seoTitle: "UP Police Result",
      seoDescription: "Check your roll number.",
      isFeatured: true,
      isBreaking: false,
      isPinned: true,
      publishedAt: "2026-12-01T09:30",
      source: "Official website",
      sourceLink: "https://uppbpb.gov.in",
      titleHindi: "यूपी पुलिस रिजल्ट",
      contentHindi: "विवरण अंदर है।",
      quickLinks: [{ label: "Download", url: "https://uppbpb.gov.in/r.pdf", isPDF: true, isOfficial: true }],
      importantDates: [{ label: "Declared", date: "2026-12-01", isUrgent: false }],
      faqs: [{ question: "Where?", answer: "On the official site." }],
    }));

    expect(payload).toEqual({
      slug: "up-police-constable-result-2026",
      title: "UP Police Constable Result 2026",
      excerpt: "The result has been declared.",
      content: "<p>Details inside.</p>",
      contentType: "result",
      section: "results",
      postType: "updates",
      pillar: "government-exams",
      status: "published",
      examId: "e1",
      examEntityName: "UP Police Constable",
      authorId: "a1",
      authorName: "Editor",
      tags: ["up police", "result", "2026"],
      seoTitle: "UP Police Result",
      seoDescription: "Check your roll number.",
      isFeatured: true,
      isBreaking: false,
      isPinned: true,
      publishedAt: "2026-12-01T09:30",
      source: "Official website",
      sourceLink: "https://uppbpb.gov.in",
      titleHindi: "यूपी पुलिस रिजल्ट",
      contentHindi: "विवरण अंदर है।",
      quickLinks: [{ label: "Download", url: "https://uppbpb.gov.in/r.pdf", isPDF: true, isOfficial: true }],
      importantDates: [{ label: "Declared", date: "2026-12-01", isUrgent: false }],
      faqs: [{ question: "Where?", answer: "On the official site." }],
    });
  });

  it("sends an untouched new record as blanks-omitted, not blanks-written", () => {
    const payload = buildContentPostPayload(form());
    expect(payload).toEqual({
      slug: "",
      title: "",
      contentType: "article",
      status: "draft",
      tags: [],
      isFeatured: false,
      isBreaking: false,
      isPinned: false,
      quickLinks: [],
      importantDates: [],
      faqs: [],
      excerpt: undefined, content: undefined, section: undefined, postType: undefined,
      pillar: undefined, examId: undefined, examEntityName: undefined, authorId: undefined,
      authorName: undefined, seoTitle: undefined, seoDescription: undefined,
      publishedAt: undefined, source: undefined, sourceLink: undefined,
      titleHindi: undefined, contentHindi: undefined,
    });
    // The distinction the editor depends on: cleared optional fields are absent from the UPDATE.
    expect("section" in payload && payload.section).toBeUndefined();
  });

  it("never invents values for the columns this screen does not render", () => {
    const payload = buildContentPostPayload(form({ title: "An article" }));
    expect(payload).not.toHaveProperty("contentTypeData");
    expect(payload).not.toHaveProperty("attachmentUrls");
    expect(payload).not.toHaveProperty("views");
    expect(payload).not.toHaveProperty("id");
  });
});

describe("slug handling (the 02deb62-class failure)", () => {
  it("keeps an explicit slug even when the title would slug differently", () => {
    expect(buildContentPostPayload(form({ title: "UP Police Result", slug: "up-police-answer" })).slug)
      .toBe("up-police-answer");
  });

  it("falls back to the title when the field is blank", () => {
    expect(buildContentPostPayload(form({ title: "UP Police Constable Result 2026", slug: "" })).slug)
      .toBe("up-police-constable-result-2026");
  });

  /** A Devanagari title has no ASCII slug to derive, so the builder yields "" — it must NOT
   *  fabricate one, and it must NOT throw: the gate (`lib/editor/contentRules.ts`) is what stops
   *  the save with a message that tells the author to type a slug. */
  it("yields an empty slug for a title it cannot transliterate, leaving the refusal to the gate", () => {
    const payload = buildContentPostPayload(form({ title: "उत्तर प्रदेश पुलिस", slug: "" }));
    expect(payload.slug).toBe("");
  });

  it("trims whitespace so a pasted slug with a trailing space still matches the DB check", () => {
    expect(buildContentPostPayload(form({ title: "x", slug: "  up-police  " })).slug).toBe("up-police");
  });
});

describe("tags", () => {
  it("splits, trims and drops empties", () => {
    expect(buildContentPostPayload(form({ tags: "upsc, , prelims,, 2026 " })).tags)
      .toEqual(["upsc", "prelims", "2026"]);
  });

  it("turns a blank field into an empty array rather than [\"\"]", () => {
    expect(buildContentPostPayload(form({ tags: "" })).tags).toEqual([]);
  });
});

describe("one builder for every content type (rule M-3)", () => {
  it("produces the same shape for an exam post as for a blog post", () => {
    const base = { title: "Same", slug: "same" };
    for (const contentType of EXAM_CONTENT_TYPES) {
      const examPost = buildContentPostPayload(form({ ...base, contentType }));
      const blogPost = buildContentPostPayload(form({ ...base, contentType: "blog" }));
      expect(Object.keys(examPost).sort()).toEqual(Object.keys(blogPost).sort());
      expect(examPost.contentType).toBe(contentType);
    }
  });
});
