/**
 * captionPreview.ts — owner batch 12, S2. "Preview caption": what the Telegram post WOULD be.
 *
 * THE PROBLEM. The only way to see a caption was to publish and verify a vacancy, wait for
 * social-candidate to queue a draft, and open the Social queue page. That is far too late to
 * notice that the last date is missing, the state label is blank, or the row is still a draft
 * — and the queue is empty, so there was nothing to look at anyway.
 *
 * THE RULE THIS MODULE KEEPS. It does not re-implement the caption. It imports
 * `buildVacancyCaption`, `goResolverUrl` and `testContentRefusal` from
 * `supabase/functions/_shared/social.ts` — the SAME pure module both Edge Functions bundle —
 * so the text on this card and the text in a real post cannot drift. That module is
 * deliberately Deno-free ("No Deno APIs here, so the unit tests … import it directly"), which
 * is what makes it usable in the browser as well.
 *
 * THE URL, STATED HONESTLY. The CMS holds no public URL of its own: the pillar → segment fact
 * lives in the frontend only, which is why a candidate's URL is the frontend's `/go/{slug}`
 * resolver. social-candidate follows that redirect once and stores the final page. A preview
 * cannot follow a redirect without a network call, so it shows the `/go/{slug}` address the
 * post actually carries — never a guessed `/sarkari-naukri/...` path.
 *
 * WHAT IT WRITES. Nothing. There is no client, no insert and no service call in this file: it
 * takes form values in and returns strings. A preview can never create a `social_posts` row.
 */
import {
  buildVacancyCaption, goResolverUrl, testContentRefusal, TELEGRAM_CAPTION_MAX,
} from "../../../supabase/functions/_shared/social.ts";
import { JOBPOSTING_GATES } from "@/lib/utils/vacancyBulkOps";
import { SITE } from "@/config/site";

/** The form values a vacancy editor already holds. Nothing here is read from the database. */
export interface VacancyCaptionForm {
  title: string;
  organization: string;
  /** The region LABEL ("Uttar Pradesh"), never the slug — social-candidate looks it up too. */
  stateLabel: string;
  /** Raw input; may be "5,244" or empty. Only digits are used, and 0 is the same as empty. */
  vacancyCount: string | number | null;
  applicationEndDate: string | null;
  slug: string;
  workflowStatus: string;
  verifiedAt: string | null;
  notificationDate?: string | null;
  applicationStartDate?: string | null;
  officialNotificationUrl?: string | null;
}

export interface ManualSocialCopy {
  platform: "WhatsApp channel" | "Facebook page" | "Instagram";
  text: string;
  imageGuidance: string;
}

/** Manual copy uses the same structured caption, never notice prose or an AI completion. */
export function previewManualSocialCopy(form: VacancyCaptionForm, siteUrl = SITE.frontendUrl): ManualSocialCopy[] {
  const preview = previewVacancyCaption(form, siteUrl);
  if (preview.refusals.length || preview.truncated || !form.officialNotificationUrl?.trim()) return [];
  const text = preview.caption.replace(/<\/?b>/g, "")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
  return [
    { platform: "WhatsApp channel", text, imageGuidance: "Suggested image: 1080 × 1080 px. Use only checked facts; include the source and last date only when present." },
    { platform: "Facebook page", text, imageGuidance: "Suggested image: 1200 × 630 px. Check phone cropping and keep essential text away from the edges." },
    { platform: "Instagram", text, imageGuidance: "Suggested feed image: 1080 × 1350 px; story: 1080 × 1920 px. Caption URLs are not clickable: set and check the reader link in your profile before posting." },
  ];
}

export interface CaptionPreview {
  /** The exact text social-publish would send, Telegram HTML included. */
  caption: string;
  /** The address the post carries: the frontend's /go/{slug} resolver. */
  landingUrl: string;
  /** Hard reasons social-candidate would REFUSE this row. Empty means it would be queued. */
  refusals: string[];
  /** JobPosting checklist items this row still leaves empty, verbatim from JOBPOSTING_GATES. */
  gaps: string[];
  /** Lines the caption does not carry because the field is empty — omitted, never invented. */
  omitted: string[];
  /** True when the caption hit Telegram's caption limit and was clipped. */
  truncated: boolean;
  /** caption.length / TELEGRAM_CAPTION_MAX, for the "812 / 1024" line. */
  length: number;
  limit: number;
}

/** What the form says about each checklist column. `__verified__` is the stamp, not a field. */
const GATE_FORM_VALUE: Record<string, keyof VacancyCaptionForm> = {
  notification_date: "notificationDate",
  application_start_date: "applicationStartDate",
  application_end_date: "applicationEndDate",
  official_notification_url: "officialNotificationUrl",
};

/** Digits only, so "5,244" and 5244 mean the same thing and "" means none. */
function countOf(value: string | number | null | undefined): number | null {
  const digits = String(value ?? "").replace(/[^0-9]/g, "");
  if (!digits) return null;
  const n = Number(digits);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * Build the preview for one form state.
 *
 * `siteUrl` is injectable so a test can pin the host; in the CMS it is SITE.frontendUrl, the
 * same origin the functions are configured with (PUBLIC_SITE_URL).
 */
export function previewVacancyCaption(
  form: VacancyCaptionForm,
  siteUrl: string = SITE.frontendUrl,
): CaptionPreview {
  const slug = (form.slug ?? "").trim().toLowerCase();
  const landingUrl = goResolverUrl(siteUrl, slug);
  const count = countOf(form.vacancyCount);
  const title = (form.title ?? "").trim();
  const organization = (form.organization ?? "").trim();
  const stateLabel = (form.stateLabel ?? "").trim();
  const endDate = (form.applicationEndDate ?? "").trim() || null;

  const caption = buildVacancyCaption({
    title,
    organization,
    stateLabel,
    vacancyCount: count,
    applicationEndDate: endDate,
    pageUrl: landingUrl,
  });

  const refusals: string[] = [];
  if (!siteUrl) {
    refusals.push("No site URL is configured, so no landing URL could be built.");
  }
  if (!slug) {
    refusals.push("There is no slug yet: a post links to /go/{slug}, so it would have nothing to link to.");
  }
  const testRefusal = testContentRefusal({ slug, landingUrl });
  if (testRefusal) {
    refusals.push(`Reference test content is never posted (${testRefusal}).`);
  }
  if (!title) {
    refusals.push("There is no title yet, so the caption would have no headline.");
  }
  if ((form.workflowStatus ?? "") !== "published") {
    refusals.push("The row is not published yet — social-candidate refuses an unpublished vacancy.");
  }
  if (!form.verifiedAt) {
    refusals.push("It is not verified against the official notice yet — social-candidate refuses an unverified vacancy.");
  }

  const gaps = JOBPOSTING_GATES.filter((gate) => {
    if (gate.column === "__verified__") return !form.verifiedAt;
    const key = GATE_FORM_VALUE[gate.column];
    // An unknown gate is reported, not skipped: a checklist the preview silently ignored
    // would be worse than one it names.
    return !key || !String(form[key] ?? "").trim();
  }).map((gate) => gate.label);

  const omitted: string[] = [];
  if (!title) omitted.push("title");
  if (!organization) omitted.push("organisation");
  if (!stateLabel) omitted.push("state");
  if (count === null) omitted.push("post count");
  if (!endDate) omitted.push("last date");

  return {
    caption,
    landingUrl,
    refusals,
    gaps,
    omitted,
    truncated: caption.endsWith("…") && caption.length >= TELEGRAM_CAPTION_MAX - 1,
    length: caption.length,
    limit: TELEGRAM_CAPTION_MAX,
  };
}
