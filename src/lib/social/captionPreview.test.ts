/**
 * captionPreview.test.ts — owner batch 12, S2/S3.
 *
 * The preview exists so an editor can see the post BEFORE a row is published and verified.
 * That makes one property load-bearing: the text on the card must be the text the queue
 * would send. So the first assertion below is not "the caption looks right" but "the caption
 * IS buildVacancyCaption's output" — the same pure builder social-candidate calls.
 *
 * The refusals are the second half: a preview that only ever looks pretty would be worse than
 * no preview, so every reason social-candidate refuses a row is named here, and the JobPosting
 * list comes from JOBPOSTING_GATES rather than a second hand-kept copy.
 */
import { describe, it, expect } from "vitest";
import { previewVacancyCaption, previewManualSocialCopy, type VacancyCaptionForm } from "./captionPreview";
import { buildVacancyCaption, TELEGRAM_CAPTION_MAX } from "../../../supabase/functions/_shared/social.ts";
import { JOBPOSTING_GATES } from "@/lib/utils/vacancyBulkOps";

const SITE = "https://www.indianexaminfo.com";

const COMPLETE: VacancyCaptionForm = {
  title: "UP Police Constable 2026",
  organization: "UP Police Recruitment Board",
  stateLabel: "Uttar Pradesh",
  vacancyCount: "5,244",
  applicationEndDate: "2026-09-15",
  slug: "up-police-constable-2026",
  workflowStatus: "published",
  verifiedAt: "2026-08-13T09:00:00.000Z",
  notificationDate: "2026-08-12",
  applicationStartDate: "2026-08-20",
  officialNotificationUrl: "https://uppbpb.gov.in/notice.pdf",
};

const form = (over: Partial<VacancyCaptionForm> = {}): VacancyCaptionForm => ({ ...COMPLETE, ...over });

describe("the preview IS the caption the queue would send", () => {
  it("equals buildVacancyCaption's output for the same columns", () => {
    const preview = previewVacancyCaption(form());
    const expected = buildVacancyCaption({
      title: COMPLETE.title,
      organization: COMPLETE.organization,
      stateLabel: COMPLETE.stateLabel,
      vacancyCount: 5244,
      applicationEndDate: COMPLETE.applicationEndDate,
      pageUrl: `${SITE}/go/${COMPLETE.slug}`,
    });
    expect(preview.caption).toBe(expected);
    expect(preview.caption).toContain("<b>UP Police Constable 2026</b>");
    expect(preview.caption).toContain("5,244 posts");
    expect(preview.caption).toContain("Last date:");
  });

  it("links to the frontend's /go/{slug} resolver, never a guessed reader path", () => {
    const preview = previewVacancyCaption(form());
    expect(preview.landingUrl).toBe(`${SITE}/go/up-police-constable-2026`);
    // The CMS holds no pillar→segment fact, so no reader path may be invented here.
    expect(preview.landingUrl).not.toContain("/sarkari-naukri/");
    expect(preview.caption).toContain(preview.landingUrl);
  });

  it("lower-cases and trims the slug exactly as goResolverUrl does", () => {
    expect(previewVacancyCaption(form({ slug: "  UP-Police-Constable-2026  " })).landingUrl)
      .toBe(`${SITE}/go/up-police-constable-2026`);
  });

  it("escapes Telegram HTML in the values instead of passing markup through", () => {
    const preview = previewVacancyCaption(form({ title: "A & B <b>Recruitment</b>" }));
    expect(preview.caption).toContain("A &amp; B &lt;b&gt;Recruitment&lt;/b&gt;");
    expect(preview.caption).not.toContain("<b>Recruitment");
  });

  it("clips at the caption limit and says so", () => {
    const preview = previewVacancyCaption(form({ title: "T".repeat(TELEGRAM_CAPTION_MAX + 50) }));
    expect(preview.length).toBe(TELEGRAM_CAPTION_MAX);
    expect(preview.truncated).toBe(true);
    expect(preview.caption.endsWith("…")).toBe(true);
  });
});

describe("what the caption leaves out, it never invents", () => {
  it("omits the last-date line when the column is empty", () => {
    const preview = previewVacancyCaption(form({ applicationEndDate: null }));
    expect(preview.caption).not.toContain("Last date");
    expect(preview.omitted).toContain("last date");
    expect(preview.caption).not.toMatch(/null|undefined|Invalid Date/);
  });

  it("treats 0 and an empty post count the same — no '0 posts' line", () => {
    for (const vacancyCount of ["", "0", null]) {
      const preview = previewVacancyCaption(form({ vacancyCount }));
      expect(preview.caption, `count=${String(vacancyCount)}`).not.toContain("posts");
      expect(preview.omitted).toContain("post count");
    }
  });

  it("names every empty caption field in the omitted list", () => {
    const preview = previewVacancyCaption({
      ...form(),
      title: "", organization: "", stateLabel: "", vacancyCount: "", applicationEndDate: null,
    });
    expect(preview.omitted).toEqual(["title", "organisation", "state", "post count", "last date"]);
  });
});

describe("the refusals are the ones social-candidate actually applies", () => {
  it("reports nothing blocking for a published, verified, real row", () => {
    expect(previewVacancyCaption(form()).refusals).toEqual([]);
  });

  it("names an unpublished row and an unverified row separately", () => {
    const draft = previewVacancyCaption(form({ workflowStatus: "draft" }));
    expect(draft.refusals.some((r) => r.includes("not published"))).toBe(true);
    expect(draft.refusals.some((r) => r.includes("not verified"))).toBe(false);

    const unverified = previewVacancyCaption(form({ verifiedAt: null }));
    expect(unverified.refusals.some((r) => r.includes("not verified"))).toBe(true);
    expect(unverified.refusals.some((r) => r.includes("not published"))).toBe(false);
  });

  it("refuses reference test content and says it in words", () => {
    const preview = previewVacancyCaption(form({ slug: "zz-test-police" }));
    expect(preview.refusals.some((r) => r.includes("Reference test content is never posted"))).toBe(true);
  });

  it("refuses a row with no slug, because the post would have nothing to link to", () => {
    const preview = previewVacancyCaption(form({ slug: "" }));
    expect(preview.landingUrl).toBe("");
    expect(preview.refusals.some((r) => r.includes("no slug yet"))).toBe(true);
  });

  it("refuses a row with no title", () => {
    expect(previewVacancyCaption(form({ title: "" })).refusals.some((r) => r.includes("no title"))).toBe(true);
  });
});

describe("manual copy for three platforms", () => {
  it("uses the same checked structured facts without Telegram markup", () => {
    const posts = previewManualSocialCopy(form(), SITE);
    expect(posts.map((p) => p.platform)).toEqual(["WhatsApp channel", "Facebook page", "Instagram"]);
    for (const post of posts) {
      expect(post.text).toContain("UP Police Constable 2026");
      expect(post.text).toContain("5,244 posts");
      expect(post.text).toContain(`${SITE}/go/${COMPLETE.slug}`);
      expect(post.text).not.toContain("<b>");
      expect(post.imageGuidance).toMatch(/\d+ × \d+ px/);
    }
    expect(posts[2].imageGuidance).toContain("not clickable");
  });

  it.each([{ verifiedAt: null }, { workflowStatus: "draft" }, { officialNotificationUrl: null }, { slug: "zz-test-x" }])("refuses unchecked or reference data (%j)", (over) => {
    expect(previewManualSocialCopy(form(over), SITE)).toEqual([]);
  });

  it("omits missing facts rather than making them up", () => {
    const posts = previewManualSocialCopy(form({ vacancyCount: null, applicationEndDate: null }), SITE);
    expect(posts[0].text).not.toMatch(/posts|Last date|undefined|null/);
  });

  it("restores literal field characters without interpreting nested HTML", () => {
    const posts = previewManualSocialCopy(form({ title: "A & B <b>Recruitment</b>" }), SITE);
    expect(posts[0].text).toContain("A & B <b>Recruitment</b>");
  });
});

describe("the JobPosting checklist comes from JOBPOSTING_GATES, not a second copy", () => {
  it("lists exactly the gates this form leaves empty, in checklist order", () => {
    const preview = previewVacancyCaption(form({
      notificationDate: null, applicationStartDate: null, officialNotificationUrl: null, verifiedAt: null,
    }));
    expect(preview.gaps).toEqual(JOBPOSTING_GATES
      .filter((g) => ["notification_date", "application_start_date", "official_notification_url", "__verified__"].includes(g.column))
      .map((g) => g.label));
  });

  it("is empty only when every gate is filled — including the two no text can supply", () => {
    expect(previewVacancyCaption(form()).gaps).toEqual([]);
    const noLink = previewVacancyCaption(form({ officialNotificationUrl: null }));
    expect(noLink.gaps).toHaveLength(1);
    expect(noLink.gaps[0]).toContain("Official notification URL");
  });
});
