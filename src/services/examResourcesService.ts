/**
 * examResourcesService.ts — CRUD for exam_resources, the ACCUMULATED LIBRARY (level 3).
 *
 * Year-tagged materials that grow across cycles: previous papers, study material, mock
 * tests, sample papers, syllabus PDFs. Attached to the EXAM identity (not an edition) —
 * `year` is a free integer, so a 2019 paper can live on an exam whose oldest edition is 2026.
 *
 * ALL writes go through this service (URL normalized here). This is a NEW write path built
 * on the service layer from day one — the lesson from the Excel bypass (see NORMALIZATION_AUDIT).
 */
import { db } from "@/lib/supabase/client";
import { normalizeUrlOrThrow } from "@/lib/utils";
import { revalidateExams } from "@/lib/revalidate";
import { SaveConflictError } from "@/lib/editor/saveSafety";
import { assertAffected } from "@/lib/auth/permissionGuard";

export type ResourceKind =
  | "previous-paper"
  | "study-material"
  | "mock-test"
  | "sample-paper"
  | "syllabus-pdf";

/**
 * The kinds the LIBRARY still accepts, and the two it no longer does.
 *
 * This mirrors the live database rule, it is not a preference: migration
 * `20260920171736_close_exam_resources_to_previous_paper_and_study_material.sql` replaced
 * `exam_resources_kind_check` with `CHECK (kind IN ('mock-test','sample-paper','syllabus-pdf'))`
 * so that previous papers and study material have ONE home (the content-type page). The
 * constraint is `NOT VALID`, which grandfathers rows that already existed but still rejects
 * every NEW insert and every UPDATE that re-states a closed kind. The add-form and the
 * edit-form used to offer the closed kinds anyway, so both failed with a raw Postgres
 * check violation. The dropdown source is now the writable list; the closed kinds stay
 * readable so the grandfathered rows do not disappear from the library.
 */
export const RESOURCE_KINDS: ResourceKind[] = [
  "mock-test", "sample-paper", "syllabus-pdf",
];

/** Read-only kinds: they exist in the table, they cannot be written any more. */
export const LEGACY_RESOURCE_KINDS: ResourceKind[] = ["previous-paper", "study-material"];

/** Every kind a stored row can carry — use this to GROUP what is already in the library. */
export const ALL_RESOURCE_KINDS: ResourceKind[] = [...RESOURCE_KINDS, ...LEGACY_RESOURCE_KINDS];

export function isWritableResourceKind(kind: ResourceKind): boolean {
  return RESOURCE_KINDS.includes(kind);
}

/**
 * assertWritableResourceKind — fail in the browser with a sentence an editor can act on,
 * instead of sending a row the database will certainly reject. The message names where the
 * content goes now, which is the whole reason the kind was closed.
 */
function assertWritableResourceKind(kind: ResourceKind): void {
  if (!isWritableResourceKind(kind)) {
    throw new Error(
      `"${RESOURCE_KIND_LABELS[kind] ?? kind}" is no longer added to the resource library — since September 2026 ` +
      `previous papers and study material live on the exam's content-type page, so the database rejects them here. ` +
      `Pick one of: ${RESOURCE_KINDS.map((k) => RESOURCE_KIND_LABELS[k]).join(", ")}.`,
    );
  }
}

export const RESOURCE_KIND_LABELS: Record<ResourceKind, string> = {
  "previous-paper": "Previous Year Paper",
  "study-material": "Study Material",
  "mock-test": "Mock Test",
  "sample-paper": "Sample Paper",
  "syllabus-pdf": "Syllabus PDF",
};

export interface ExamResource {
  id: string;
  examId: string;
  kind: ResourceKind;
  year: number | null;
  stageLabel: string | null;
  title: string;
  url: string;
  description: string | null;
  language: string | null;
  paperType: string | null;
  fileSizeKb: number | null;
  relatedResourceId: string | null;
  sourceUrl: string | null;
  isPublished: boolean;
  displayOrder: number;
  createdAt: string;
  updatedAt: string;
}

function mapRow(r: Record<string, unknown>): ExamResource {
  return {
    id: r.id as string,
    examId: r.exam_id as string,
    kind: r.kind as ResourceKind,
    year: (r.year as number) ?? null,
    stageLabel: (r.stage_label as string) ?? null,
    title: r.title as string,
    url: r.url as string,
    description: (r.description as string) ?? null,
    language: (r.language as string) ?? null,
    paperType: (r.paper_type as string) ?? null,
    fileSizeKb: (r.file_size_kb as number) ?? null,
    relatedResourceId: (r.related_resource_id as string) ?? null,
    sourceUrl: (r.source_url as string) ?? null,
    isPublished: (r.is_published as boolean) ?? true,
    displayOrder: (r.display_order as number) ?? 0,
    createdAt: r.created_at as string,
    updatedAt: r.updated_at as string,
  };
}

export interface ResourceInput {
  kind: ResourceKind;
  year?: number | null;
  stageLabel?: string | null;
  title: string;
  url: string;
  description?: string | null;
  language?: string | null;
  paperType?: string | null;
  fileSizeKb?: number | null;
  relatedResourceId?: string | null;
  sourceUrl?: string | null;
  isPublished?: boolean;
  displayOrder?: number;
}

/**
 * List resources for an exam (CMS view — includes unpublished). Excludes soft-deleted.
 * Ordered newest year first, then display_order, then title.
 */
export async function listResources(examId: string): Promise<ExamResource[]> {
  const { data, error } = await db
    .from("exam_resources")
    .select("*")
    .eq("exam_id", examId)
    .is("deleted_at", null)
    .order("year", { ascending: false, nullsFirst: false })
    .order("display_order", { ascending: true })
    .order("title", { ascending: true });
  if (error) {
    console.error(`[examResourcesService] listResources(${examId}) failed:`, error);
    return [];
  }
  return (data ?? []).map((r: any) => mapRow(r));
}

/** Syllabus-PDF resources for an exam (for the edition's syllabus picker). */
export async function listSyllabusPdfs(examId: string): Promise<ExamResource[]> {
  const { data, error } = await db
    .from("exam_resources")
    .select("*")
    .eq("exam_id", examId)
    .eq("kind", "syllabus-pdf")
    .is("deleted_at", null)
    .order("year", { ascending: false, nullsFirst: false });
  if (error) {
    console.error(`[examResourcesService] listSyllabusPdfs(${examId}) failed:`, error);
    return [];
  }
  return (data ?? []).map((r: any) => mapRow(r));
}

export async function createResource(examId: string, input: ResourceInput): Promise<ExamResource> {
  // Checked here so the editor gets a sentence instead of Postgres 23514.
  assertWritableResourceKind(input.kind);
  const { data, error } = await db
    .from("exam_resources")
    .insert({
      exam_id: examId,
      kind: input.kind,
      year: input.year ?? null,
      stage_label: input.stageLabel ?? null,
      title: input.title,
      // URL normalized through the service (the guard the Excel bypass skipped).
      url: normalizeUrlOrThrow(input.url),
      description: input.description ?? null,
      language: input.language ?? null,
      paper_type: input.paperType ?? null,
      file_size_kb: input.fileSizeKb ?? null,
      related_resource_id: input.relatedResourceId ?? null,
      source_url: input.sourceUrl ? normalizeUrlOrThrow(input.sourceUrl) : null,
      is_published: input.isPublished ?? true,
      display_order: input.displayOrder ?? 0,
    })
    .select("*")
    .single();
  if (error) throw error;
  revalidateExams().catch(() => {});
  return mapRow(data as Record<string, unknown>);
}

export async function updateResource(id: string, input: Partial<ResourceInput>, expectedUpdatedAt?: string): Promise<ExamResource> {
  // A closed kind only trips the database CHECK when it is (re)written. Grandfathered rows
  // still carry one, and an editor who is only fixing that row's title or link must not be
  // blocked by a value they did not change — so an unchanged kind is dropped from the
  // payload, while a real change to a closed kind is refused with a clear message.
  let kindToWrite = input.kind;
  if (kindToWrite !== undefined && !isWritableResourceKind(kindToWrite)) {
    const { data: stored, error: readError } = await db
      .from("exam_resources")
      .select("kind")
      .eq("id", id)
      .maybeSingle();
    if (readError) throw readError;
    if ((stored as { kind?: ResourceKind } | null)?.kind === kindToWrite) kindToWrite = undefined;
    else assertWritableResourceKind(kindToWrite);
  }

  const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (kindToWrite !== undefined) updates.kind = kindToWrite;
  if (input.year !== undefined) updates.year = input.year;
  if (input.stageLabel !== undefined) updates.stage_label = input.stageLabel;
  if (input.title !== undefined) updates.title = input.title;
  if (input.url !== undefined) updates.url = normalizeUrlOrThrow(input.url);
  if (input.description !== undefined) updates.description = input.description;
  if (input.language !== undefined) updates.language = input.language;
  if (input.paperType !== undefined) updates.paper_type = input.paperType;
  if (input.fileSizeKb !== undefined) updates.file_size_kb = input.fileSizeKb;
  if (input.relatedResourceId !== undefined) updates.related_resource_id = input.relatedResourceId;
  if (input.sourceUrl !== undefined) updates.source_url = input.sourceUrl ? normalizeUrlOrThrow(input.sourceUrl) : null;
  if (input.isPublished !== undefined) updates.is_published = input.isPublished;
  if (input.displayOrder !== undefined) updates.display_order = input.displayOrder;

  let query = db
    .from("exam_resources")
    .update(updates)
    .eq("id", id);
  if (expectedUpdatedAt) query = query.eq("updated_at", expectedUpdatedAt);
  const { data, error } = await query.select("*");
  if (error) throw error;
  if (expectedUpdatedAt && (!data || data.length === 0)) throw new SaveConflictError("This resource");
  assertAffected(data as unknown[] | null, "update this resource");
  revalidateExams().catch(() => {});
  return mapRow((data as Record<string, unknown>[])[0]);
}

/**
 * Soft delete — sets deleted_at so it drops out of every read (public + CMS).
 *
 * GUARD (not silent SET NULL): if any edition references this resource as its syllabus
 * PDF, the delete is BLOCKED and this throws an error naming those editions. The editor
 * unlinks/replaces deliberately — the destructive case is made visible, never automatic.
 */
export async function deleteResource(id: string): Promise<void> {
  // Check for editions referencing this resource before deleting.
  const { data: refs, error: refErr } = await db
    .from("exam_editions")
    .select("id, year, edition_label, exam:exams!exam_id(name)")
    .eq("syllabus_resource_id", id);
  if (refErr) throw refErr;
  if (refs && refs.length > 0) {
    const list = refs
      .map((r: any) => `${r.exam?.name ?? "?"} ${r.year ?? r.edition_label ?? ""}`.trim())
      .join(", ");
    throw new Error(
      `Can't delete — this syllabus PDF is linked by ${refs.length} edition(s): ${list}. ` +
      `Unlink or replace it on those editions first.`
    );
  }
  const { error } = await db
    .from("exam_resources")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", id);
  if (error) throw error;
  revalidateExams().catch(() => {});
}
