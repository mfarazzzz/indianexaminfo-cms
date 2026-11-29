import { describe, expect, it } from "vitest";
import { radarPrefillFrom } from "./prefill";

describe("radar draft prefill", () => {
  it("carries only source facts into the existing human draft flow", () => {
    const params = new URLSearchParams({
      sourceUrl: "https://ssc.gov.in/notice.pdf",
      title: "SSC CGL 2026 Admit Card",
      pillar: "government-exam",
      radarType: "admit_card",
      status: "published",
      verified: "true",
    });
    const prefill = radarPrefillFrom(params);
    expect(prefill).toEqual({
      sourceUrl: "https://ssc.gov.in/notice.pdf",
      title: "SSC CGL 2026 Admit Card",
      pillar: "government-exam",
      type: "admit_card",
    });
    expect(prefill).not.toHaveProperty("status");
    expect(prefill).not.toHaveProperty("verified");
  });

  it("rejects unsafe URLs and unknown pillars", () => {
    const prefill = radarPrefillFrom(new URLSearchParams({
      sourceUrl: "javascript:alert(1)",
      title: "Unsafe",
      pillar: "social",
    }));
    expect(prefill.sourceUrl).toBe("");
    expect(prefill.pillar).toBeNull();
    expect(radarPrefillFrom(new URLSearchParams({ sourceUrl: "https://user:pass@ssc.gov.in/notice.pdf" })).sourceUrl).toBe("");
  });
});
