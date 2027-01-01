/**
 * contentRules.ts — what must be true before /content/:id may save, and before it may publish
 * (Phase 2, step 1b).
 *
 * DESIGN: docs/design/editor-modes.md rule **M-4** ("one validation authority … Where Guided
 * mode needs the same rule for display, it imports the existing function — it does not restate
 * it") and §4.5 (the required-field checklist reads the rules that already decide the save).
 *
 * THE LINE THIS FILE WALKS. A form cannot be the authority on validity — the database is, and the
 * owner's standing rule is "enforce at the DB, not only in forms". So every ALWAYS-issue below is
 * a copy of something `unifiedContentService` or a `content_posts` constraint already refuses; the
 * gate only moves that refusal from a toast after a failed write to a message before one. Nothing
 * here invents a new requirement, and nothing here replaces the DB check.
 *
 * The PUBLISH-only issues are different in kind: they are rows the database accepts and the
 * PUBLIC SITE then renders badly. They exist because the owner asked for the "FAQ and image alt
 * rules the frontend needs":
 *  • FAQ — `meaningfulFaqs` (lib/sectionRegistry.ts, mirrored from the frontend and pinned by
 *    src/lib/contentHasData.parity.test.ts) drops an entry whose answer is empty or a bare
 *    placeholder token. An author who sees five FAQs and publishes five can therefore ship a page
 *    that shows two; design rule F-1 exists to stop exactly that divergence.
 *  • image alt — the frontend's sanitizer allowlist carries `img: ["src","alt",…]`
 *    (indianexaminfo-frontend/lib/sanitize.ts) and every drafted article's house rule is "no
 *    invented images" (the qa/article-<name>/gen-check.mjs scripts). An image with no alt is
 *    invisible to a screen reader and unlabelled to the reader whose image fails to load, so
 *    publishing one is a defect the CMS is the last place able to catch.
 *
 * A DRAFT is never blocked by the publish set — a half-written article is a legitimate state, and
 * blocking drafts is how authors stop using draft saves.
 */
import { EXAM_CONTENT_TYPES } from "@/services/unifiedContentService";
import { isMeaningfulFaq } from "@/lib/sectionRegistry";
import { slugify } from "@/lib/utils";

export type ContentGateTab = "content" | "seo" | "settings";

export interface ContentGateIssue {
  /** The form field to highlight — stable id, used by the test and by focus routing. */
  field: keyof ContentGateInput | "faq" | "contentImages";
  tab: ContentGateTab;
  /** What to tell the author. Written as the fix, not the complaint. */
  message: string;
}

/** The subset of the article form the rules read. Structural, so this lib never imports a page. */
export interface ContentGateInput {
  title: string;
  slug: string;
  contentType: string;
  status: string;
  content: string;
  examId: string;
  examEntityName: string;
  faqs: { question: string; answer: string }[];
}

/**
 * imagesMissingAlt — how many `<img>` in a body have no usable alt text.
 *
 * Deliberately regex-over-HTML rather than DOM parsing: this runs on every keystroke through the
 * checklist, the shapes RichEditor and a paste can produce are a handful, and an `alt` with only
 * whitespace is the same failure as no `alt` at all. It counts, never rewrites — the body is the
 * author's, and stripping their image silently would be the kind of fallback this repo forbids.
 */
export function imagesMissingAlt(html: string): number {
  if (!html || !/<img[\s>]/i.test(html)) return 0;
  let bad = 0;
  for (const tag of html.matchAll(/<img\b[^>]*>/gi)) {
    const attr = /\balt\s*=\s*("([^"]*)"|'([^']*)')/i.exec(tag[0]);
    const value = attr ? (attr[2] ?? attr[3] ?? "") : null;
    if (value === null || value.trim() === "") bad += 1;
  }
  return bad;
}

/**
 * contentGateIssues — the ordered list of reasons this record cannot be saved (or published).
 *
 * Empty means "go ahead". The page shows the list and refuses the call to the service; it does
 * not silence, trim or reorder what is returned, so the author sees the whole truth at once
 * instead of discovering one problem per click.
 */
export function contentGateIssues(v: ContentGateInput): ContentGateIssue[] {
  const issues: ContentGateIssue[] = [];

  // ── Always: mirrors what the write path already refuses ──────────────────────
  if (!v.title?.trim()) {
    issues.push({ field: "title", tab: "content", message: "A title is required — the list page and the browser tab both show it." });
  }
  // createUnifiedContent throws on an empty slug; a Devanagari title auto-slugs to "", which is
  // how the 02deb62-class rows got their URL-breaking empty slugs. Same test, before the write.
  if (!(v.slug || slugify(v.title || "")).trim()) {
    issues.push({
      field: "slug",
      tab: "content",
      message: "A URL slug is required and cannot be generated from this title — type one using letters, numbers and dashes (e.g. up-cm-kamal-yojana).",
    });
  }
  // Exam-family posts inherit their pillar from the exam link; without one the insert dies on
  // "Exam content must be linked to an exam".
  if (EXAM_CONTENT_TYPES.includes(v.contentType as never) && !v.examId?.trim()) {
    issues.push({ field: "examId", tab: "content", message: "Exam content must be linked to an exam — the exam link is what sets its pillar." });
  }

  // ── Publish only: accepted by the database, wrong on the site ───────────────
  if (v.status !== "published") return issues;

  const emptyAnswer = (v.faqs ?? []).filter((f) => f.question?.trim() && !isMeaningfulFaq(f));
  if (emptyAnswer.length) {
    issues.push({
      field: "faq",
      tab: "seo",
      message: `${emptyAnswer.length} FAQ ${emptyAnswer.length === 1 ? "answer has" : "answers have"} no fact in it — the site hides them, so readers and Google search markup would not match. Write the answer or remove the question.`,
    });
  }
  const emptyQuestion = (v.faqs ?? []).filter((f) => !f.question?.trim() && f.answer?.trim());
  if (emptyQuestion.length) {
    issues.push({ field: "faq", tab: "seo", message: `${emptyQuestion.length} FAQ ${emptyQuestion.length === 1 ? "has" : "have"} an answer but no question — the entry cannot render.` });
  }
  const missingAlt = imagesMissingAlt(v.content || "");
  if (missingAlt) {
    issues.push({
      field: "contentImages",
      tab: "content",
      message: `${missingAlt} image${missingAlt === 1 ? "" : "s"} in the body ${missingAlt === 1 ? "has" : "have"} no alt text — describe the image or remove it.`,
    });
  }
  // exam_id and exam_entity_name are a pair kept in sync by this screen; a row that carries one
  // without the other shows a link with no label.
  if (v.examId?.trim() && !v.examEntityName?.trim()) {
    issues.push({ field: "examEntityName", tab: "content", message: "This post is linked to an exam but its exam name is empty — pick the exam again so the label and the link cannot drift." });
  }
  return issues;
}
