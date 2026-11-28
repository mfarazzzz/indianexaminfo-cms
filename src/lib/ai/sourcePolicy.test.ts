import { describe, expect, it } from "vitest";
import { AI_DRAFT_LABEL, hasReviewableAiDraft, quoteInSource, sanitizeAiData, withAiDraftMeta } from "./sourcePolicy";

const source = `Official notice: applications open 01/12/2026 and close 10/12/2026.
Vacancy: 42 posts. Age limit: 18-30 years. Fee: Rs 500.
Apply at https://example.gov.in/apply`;

describe("Batch 16 AI source policy", () => {
  it("accepts only verbatim quotes, including ordered ellipsis fragments", () => {
    expect(quoteInSource("Vacancy: 42 posts.", source)).toBe(true);
    expect(quoteInSource("Vacancy: 42 posts. … Fee: Rs 500.", source)).toBe(true);
    expect(quoteInSource("Vacancy: 99 posts.", source)).toBe(false);
    expect(quoteInSource("", source)).toBe(false);
  });

  it("drops every unsourced fact and keeps sourced facts with their quote", () => {
    const { data, meta } = sanitizeAiData({
      vacancy: 42,
      vacancySourceQuote: "Vacancy: 42 posts.",
      applicationFee: { general: 500 },
      applicationFeeSourceQuote: "Fee: Rs 500.",
      ageLimit: "18-30",
      officialWebsite: "https://invented.example/apply",
      officialWebsiteSourceQuote: "Apply at https://example.gov.in/apply",
      excerpt: "A reviewable summary.",
    }, source);

    expect(data.vacancy).toBe(42);
    expect(data.applicationFee).toEqual({ general: 500 });
    expect(data.ageLimit).toBeUndefined();
    expect(data.officialWebsite).toBeUndefined();
    expect(data.excerpt).toBe("A reviewable summary.");
    expect(meta.sources.vacancy).toBe("Vacancy: 42 posts.");
    expect(meta.droppedFacts).toEqual(expect.arrayContaining(["ageLimit", "officialWebsite"]));
  });

  it("requires a quote on each date/link row rather than accepting a whole unsourced array", () => {
    const { data } = sanitizeAiData({
      dates: [
        { label: "Applications close", date: "2026-12-10", sourceQuote: "close 10/12/2026" },
        { label: "Exam", date: "2027-01-01" },
      ],
      quickLinks: [
        { label: "Apply", url: "https://example.gov.in/apply", sourceQuote: "Apply at https://example.gov.in/apply" },
        { label: "Invented", url: "https://example.gov.in/other", sourceQuote: "Apply at https://example.gov.in/apply" },
      ],
    }, source);

    expect(data.dates).toHaveLength(1);
    expect(data.quickLinks).toHaveLength(1);
  });

  it("labels all surviving output as a review-required draft and fails closed with no source", () => {
    const draft = withAiDraftMeta({ body: "<p>General guidance</p>", vacancy: 42 }, "");
    expect(draft.body).toBe("<p>General guidance</p>");
    expect(draft.vacancy).toBeUndefined();
    expect(draft._aiDraft).toMatchObject({ label: AI_DRAFT_LABEL, reviewRequired: true, sourceProvided: false });
    expect(hasReviewableAiDraft(draft)).toBe(true);
    expect(hasReviewableAiDraft({ _aiDraft: draft._aiDraft })).toBe(false);
  });
});
