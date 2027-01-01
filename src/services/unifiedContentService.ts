/**
 * unifiedContentService.ts — Unified CRUD for the `content_posts` table.
 * Replaces separate contentService + blogService + eduNewsService.
 * Covers ALL content types: exam content, articles, news, blogs.
 */
import { db } from "@/lib/supabase/client";
import { sanitizeHtml } from "@/lib/utils";
import { assertAffected } from "@/lib/auth/permissionGuard";
import { SaveConflictError } from "@/lib/editor/saveSafety";

// ── Types ──────────────────────────────────────────────────────────────────

export type UnifiedContentType =
  | "notification" | "application" | "admit-card" | "date-sheet"
  | "syllabus" | "answer-key" | "result" | "cutoff"
  | "previous-papers" | "mock-test" | "study-material" | "books"
  | "article" | "news" | "guide" | "opinion" | "blog";

export type UnifiedContentStatus = "draft" | "review" | "published" | "unpublished";

export interface UnifiedContent {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  content: string;
  pillar: string;
  contentType: UnifiedContentType;
  section: string;
  postType: string;
  status: UnifiedContentStatus;
  examId: string;
  examEntityName: string;
  authorId: string;
  authorName: string;
  tags: string[];
  faqs: { question: string; answer: string }[];
  seoTitle: string;
  seoDescription: string;
  isFeatured: boolean;
  isBreaking: boolean;
  isPinned: boolean;
  views: number;
  publishedAt: string | null;
  titleHindi: string;
  contentHindi: string;
  source: string;
  sourceLink: string;
  quickLinks: { label: string; url: string; isPDF: boolean; isOfficial: boolean }[];
  importantDates: { label: string; date: string; isUrgent: boolean }[];
  contentTypeData: Record<string, unknown>;
  attachmentUrls: { label: string; url: string; type: string; isOfficial: boolean }[];
  createdAt: string;
  updatedAt: string;
}

// ── Row mapper: snake_case → camelCase ─────────────────────────────────────

function mapRow(row: Record<string, unknown>): UnifiedContent {
  return {
    id: row.id as string,
    slug: (row.slug as string) ?? "",
    title: (row.title as string) ?? "",
    excerpt: (row.excerpt as string) ?? "",
    content: (row.content as string) ?? "",
    pillar: (row.pillar as string) ?? "",
    contentType: (row.content_type as UnifiedContentType) ?? "article",
    section: (row.section as string) ?? "",
    postType: (row.post_type as string) ?? "",
    status: (row.status as UnifiedContentStatus) ?? "draft",
    examId: (row.exam_id as string) ?? "",
    examEntityName: (row.exam_entity_name as string) ?? "",
    authorId: (row.author_id as string) ?? "",
    authorName: (row.author_name as string) ?? "",
    tags: (row.tags as string[]) ?? [],
    faqs: (row.faqs as UnifiedContent["faqs"]) ?? [],
    seoTitle: (row.seo_title as string) ?? "",
    seoDescription: (row.seo_description as string) ?? "",
    isFeatured: (row.is_featured as boolean) ?? false,
    isBreaking: (row.is_breaking as boolean) ?? false,
    isPinned: (row.is_pinned as boolean) ?? false,
    views: (row.views as number) ?? 0,
    publishedAt: (row.published_at as string) ?? null,
    titleHindi: (row.title_hindi as string) ?? "",
    contentHindi: (row.content_hindi as string) ?? "",
    source: (row.source as string) ?? "",
    sourceLink: (row.source_link as string) ?? "",
    quickLinks: (row.quick_links as UnifiedContent["quickLinks"]) ?? [],
    importantDates: (row.important_dates as UnifiedContent["importantDates"]) ?? [],
    contentTypeData: (row.content_type_data as Record<string, unknown>) ?? {},
    attachmentUrls: (row.attachment_urls as UnifiedContent["attachmentUrls"]) ?? [],
    createdAt: (row.created_at as string) ?? "",
    updatedAt: (row.updated_at as string) ?? "",
  };
}

// ── Content type groupings for tab filters ─────────────────────────────────

const EXAM_CONTENT_TYPES: UnifiedContentType[] = [
  "notification", "application", "admit-card", "date-sheet",
  "syllabus", "answer-key", "result", "cutoff",
  "previous-papers", "mock-test", "study-material", "books",
];

const ARTICLE_NEWS_TYPES: UnifiedContentType[] = [
  "article", "news", "guide", "opinion", "blog",
];

export { EXAM_CONTENT_TYPES, ARTICLE_NEWS_TYPES };

// ── List with filtering & pagination ───────────────────────────────────────

export interface UnifiedContentListOpts {
  contentType?: UnifiedContentType;
  contentTypeGroup?: "exam" | "articles";
  status?: UnifiedContentStatus;
  examId?: string;
  section?: string;
  search?: string;
  isFeatured?: boolean;
  sortBy?: "updated_at" | "published_at" | "views" | "title";
  sortDir?: "asc" | "desc";
  limit?: number;
  offset?: number;
}

export async function getUnifiedContentList(opts?: UnifiedContentListOpts): Promise<{ data: UnifiedContent[]; count: number }> {
  const sortCol = opts?.sortBy ?? "updated_at";
  const ascending = opts?.sortDir === "asc";

  let q = db
    .from("content_posts")
    .select("*", { count: "exact" })
    .order(sortCol, { ascending });

  if (opts?.contentType) q = q.eq("content_type", opts.contentType);
  if (opts?.contentTypeGroup === "exam") q = q.in("content_type", EXAM_CONTENT_TYPES);
  if (opts?.contentTypeGroup === "articles") q = q.in("content_type", ARTICLE_NEWS_TYPES);
  if (opts?.status) q = q.eq("status", opts.status);
  if (opts?.examId) q = q.eq("exam_id", opts.examId);
  if (opts?.section) q = q.eq("section", opts.section);
  if (opts?.isFeatured !== undefined) q = q.eq("is_featured", opts.isFeatured);
  if (opts?.search) q = q.ilike("title", `%${opts.search}%`);

  const limit = opts?.limit ?? 25;
  const offset = opts?.offset ?? 0;
  q = q.range(offset, offset + limit - 1);

  const { data, error, count } = await q;
  if (error) throw error;
  return { data: (data ?? []).map((r: Record<string, unknown>) => mapRow(r)), count: count ?? 0 };
}

// ── Get by ID ──────────────────────────────────────────────────────────────

export async function getUnifiedContentById(id: string): Promise<UnifiedContent | null> {
  const { data, error } = await db.from("content_posts").select("*").eq("id", id).single();
  if (error) {
    if (error.code !== "PGRST116") console.error(`[unifiedContentService] getUnifiedContentById(${id}) failed:`, error);
    return null;
  }
  return mapRow(data as Record<string, unknown>);
}

// ── Create ─────────────────────────────────────────────────────────────────

export interface UnifiedContentCreateInput {
  slug: string;
  title: string;
  excerpt?: string;
  content?: string;
  pillar?: string;
  contentType: UnifiedContentType;
  section?: string;
  postType?: string;
  status?: UnifiedContentStatus;
  examId?: string;
  examEntityName?: string;
  authorId?: string;
  authorName?: string;
  tags?: string[];
  faqs?: { question: string; answer: string }[];
  seoTitle?: string;
  seoDescription?: string;
  isFeatured?: boolean;
  isBreaking?: boolean;
  isPinned?: boolean;
  titleHindi?: string;
  contentHindi?: string;
  source?: string;
  sourceLink?: string;
  quickLinks?: UnifiedContent["quickLinks"];
  importantDates?: UnifiedContent["importantDates"];
  contentTypeData?: Record<string, unknown>;
  attachmentUrls?: UnifiedContent["attachmentUrls"];
  publishedAt?: string;
}

export async function createUnifiedContent(input: UnifiedContentCreateInput): Promise<UnifiedContent> {
  // Readable validation BEFORE the insert. content_posts declares
  //   slug text NOT NULL UNIQUE, pillar pillar_type NOT NULL (no default) and
  //   exam_entity_name text NOT NULL DEFAULT '' — sending explicit NULLs for the
  //   last two (the old behaviour for every unlinked article) made each
  //  "Create" click die on a raw not-null toast. Empty slugs (ASCII-only
  //  slugify yields "" for Devanagari titles) shipped URL-breaking rows and
  //  collided on slug uniqueness from the second attempt onward.
  const slug = (input.slug ?? "").trim();
  if (!slug) {
    throw new Error(
      "A URL slug is required and cannot be auto-generated from a non-Latin title — type one using letters, numbers and dashes (e.g. up-cm-kamal-yojana).",
    );
  }
  // Article-family content never links an exam (public generic readers filter
  // exam_id IS NULL), so its pillar comes from the same rule as public
  // bulletins and the blog_posts migration: the site's "news" pillar.
  // Exam-family content must carry the pillar inherited from its exam link.
  const isArticleFamily = ARTICLE_NEWS_TYPES.includes(input.contentType);
  const pillar = input.pillar?.trim() || (isArticleFamily ? "news" : "");
  if (!pillar) {
    throw new Error("Exam content must be linked to an exam — the exam link is what sets its pillar.");
  }
  if (!input.title?.trim()) {
    throw new Error("A title is required.");
  }

  const status = input.status ?? "draft";
  const publishedAt = status === "published"
    ? (input.publishedAt ?? new Date().toISOString())
    : (input.publishedAt ?? null);

  const { data, error } = await db
    .from("content_posts")
    .insert({
      slug,
      title: input.title,
      excerpt: input.excerpt ?? null,
      content: input.content ? sanitizeHtml(input.content) : null,
      pillar,
      content_type: input.contentType,
      section: input.section ?? null,
      post_type: input.postType ?? null,
      status,
      exam_id: input.examId || null,
      exam_entity_name: input.examEntityName ?? "",
      author_id: input.authorId || null,
      author_name: input.authorName ?? null,
      tags: input.tags ?? [],
      faqs: input.faqs ?? [],
      seo_title: input.seoTitle ?? null,
      seo_description: input.seoDescription ?? null,
      is_featured: input.isFeatured ?? false,
      is_breaking: input.isBreaking ?? false,
      is_pinned: input.isPinned ?? false,
      title_hindi: input.titleHindi ?? null,
      content_hindi: input.contentHindi ?? null,
      source: input.source ?? null,
      source_link: input.sourceLink ?? null,
      quick_links: input.quickLinks ?? [],
      important_dates: input.importantDates ?? [],
      content_type_data: input.contentTypeData ?? {},
      attachment_urls: input.attachmentUrls ?? [],
      published_at: publishedAt,
    })
    .select()
    .single();
  if (error) throw error;
  return mapRow(data as Record<string, unknown>);
}

// ── Update ─────────────────────────────────────────────────────────────────

export interface UnifiedContentUpdateInput {
  slug?: string;
  title?: string;
  excerpt?: string;
  content?: string;
  pillar?: string;
  contentType?: UnifiedContentType;
  section?: string;
  postType?: string;
  status?: UnifiedContentStatus;
  examId?: string | null;
  examEntityName?: string;
  authorId?: string | null;
  authorName?: string;
  tags?: string[];
  faqs?: { question: string; answer: string }[];
  seoTitle?: string;
  seoDescription?: string;
  isFeatured?: boolean;
  isBreaking?: boolean;
  isPinned?: boolean;
  titleHindi?: string;
  contentHindi?: string;
  source?: string;
  sourceLink?: string;
  quickLinks?: UnifiedContent["quickLinks"];
  importantDates?: UnifiedContent["importantDates"];
  contentTypeData?: Record<string, unknown>;
  attachmentUrls?: UnifiedContent["attachmentUrls"];
  publishedAt?: string | null;
}

/**
 * updateUnifiedContent — writes only the keys the caller passed (an omitted key is left alone,
 * which is how a save from the article editor never clobbers `content_type_data`).
 *
 * `expectedUpdatedAt` is the stale-write guard (Phase 2 step 1b; design rule M-6). It follows the
 * ONE shape already used by sarkariNaukriService, entranceExamService, examResourcesService,
 * syllabusService and publicBulletinService: add `updated_at` to the WHERE clause, so a row that
 * moved under the editor matches nothing, and report that as a SaveConflictError rather than as a
 * permission failure. Without it, two editors on one article silently overwrite each other — the
 * content editor was the only routed editor still missing this (batch-22 matrix row 9).
 */
export async function updateUnifiedContent(
  id: string,
  input: UnifiedContentUpdateInput,
  expectedUpdatedAt?: string,
): Promise<UnifiedContent> {
  const updates: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };

  // Same readable guard as create: a cleared slug would hit the DB as ''. 
  if (input.slug !== undefined && !input.slug.trim()) {
    throw new Error(
      "A URL slug is required and cannot be auto-generated from a non-Latin title — type one using letters, numbers and dashes (e.g. up-cm-kamal-yojana).",
    );
  }

  const fieldMap: Record<string, string> = {
    slug: "slug",
    title: "title",
    excerpt: "excerpt",
    pillar: "pillar",
    contentType: "content_type",
    section: "section",
    postType: "post_type",
    examId: "exam_id",
    examEntityName: "exam_entity_name",
    authorId: "author_id",
    authorName: "author_name",
    tags: "tags",
    faqs: "faqs",
    seoTitle: "seo_title",
    seoDescription: "seo_description",
    isFeatured: "is_featured",
    isBreaking: "is_breaking",
    isPinned: "is_pinned",
    titleHindi: "title_hindi",
    contentHindi: "content_hindi",
    source: "source",
    sourceLink: "source_link",
    quickLinks: "quick_links",
    importantDates: "important_dates",
    contentTypeData: "content_type_data",
    attachmentUrls: "attachment_urls",
    publishedAt: "published_at",
  };

  // UUID fields that must be null instead of empty string
  const UUID_FIELDS = new Set(["exam_id", "author_id"]);

  for (const [key, col] of Object.entries(fieldMap)) {
    if ((input as Record<string, unknown>)[key] !== undefined) {
      let value = (input as Record<string, unknown>)[key];
      if (UUID_FIELDS.has(col) && value === "") value = null;
      // pillar is a pillar_type enum — an empty string is an invalid value
      // (22P02); clearing it is never meaningful, so skip the write.
      if (col === "pillar" && value === "") continue;
      updates[col] = value;
    }
  }

  // Sanitize content HTML
  if (input.content !== undefined) {
    updates.content = input.content ? sanitizeHtml(input.content) : null;
  }

  // Auto-set published_at when status becomes "published"
  if (input.status !== undefined) {
    updates.status = input.status;
    if (input.status === "published" && !input.publishedAt) {
      updates.published_at = new Date().toISOString();
    }
  }

  let query = db
    .from("content_posts")
    .update(updates)
    .eq("id", id);
  if (expectedUpdatedAt) query = query.eq("updated_at", expectedUpdatedAt);
  const { data, error } = await query.select();
  if (error) throw error;
  // A precondition miss is a conflict, not a permission refusal, and must be said in those words
  // (the page formats it through lib/editor/saveSafety like every other guarded editor).
  if (expectedUpdatedAt && (!data || data.length === 0)) throw new SaveConflictError("This content");
  // Zero rows under RLS = permission refusal (e.g. no edit_any_post and not the owner).
  assertAffected(data as unknown[] | null, "edit this content");
  return mapRow((data as Record<string, unknown>[])[0]);
}

// ── Delete ─────────────────────────────────────────────────────────────────

export async function deleteUnifiedContent(id: string): Promise<void> {
  const { data, error } = await db.from("content_posts").delete().eq("id", id).select("id");
  if (error) throw error;
  assertAffected(data as unknown[] | null, "delete this content");
}

// ── Publish / Unpublish ────────────────────────────────────────────────────

export async function publishUnifiedContent(id: string): Promise<UnifiedContent> {
  // Publishing is gated by the publish_post trigger (raises 42501 with a clear message)
  // and by RLS. Drop .single() so a refused RLS update surfaces as our permission message
  // rather than a cryptic PGRST116 no-row error.
  const { data, error } = await db
    .from("content_posts")
    .update({
      status: "published",
      published_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .select();
  if (error) throw error;
  assertAffected(data as unknown[] | null, "publish this content");
  return mapRow((data as Record<string, unknown>[])[0]);
}

export async function unpublishUnifiedContent(id: string): Promise<UnifiedContent> {
  const { data, error } = await db
    .from("content_posts")
    .update({
      status: "unpublished",
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .select();
  if (error) throw error;
  assertAffected(data as unknown[] | null, "unpublish this content");
  return mapRow((data as Record<string, unknown>[])[0]);
}

// ── Stats ──────────────────────────────────────────────────────────────────

export interface ContentStats {
  total: number;
  byType: Record<string, number>;
  byStatus: Record<string, number>;
}

export async function getContentStats(): Promise<ContentStats> {
  // Get total count
  const { count: total } = await db
    .from("content_posts")
    .select("id", { count: "exact", head: true });

  // Get counts by content_type
  const { data: typeRows } = await db
    .from("content_posts")
    .select("content_type");

  const byType: Record<string, number> = {};
  const byStatus: Record<string, number> = {};

  if (typeRows) {
    for (const row of typeRows as Record<string, unknown>[]) {
      const ct = (row.content_type as string) ?? "unknown";
      byType[ct] = (byType[ct] ?? 0) + 1;
    }
  }

  // Get counts by status
  const { data: statusRows } = await db
    .from("content_posts")
    .select("status");

  if (statusRows) {
    for (const row of statusRows as Record<string, unknown>[]) {
      const st = (row.status as string) ?? "unknown";
      byStatus[st] = (byStatus[st] ?? 0) + 1;
    }
  }

  return { total: total ?? 0, byType, byStatus };
}
