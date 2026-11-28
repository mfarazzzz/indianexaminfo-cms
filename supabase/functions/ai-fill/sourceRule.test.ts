import { describe, expect, it } from "vitest";
import { validateAnswer, type AllowedOptionsServer } from "./templates";
import { postProcessExtraction } from "../../../src/lib/ai/noticePipeline";

const opts: AllowedOptionsServer = {
  categories: [{ slug: "engineering", name: "Engineering" }],
  regions: [{ slug: "up", label: "Uttar Pradesh" }],
  entityTypes: ["exam"],
  selectionModels: ["written-exam"],
};
const source = "Category engineering. Applications close 10/12/2026. Vacancy: 42 posts. Apply https://example.gov.in/apply";

describe("Batch 16 server-side notice source rule", () => {
  it("drops fields, dates, vacancy and links that are not supported by the source", () => {
    const result = validateAnswer({
      fields: {
        categorySlug: { value: "engineering", confidence: 1, sourceQuote: "Category engineering." },
        conductingBody: { value: "Invented Board", confidence: 1, sourceQuote: "INVENTED LINE" },
      },
      dates: [
        { label: "Applications close", dateText: "10/12/2026", type: "application_end", kind: "registration_end", confidence: 1, sourceQuote: "Applications close 10/12/2026." },
        { label: "Exam", dateText: "01/01/2027", type: "exam_written", kind: "exam_written", confidence: 1, sourceQuote: "INVENTED DATE LINE" },
      ],
      vacancy: { total: 42, sourceQuote: "Vacancy: 42 posts.", posts: [] },
      important_links: [
        { label: "Apply", url: "https://example.gov.in/apply", kind: "apply" },
        { label: "Invented", url: "https://example.gov.in/invented", kind: "other" },
      ],
    }, opts, source);
    const content = result.content as any;
    expect(content.fields.categorySlug.value).toBe("engineering");
    expect(content.fields.conductingBody.value).toBe("");
    expect(content.dates).toHaveLength(1);
    expect(content.vacancy.total).toBe(42);
    expect(content.important_links).toHaveLength(1);
    expect(result.issues.some((issue) => issue.detail.includes("fact dropped"))).toBe(true);
  });

  it("drops a bare vacancy number because it cannot carry a quote", () => {
    const result = validateAnswer({ fields: {}, dates: [], vacancy: 42 }, opts, source);
    expect((result.content as any).vacancy).toBeUndefined();
  });

  it("agrees with the CMS client pipeline on supported and invented facts", () => {
    const answer = {
      fields: {
        categorySlug: { value: "engineering", confidence: 1, sourceQuote: "Category engineering." },
        conductingBody: { value: "Invented Board", confidence: 1, sourceQuote: "INVENTED LINE" },
      },
      dates: [
        { label: "Applications close", dateText: "10/12/2026", type: "application_end", kind: "registration_end", confidence: 1, sourceQuote: "Applications close 10/12/2026." },
        { label: "Exam", dateText: "01/01/2027", type: "exam_written", kind: "exam_written", confidence: 1, sourceQuote: "INVENTED DATE LINE" },
      ],
      vacancy: { total: 42, sourceQuote: "Vacancy: 42 posts.", posts: [] },
      important_links: [
        { label: "Apply", url: "https://example.gov.in/apply", kind: "apply" },
        { label: "Invented", url: "https://example.gov.in/invented", kind: "other" },
      ],
    };
    const client = postProcessExtraction(answer, opts, source, 2026);
    const server = validateAnswer(answer, opts, source).content as any;
    const project = (fields: string[], dates: number, vacancy: number | undefined, links: string[]) => ({
      fields: fields.sort(), dates, vacancy, links: links.sort(),
    });

    expect(project(
      Object.keys(client.fields),
      client.rows.length,
      client.vacancy?.total ?? undefined,
      (client.importantLinks ?? []).map((link) => link.url),
    )).toEqual(project(
      Object.keys(server.fields).filter((key) => server.fields[key].value),
      server.dates.length,
      server.vacancy?.total,
      server.important_links.map((link: { url: string }) => link.url),
    ));
  });
});
