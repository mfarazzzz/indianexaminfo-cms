/**
 * syllabusService.ts — structured, EXAM-IDENTITY-level syllabus (Option A).
 *
 * Subjects with topics + typed weightage, stored relationally in exam_syllabus_subjects
 * (not jsonb) so a DB CHECK + trigger enforce the weightage shape across ALL write paths.
 * The per-exam unit (exams.syllabus_weightage_type) is chosen once and applies to every
 * subject's numeric weightage_value.
 *
 * Three-layer validation: (1) DB CHECK on syllabus_weightage_type enum, (2) DB trigger that
 * blocks a weightage_value with no exam unit, (3) this service (layer 3) for friendly errors.
 */
import { db } from "@/lib/supabase/client";
import { revalidateExams } from '@/lib/revalidate';
import { SaveConflictError } from '@/lib/editor/saveSafety';
import { assertAffected } from '@/lib/auth/permissionGuard';

export type WeightageType = "marks" | "questions" | "percent";
export const WEIGHTAGE_TYPES: WeightageType[] = ["marks", "questions", "percent"];
export const WEIGHTAGE_TYPE_LABELS: Record<WeightageType, string> = {
  marks: "Marks", questions: "Questions", percent: "Percent (%)",
};

export interface SyllabusSubject {
  id: string;
  examId: string;
  subject: string;
  topics: string | null;
  weightageValue: number | null;
  displayOrder: number;
  updatedAt: string;
}

function mapRow(r: Record<string, unknown>): SyllabusSubject {
  return {
    id: r.id as string,
    examId: r.exam_id as string,
    subject: r.subject as string,
    topics: (r.topics as string) ?? null,
    weightageValue: (r.weightage_value as number) ?? null,
    displayOrder: (r.display_order as number) ?? 0,
    updatedAt: r.updated_at as string,
  };
}

/** The exam's chosen weightage unit (null until set). */
export async function getWeightageType(examId: string): Promise<WeightageType | null> {
  const { data, error } = await db.from("exams").select("syllabus_weightage_type").eq("id", examId).single();
  if (error) { console.error("[syllabusService] getWeightageType failed:", error); return null; }
  return (data?.syllabus_weightage_type as WeightageType) ?? null;
}

/** Weightage unit plus the exam timestamp needed for a stale-write check. */
export async function getSyllabusExamMeta(examId: string): Promise<{ weightageType: WeightageType | null; updatedAt: string }> {
  const { data, error } = await db.from("exams").select("syllabus_weightage_type, updated_at").eq("id", examId).single();
  if (error) throw error;
  return { weightageType: (data?.syllabus_weightage_type as WeightageType) ?? null, updatedAt: data?.updated_at as string };
}

/** Set the exam's weightage unit. Must be set before any subject can carry a value (DB trigger). */
export async function setWeightageType(examId: string, type: WeightageType | null, expectedUpdatedAt?: string): Promise<string> {
  let query = db.from("exams").update({ syllabus_weightage_type: type, updated_at: new Date().toISOString() }).eq("id", examId);
  if (expectedUpdatedAt) query = query.eq("updated_at", expectedUpdatedAt);
  const { data, error } = await query.select('updated_at')
  if (error) throw error
  if (expectedUpdatedAt && (!data || data.length === 0)) throw new SaveConflictError("This exam's syllabus settings")
  assertAffected(data as unknown[] | null, "update this exam's syllabus settings")
  revalidateExams().catch(() => {});
  return (data as { updated_at: string }[])[0].updated_at
}

export async function listSubjects(examId: string): Promise<SyllabusSubject[]> {
  const { data, error } = await db
    .from("exam_syllabus_subjects")
    .select("*")
    .eq("exam_id", examId)
    .order("display_order", { ascending: true });
  if (error) { console.error("[syllabusService] listSubjects failed:", error); return []; }
  return (data ?? []).map((r: any) => mapRow(r));
}

export interface SubjectInput {
  subject: string;
  topics?: string | null;
  weightageValue?: number | null;
  displayOrder?: number;
}

export async function createSubject(examId: string, input: SubjectInput): Promise<SyllabusSubject> {
  // Layer 3 guard mirroring the DB trigger, for a friendly message before the DB fires.
  if (input.weightageValue != null) {
    const t = await getWeightageType(examId);
    if (!t) throw new Error("Set the exam's weightage unit (Marks / Questions / Percent) before entering a weightage value.");
  }
  const { data, error } = await db
    .from("exam_syllabus_subjects")
    .insert({
      exam_id: examId,
      subject: input.subject,
      topics: input.topics ?? null,
      weightage_value: input.weightageValue ?? null,
      display_order: input.displayOrder ?? 0,
    })
    .select("*")
    .single();
  if (error) throw error;
  revalidateExams().catch(() => {});
  return mapRow(data as Record<string, unknown>);
}

export async function updateSubject(id: string, input: Partial<SubjectInput>, expectedUpdatedAt?: string): Promise<SyllabusSubject> {
  const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (input.subject !== undefined) updates.subject = input.subject;
  if (input.topics !== undefined) updates.topics = input.topics;
  if (input.weightageValue !== undefined) updates.weightage_value = input.weightageValue;
  if (input.displayOrder !== undefined) updates.display_order = input.displayOrder;
  let query = db
    .from('exam_syllabus_subjects')
    .update(updates)
    .eq('id', id)
  if (expectedUpdatedAt) query = query.eq('updated_at', expectedUpdatedAt)
  const { data, error } = await query.select('*')
  if (error) throw error
  if (expectedUpdatedAt && (!data || data.length === 0)) throw new SaveConflictError('This syllabus subject')
  assertAffected(data as unknown[] | null, 'update this syllabus subject')
  revalidateExams().catch(() => {});
  return mapRow((data as Record<string, unknown>[])[0]);
}

export async function deleteSubject(id: string): Promise<void> {
  const { error } = await db.from("exam_syllabus_subjects").delete().eq("id", id);
  if (error) throw error;
  revalidateExams().catch(() => {});
}

/**
 * Persist a new subject order. Takes the subject ids in their intended order and writes
 * display_order = index for each. The frontend renders ORDER BY display_order, so this is
 * the single source of truth for syllabus sequence (Paper I subjects before Paper II, or
 * the order the paper runs) — not decorative.
 */
export async function reorderSubjects(orderedIds: string[], expectedUpdatedAtById?: Record<string, string>): Promise<SyllabusSubject[]> {
  const rows = await Promise.all(orderedIds.map(async (id, index) => {
    let query = db.from('exam_syllabus_subjects').update({ display_order: index, updated_at: new Date().toISOString() }).eq('id', id)
    const expected = expectedUpdatedAtById?.[id]
    if (expected) query = query.eq('updated_at', expected)
    const { data, error } = await query.select('*')
    if (error) throw error
    if (expected && (!data || data.length === 0)) throw new SaveConflictError('This syllabus order')
    assertAffected(data as unknown[] | null, 'reorder this syllabus')
    return mapRow((data as Record<string, unknown>[])[0])
  }))
  revalidateExams().catch(() => {});
  return rows;
}
