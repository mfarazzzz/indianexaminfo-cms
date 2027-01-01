/**
 * contentRules.test.ts — the required-field gate (Phase 2, step 1b).
 *
 * The line this file defends: the gate says early what the write path says late, and never says
 * anything the write path would not. So the ALWAYS cases are the refusals `createUnifiedContent` /
 * `updateUnifiedContent` and the `content_posts` constraints already raise, and the PUBLISH cases are
 * rows the database happily accepts and the public site then renders wrongly (a hidden FAQ, an
 * unlabelled image). Nothing here is a new opinion about content.
 *
 * And the rule that keeps authors writing: a DRAFT is never blocked by the publish set.
 */
import { describe, expect, it } from "vitest";
import { contentGateIssues, imagesMissingAlt } from "./contentRules";
import type { ContentGateInput } from "./contentRules";

function post(over: Partial<ContentGateInput> = {}): ContentGateInput {
  return {
    title: "UP Police Constable Result 2026",
    slug: "up-police-constable-result-2026",
    contentType: "result",
    status: "draft",
    content: "<p>The result is out.</p>",
    examId: "e1",
    examEntityName: "UP Police Constable",
    faqs: [],
    ...over,
  };
}

const fields = (input: ContentGateInput) => contentGateIssues(input).map((i) => i.field);

describe("what always blocks (mirrors the write path)", () => {
  it("refuses a post with no title", () => {
    expect(fields(post({ title: "   " }))).toContain("title");
  });

  it("refuses a slug it cannot recover", () => {
    // The 02deb62-class row: a Devanagari title auto-slugs to "", which the service then throws on.
    expect(fields(post({ title: "उत्तर प्रदेश पुलिस", slug: "" }))).toContain("slug");
  });

  it("accepts a blank slug when the title can generate one", () => {
    expect(fields(post({ slug: "" }))).not.toContain("slug");
  });

  it("requires an exam link for the exam content family", () => {
    for (const contentType of ["notification", "admit-card", "result", "cutoff"]) {
      expect(fields(post({ contentType, examId: "" })), contentType).toContain("examId");
      expect(fields(post({ contentType, examId: "e1" })), contentType).not.toContain("examId");
    }
  });

  it("does not require an exam link for an article or a blog", () => {
    for (const contentType of ["article", "blog", "news", "opinion", "guide"]) {
      expect(fields(post({ contentType, examId: "" })), contentType).not.toContain("examId");
    }
  });

  it("says the same thing as a draft as it would as a published post", () => {
    expect(fields(post({ title: "", status: "draft" }))).toContain("title");
    expect(fields(post({ title: "", status: "published" }))).toContain("title");
  });
});

describe("what blocks only a publish (the frontend's rules)", () => {
  it("lets a half-written draft through untouched", () => {
    const draft = post({
      status: "draft",
      content: '<p>Drafting</p><img src="https://x.test/a.png">',
      faqs: [{ question: "When?", answer: "TBD" }],
    });
    expect(contentGateIssues(draft)).toEqual([]);
  });

  it("refuses a placeholder FAQ answer, because the site hides it", () => {
    const issues = contentGateIssues(post({
      status: "published",
      faqs: [{ question: "What is the fee?", answer: "Not specified" }],
    }));
    expect(fields(post({ status: "published", faqs: [{ question: "What is the fee?", answer: "Not specified" }] }))).toContain("faq");
    expect(issues[0].message).toMatch(/the site hides them/i);
  });

  it("catches the other bare placeholders the frontend's isMeaningfulFaq drops", () => {
    for (const answer of ["n/a", "NA", "-", "tba", "TBD.", "none", "nil", "   "]) {
      expect(fields(post({ status: "published", faqs: [{ question: "Q?", answer }] })), answer).toContain("faq");
    }
  });

  it("accepts a real answer, including one that merely mentions a placeholder phrase", () => {
    for (const answer of ["₹25 for SC/ST candidates.", "Not specified on the notice; check the official site."]) {
      expect(fields(post({ status: "published", faqs: [{ question: "Q?", answer }] })), answer).not.toContain("faq");
    }
  });

  it("counts how many FAQs it objects to, so the author fixes them in one pass", () => {
    const issues = contentGateIssues(post({
      status: "published",
      faqs: [
        { question: "A?", answer: "Real answer." },
        { question: "B?", answer: "TBD" },
        { question: "C?", answer: "n/a" },
      ],
    }));
    expect(issues).toHaveLength(1);
    expect(issues[0].message).toMatch(/^2 FAQ answers have no fact in it/);
  });

  it("refuses an answer with no question, which cannot render at all", () => {
    expect(fields(post({ status: "published", faqs: [{ question: "  ", answer: "An answer." }] })))
      .toContain("faq");
  });

  it("ignores a fully blank FAQ row rather than nagging about an empty slot", () => {
    expect(fields(post({ status: "published", faqs: [{ question: "", answer: "" }] }))).not.toContain("faq");
  });

  it("refuses a published body carrying an image with no alt text", () => {
    expect(fields(post({ status: "published", content: '<img src="https://x.test/a.png">' })))
      .toContain("contentImages");
  });

  it("flags an alt that is present but empty or whitespace", () => {
    for (const html of ['<img src="a.png" alt="">', '<img src="a.png" alt="   ">', '<img alt=\'\' src="a.png">']) {
      expect(fields(post({ status: "published", content: html })), html).toContain("contentImages");
    }
  });

  it("accepts a described image, whatever the attribute order or quoting", () => {
    for (const html of ['<img src="a.png" alt="Result dashboard screenshot">', "<img alt='Marking scheme' src='a.png'>"]) {
      expect(fields(post({ status: "published", content: html })), html).not.toContain("contentImages");
    }
  });

  it("refuses an exam link whose name has drifted empty (the label and the id must agree)", () => {
    expect(fields(post({ status: "published", examId: "e1", examEntityName: "  " }))).toContain("examEntityName");
  });

  it("does not demand an exam name from a post that has no exam link", () => {
    expect(fields(post({ status: "published", contentType: "article", examId: "", examEntityName: "" })))
      .not.toContain("examEntityName");
  });

  it("passes a complete published article with nothing to say", () => {
    const issues = contentGateIssues(post({
      status: "published",
      content: '<p>Declared on 1 December.</p><img src="https://x.test/a.png" alt="Notice extract">',
      faqs: [{ question: "Where can I check it?", answer: "On uppbpb.gov.in, using your roll number." }],
    }));
    expect(issues).toEqual([]);
  });
});

describe("routing the author to the fix", () => {
  it("names the tab each issue lives on", () => {
    const issues = contentGateIssues(post({
      title: "",
      status: "published",
      content: '<img src="a.png">',
      faqs: [{ question: "Q?", answer: "TBD" }],
    }));
    const byField = Object.fromEntries(issues.map((i) => [i.field, i.tab]));
    expect(byField.title).toBe("content");
    expect(byField.contentImages).toBe("content");
    expect(byField.faq).toBe("seo");
  });

  it("writes each message as the fix, not the complaint", () => {
    for (const issue of contentGateIssues(post({ title: "", status: "published", content: '<img src="a.png">' }))) {
      expect(issue.message.length).toBeGreaterThan(20);
      expect(issue.message).not.toMatch(/^\s*(invalid|error|required)\b/i);
    }
  });
});

describe("imagesMissingAlt", () => {
  it("counts every offending image, not just the first", () => {
    expect(imagesMissingAlt('<p>x</p><img src="a.png"><img src="b.png" alt="ok"><img src="c.png">')).toBe(2);
  });

  it("returns 0 for a body with no images and for an empty body", () => {
    expect(imagesMissingAlt("")).toBe(0);
    expect(imagesMissingAlt("<p>Text only, no pictures.</p>")).toBe(0);
  });

  it("is not fooled by a word containing img", () => {
    expect(imagesMissingAlt("<p>The imaging report is attached.</p>")).toBe(0);
  });
});
