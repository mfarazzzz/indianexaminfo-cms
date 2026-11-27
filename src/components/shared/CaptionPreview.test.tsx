/**
 * CaptionPreview.test.tsx — owner batch 12, S3.
 *
 * Two things are pinned here. First, that the card shows what the brief asked for: the exact
 * caption, the /go/{slug} URL, the refusals and the JobPosting gaps. Second — and this is why
 * the last test reads the component's own source — that it CANNOT create a social_posts row.
 * A preview that quietly reserved a row would be exactly the kind of side effect an editor
 * would never look for, so the absence of any service import or client call is asserted, not
 * assumed.
 */
import { describe, it, expect } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { CaptionPreview } from "./CaptionPreview";
import type { VacancyCaptionForm } from "@/lib/social/captionPreview";

const COMPLETE: VacancyCaptionForm = {
  title: "UP Police Constable 2026",
  organization: "UP Police Recruitment Board",
  stateLabel: "Uttar Pradesh",
  vacancyCount: "5244",
  applicationEndDate: "2026-09-15",
  slug: "up-police-constable-2026",
  workflowStatus: "published",
  verifiedAt: "2026-08-13T09:00:00.000Z",
  notificationDate: "2026-08-12",
  applicationStartDate: "2026-08-20",
  officialNotificationUrl: "https://uppbpb.gov.in/notice.pdf",
};

describe("the Telegram preview card", () => {
  it("shows the caption, the /go/ link and the character count", () => {
    render(<CaptionPreview form={COMPLETE} />);
    const text = screen.getByTestId("caption-preview-text").textContent ?? "";
    expect(text).toContain("UP Police Constable 2026");
    expect(text).toContain("5,244 posts");
    expect(screen.getByTestId("caption-preview-url").getAttribute("href"))
      .toBe("https://www.indianexaminfo.com/go/up-police-constable-2026");
    expect(screen.getByText(/\/ 1024 characters$/)).toBeTruthy();
  });

  it("is green only when nothing would block a candidate", () => {
    render(<CaptionPreview form={COMPLETE} />);
    expect(screen.getByTestId("caption-preview-ready")).toBeTruthy();
    expect(screen.queryByTestId("caption-preview-refusals")).toBeNull();
    expect(screen.queryByTestId("caption-preview-gaps")).toBeNull();
  });

  it("lists every refusal in plain words for a draft that is not verified", () => {
    render(<CaptionPreview form={{ ...COMPLETE, workflowStatus: "draft", verifiedAt: null, officialNotificationUrl: null }} />);
    const box = screen.getByTestId("caption-preview-refusals");
    const items = within(box).getAllByRole("listitem").map((li) => li.textContent ?? "");
    expect(items.some((t) => t.includes("not published"))).toBe(true);
    expect(items.some((t) => t.includes("not verified"))).toBe(true);
    expect(screen.queryByTestId("caption-preview-ready")).toBeNull();

    // …and the missing official link is named in the JobPosting list, not silently dropped.
    const gaps = within(screen.getByTestId("caption-preview-gaps")).getAllByRole("listitem")
      .map((li) => li.textContent ?? "");
    expect(gaps.some((t) => t.includes("Official notification URL"))).toBe(true);
  });

  it("says what was left out instead of showing a blank line", () => {
    render(<CaptionPreview form={{ ...COMPLETE, applicationEndDate: null }} />);
    expect(screen.getByTestId("caption-preview-omitted").textContent).toContain("last date");
    expect(screen.getByTestId("caption-preview-text").textContent).not.toContain("Last date");
  });

  it("updates as the form changes — it is live, not a snapshot", () => {
    const { rerender } = render(<CaptionPreview form={COMPLETE} />);
    expect(screen.getByTestId("caption-preview-text").textContent).toContain("5,244 posts");

    rerender(<CaptionPreview form={{ ...COMPLETE, vacancyCount: "12" }} />);
    expect(screen.getByTestId("caption-preview-text").textContent).toContain("12 posts");
    expect(screen.getByTestId("caption-preview-text").textContent).not.toContain("5,244");
  });

  it("offers manual copy only when a saved verified snapshot is supplied", () => {
    const { rerender } = render(<CaptionPreview form={COMPLETE} savedForm={COMPLETE} />);
    for (const platform of ["WhatsApp channel", "Facebook page", "Instagram"]) {
      expect(screen.getByRole("textbox", { name: `${platform} copy`, hidden: true }).getAttribute("readonly")).not.toBeNull();
    }
    rerender(<CaptionPreview form={{ ...COMPLETE, vacancyCount: "12" }} />);
    expect(screen.queryByRole("textbox", { name: "Instagram copy", hidden: true })).toBeNull();
    expect(screen.getByTestId("manual-social-copy").textContent).toContain("No copy-ready post yet");
  });

  it("has no way to write: no service import, no client, no insert", () => {
    const source = readFileSync(resolve(__dirname, "CaptionPreview.tsx"), "utf8");
    expect(source).not.toMatch(/from\s+"@\/services\//);
    expect(source).not.toMatch(/createCandidate|runDueQueue|social_posts/);
    expect(source).not.toContain(".insert(");
    expect(source).not.toContain(".upsert(");
    // The preview itself is the only thing it may import from the social module.
    expect(source).toContain('from "@/lib/social/captionPreview"');
  });
});
