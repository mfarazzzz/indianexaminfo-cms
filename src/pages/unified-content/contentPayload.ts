/**
 * contentPayload.ts — the one place the /content/:id form becomes a row (Phase 2, step 0).
 *
 * DESIGN: docs/design/editor-modes.md rule **M-3** — "`buildPayload(values)` is a single pure
 * function per editor. Today that assembly is inline in pages; the build's step 0 extracts it
 * **without changing behaviour** (golden test: same input → same object)."
 *
 * WHY IT MATTERS: a mode may show three fields or thirty (§7.1), but it must never produce a
 * different row. As long as the mapping lives here and reads the FORM STATE — not the DOM — a
 * field a mode hides is still written, which is the exact bug rule M-3 exists to prevent. The
 * golden test is `contentPayload.test.ts`.
 *
 * BEHAVIOUR-PRESERVING: every line below is the object literal that used to sit inside
 * `UnifiedContentEditorPage.onSubmit`, moved verbatim. The empty-string-to-undefined coercion is
 * deliberate and load-bearing: `updateUnifiedContent` skips a key that is `undefined`, so
 * `section: undefined` means "leave the column alone" while `section: ""` would write an empty
 * value. Changing it would alter saves, not just structure.
 */
import type { UnifiedContentCreateInput, UnifiedContentStatus, UnifiedContentType } from "@/services/unifiedContentService";
import { slugify } from "@/lib/utils";

/** The editor's form shape. Exported because the draft envelope and the tests name it. */
export interface ContentFormData {
  slug: string;
  title: string;
  excerpt: string;
  content: string;
  contentType: UnifiedContentType;
  section: string;
  postType: string;
  pillar: string;
  status: UnifiedContentStatus;
  examId: string;
  examEntityName: string;
  authorId: string;
  authorName: string;
  tags: string;
  seoTitle: string;
  seoDescription: string;
  isFeatured: boolean;
  isBreaking: boolean;
  isPinned: boolean;
  publishedAt: string;
  source: string;
  sourceLink: string;
  titleHindi: string;
  contentHindi: string;
  quickLinks: { label: string; url: string; isPDF: boolean; isOfficial: boolean }[];
  importantDates: { label: string; date: string; isUrgent: boolean }[];
  faqs: { question: string; answer: string }[];
}

export const CONTENT_DEFAULT_VALUES: ContentFormData = {
  slug: "",
  title: "",
  excerpt: "",
  content: "",
  contentType: "article",
  section: "",
  postType: "",
  pillar: "",
  status: "draft",
  examId: "",
  examEntityName: "",
  authorId: "",
  authorName: "",
  tags: "",
  seoTitle: "",
  seoDescription: "",
  isFeatured: false,
  isBreaking: false,
  isPinned: false,
  publishedAt: "",
  source: "",
  sourceLink: "",
  titleHindi: "",
  contentHindi: "",
  quickLinks: [],
  importantDates: [],
  faqs: [],
};

/**
 * buildContentPostPayload — form state → the service input, unchanged from the inline version.
 *
 * `contentTypeData` and `attachmentUrls` are intentionally absent: the editor renders neither, and
 * `updateUnifiedContent` writes only the keys it is given, so a save from this screen leaves the
 * `content_type_data` a bulletin or a radar flow owns exactly as it was.
 */
export function buildContentPostPayload(data: ContentFormData): UnifiedContentCreateInput {
  const tags = data.tags
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);

  return {
    // SlugInput's auto-slug is ASCII-only, so a Devanagari title leaves the
    // field empty; fall back to slugifying the title here and let the
    // service raise a readable error if nothing usable remains.
    slug: (data.slug || slugify(data.title)).trim(),
    title: data.title,
    excerpt: data.excerpt || undefined,
    content: data.content || undefined,
    contentType: data.contentType,
    section: data.section || undefined,
    postType: data.postType || undefined,
    pillar: data.pillar || undefined,
    status: data.status,
    examId: data.examId || undefined,
    examEntityName: data.examEntityName || undefined,
    authorId: data.authorId || undefined,
    authorName: data.authorName || undefined,
    tags,
    seoTitle: data.seoTitle || undefined,
    seoDescription: data.seoDescription || undefined,
    isFeatured: data.isFeatured,
    isBreaking: data.isBreaking,
    isPinned: data.isPinned,
    publishedAt: data.publishedAt || undefined,
    source: data.source || undefined,
    sourceLink: data.sourceLink || undefined,
    titleHindi: data.titleHindi || undefined,
    contentHindi: data.contentHindi || undefined,
    quickLinks: data.quickLinks,
    importantDates: data.importantDates,
    faqs: data.faqs,
  };
}
