import { describe, expect, it } from "vitest";
import { postProcessExtraction } from "./noticePipeline";
import { buildReviewRows } from "@/components/entrance-exams/noticeReview";

const opts = { categories: [], regions: [], entityTypes: [], selectionModels: [] };
const source = "Conducting body: UPSC\nTotal posts: 100\nExam date: 27.11.2026\nhttps://official.example/result";

describe("Batch 15 — every filled value has a source quote", () => {
  it("drops fields, dates, references and vacancy values with no quote", () => {
    const result = postProcessExtraction({
      fields: {
        conductingBody: { value: "UPSC", confidence: 0.9, sourceQuote: "Conducting body: UPSC" },
        name: { value: "Invented exam", confidence: 0.9, sourceQuote: "" },
      },
      dates: [
        { label: "Exam", dateText: "27.11.2026", kind: "exam_written", confidence: 0.9, sourceQuote: "Exam date: 27.11.2026" },
        { label: "Result", dateText: "28.11.2026", kind: "result", confidence: 0.9, sourceQuote: "" },
      ],
      references: [{ label: "Old notice", dateText: "01.01.2026", sourceQuote: "" }],
      vacancy: { total: 100, sourceQuote: "" },
    }, opts, source, 2026);
    expect(Object.keys(result.fields)).toEqual(["conductingBody"]);
    expect(result.rows.map((r) => r.label)).toEqual(["Exam"]);
    expect(result.references).toEqual([]);
    expect(result.vacancy).toBeUndefined();
    expect(result.rejected).toContainEqual({ label: "Result", reason: "no source quote was supplied" });
  });

  it("uses the attested URL as an important link's source quote", () => {
    const result = postProcessExtraction({
      important_links: [{ label: "Result", url: "https://official.example/result", kind: "result" }],
    }, opts, source, 2026);
    expect(result.importantLinks?.[0].sourceQuote).toBe("https://official.example/result");
  });

  it("never default-accepts any proposed value before a human choice", () => {
    const result = postProcessExtraction({
      fields: { conductingBody: { value: "UPSC", confidence: 0.99, sourceQuote: "Conducting body: UPSC" } },
      dates: [{ label: "Exam", dateText: "27.11.2026", kind: "exam_written", confidence: 0.99, sourceQuote: "Exam date: 27.11.2026" }],
    }, opts, source, 2026);
    const rows = buildReviewRows(result, {}, []);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((row) => row.defaultAccept === false)).toBe(true);
  });
});
