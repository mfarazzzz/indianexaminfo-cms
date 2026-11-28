import { describe, expect, it } from "vitest";
import { hindiCoverage } from "./hindiCoverage";

describe("Hindi coverage shown to the page editor", () => {
  it("recognizes a Devanagari block", () => {
    expect(hindiCoverage("custom", "<p lang=\"hi\">हिंदी</p>")).toBe("present");
  });
  it("recognizes the bilingual legal fallbacks", () => {
    for (const slug of ["about", "privacy-policy", "disclaimer", "contact"]) {
      expect(hindiCoverage(slug, "")).toBe("fallback");
    }
  });
  it("marks missing Hindi on custom or overridden CMS content", () => {
    expect(hindiCoverage("custom", "English only")).toBe("missing");
    expect(hindiCoverage("about", "English override")).toBe("missing");
  });
});
