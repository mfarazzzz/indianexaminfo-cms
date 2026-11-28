import { beforeEach, describe, expect, it, vi } from "vitest";
import { aiGenerateForModule } from "@/lib/modules/moduleAI";
import { autoFillContentPost } from "./autofill";
import { AI_DRAFT_LABEL } from "./sourcePolicy";

vi.mock("@/lib/ai/aiFillClient", () => ({ generateText: vi.fn() }));
vi.mock("@/lib/ai/allowedOptions", () => ({
  loadAllowedOptions: vi.fn().mockResolvedValue({ categories: [], regions: [], entityTypes: [], selectionModels: [] }),
  formatOptionsForPrompt: vi.fn().mockReturnValue(""),
}));

import { generateText } from "./aiFillClient";

const context = {
  identity: { name: "Example Exam", shortName: "EX", officialWebsite: "" },
  edition: null,
} as any;

describe("Batch 16 module and legacy AI provenance", () => {
  beforeEach(() => vi.mocked(generateText).mockReset());

  it("drops module facts when no source text was supplied but keeps reviewable open text", async () => {
    vi.mocked(generateText).mockResolvedValue(JSON.stringify({ body: "<p>General draft</p>", releaseDate: "2026-12-01", totalMarks: 100 }));
    const result = await aiGenerateForModule("admit-card", "Example Exam", 2026, context);
    expect(result.body).toBe("<p>General draft</p>");
    expect(result.releaseDate).toBeUndefined();
    expect(result.totalMarks).toBeUndefined();
    expect(result._aiDraft).toMatchObject({ label: AI_DRAFT_LABEL, reviewRequired: true });
  });

  it("keeps a module fact only when its quote is verbatim in the supplied source", async () => {
    vi.mocked(generateText).mockResolvedValue(JSON.stringify({ body: "<p>Draft</p>", releaseDate: "2026-12-01", releaseDateSourceQuote: "Admit card releases 01/12/2026" }));
    const result = await aiGenerateForModule("admit-card", "Example Exam", 2026, context, "Admit card releases 01/12/2026.");
    expect(result.releaseDate).toBe("2026-12-01");
    expect((result._aiDraft as any).sources.releaseDate).toBe("Admit card releases 01/12/2026");
  });

  it("drops unsourced dates from pasted JSON content drafts without calling a provider", async () => {
    const result = await autoFillContentPost(JSON.stringify({
      title: "Draft update",
      content: "<p>Reviewable text</p>",
      importantDates: [{ label: "Exam", date: "2027-01-01" }],
    }));
    expect(result.title).toBe("Draft update");
    expect(result.content).toBe("<p>Reviewable text</p>");
    expect(result.importantDates).toBeUndefined();
    expect(result._aiDraft).toMatchObject({ label: AI_DRAFT_LABEL, reviewRequired: true });
    expect(generateText).not.toHaveBeenCalled();
  });
});
