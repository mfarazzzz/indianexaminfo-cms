/**
 * sarkariNaukriService.ts — CRUD for `sarkari_naukri` table.
 * Unified government jobs: exam-based (Sarkari Exam) + direct/merit (Sarkari Bharti).
 * No React imports. Business logic only.
 */
import { db } from '@/lib/supabase/client'
import { assertPermission, assertAffected } from '@/lib/auth/permissionGuard'
import { P } from '@/config/permissions'
import { revalidateAfterSarkariNaukriSave } from '@/lib/revalidation/revalidationService'
import { vacancyTitleVerdict, distinctiveTitleTokens } from '@/lib/vacancy/vacancyDuplicate'
import { createCandidate } from '@/services/social/socialQueueService'
import { SaveConflictError } from '@/lib/editor/saveSafety'
import {
  VACANCY_SOURCE_TYPE, VACANCY_CANDIDATE_EVENT, mayQueueVacancyCandidate,
} from '@/lib/social/vacancyCandidate'

// ── Types ─────────────────────────────────────────────────────────────────────

export type RecruitmentType = 'exam' | 'direct'

export type SarkariStatus =
  | 'upcoming' | 'application-open' | 'application-closed'
  | 'admit-card-released' | 'exam-scheduled' | 'answer-key-released'
  | 'result-declared' | 'interview-scheduled' | 'merit-list-released'
  | 'completed' | 'cancelled'

export type WorkflowStatus = 'draft' | 'review' | 'published' | 'archived'

export interface SarkariNaukri {
  id: string
  slug: string
  recruitmentType: RecruitmentType
  title: string
  titleHindi: string | null
  organization: string
  organizationHindi: string | null
  department: string | null
  state: string | null
  district: string | null
  category: string | null
  vacancyCount: number | null
  eligibility: string | null
  ageLimit: string | null
  payScale: string | null
  applicationFee: Record<string, unknown> | null
  description: string | null
  descriptionHindi: string | null
  // Application
  notificationDate: string | null
  applicationStartDate: string | null
  applicationEndDate: string | null
  applicationUrl: string | null
  officialNotificationUrl: string | null
  // Exam-specific
  examDate: string | null
  admitCardDate: string | null
  admitCardUrl: string | null
  answerKeyDate: string | null
  answerKeyUrl: string | null
  examMode: string | null
  // Result
  resultDate: string | null
  resultUrl: string | null
  cutoffMarks: string | null
  totalCandidates: number | null
  passPercentage: number | null
  // Direct-specific
  interviewDate: string | null
  documentVerificationDate: string | null
  meritListDate: string | null
  meritListUrl: string | null
  joiningDetails: string | null
  walkInDate: string | null
  walkInVenue: string | null
  // Status
  verifiedAt: string | null
  status: SarkariStatus
  isNew: boolean
  isFeatured: boolean
  isUrgent: boolean
  // SEO
  tags: string[]
  searchKeywords: string[]
  seoTitle: string | null
  seoDescription: string | null
  // Media
  imageId: string | null
  alternateLinks: Record<string, string>[] | null
  // Workflow
  workflowStatus: WorkflowStatus
  publishedAt: string | null
  // Provenance
  sourceTable: string | null
  sourceId: string | null
  createdBy: string | null
  createdAt: string
  updatedAt: string
}

export interface SarkariNaukriInput {
  slug: string
  recruitmentType: RecruitmentType
  title: string
  titleHindi?: string | null
  organization: string
  organizationHindi?: string | null
  department?: string | null
  state?: string | null
  district?: string | null
  category?: string | null
  vacancyCount?: number | null
  eligibility?: string | null
  ageLimit?: string | null
  payScale?: string | null
  applicationFee?: Record<string, unknown> | null
  description?: string | null
  descriptionHindi?: string | null
  notificationDate?: string | null
  applicationStartDate?: string | null
  applicationEndDate?: string | null
  applicationUrl?: string | null
  officialNotificationUrl?: string | null
  examDate?: string | null
  admitCardDate?: string | null
  admitCardUrl?: string | null
  answerKeyDate?: string | null
  answerKeyUrl?: string | null
  examMode?: string | null
  resultDate?: string | null
  resultUrl?: string | null
  cutoffMarks?: string | null
  totalCandidates?: number | null
  passPercentage?: number | null
  interviewDate?: string | null
  documentVerificationDate?: string | null
  meritListDate?: string | null
  meritListUrl?: string | null
  joiningDetails?: string | null
  walkInDate?: string | null
  walkInVenue?: string | null
  status?: SarkariStatus
  isNew?: boolean
  isFeatured?: boolean
  isUrgent?: boolean
  tags?: string[]
  searchKeywords?: string[]
  seoTitle?: string | null
  seoDescription?: string | null
  imageId?: string | null
  alternateLinks?: Record<string, string>[] | null
  workflowStatus?: WorkflowStatus
  createdBy?: string | null
}

export interface SarkariNaukriListOpts {
  recruitmentType?: RecruitmentType
  status?: string
  state?: string
  category?: string
  department?: string
  search?: string
  isFeatured?: boolean
  isNew?: boolean
  workflowStatus?: string
  // "Dates missing" = all three application dates null (matches derived
  // "dates-awaited" status). "Unverified" = verified_at null.
  datesMissing?: boolean
  unverified?: boolean
  limit?: number
  offset?: number
}

// ── Row mapper ────────────────────────────────────────────────────────────────

function mapRow(r: Record<string, unknown>): SarkariNaukri {
  return {
    id:                       r.id as string,
    slug:                     r.slug as string,
    recruitmentType:          r.recruitment_type as RecruitmentType,
    title:                    r.title as string,
    titleHindi:               r.title_hindi as string | null,
    organization:             r.organization as string,
    organizationHindi:        r.organization_hindi as string | null,
    department:               r.department as string | null,
    state:                    r.state as string | null,
    district:                 r.district as string | null,
    category:                 r.category as string | null,
    vacancyCount:             r.vacancy_count as number | null,
    eligibility:              r.eligibility as string | null,
    ageLimit:                 r.age_limit as string | null,
    payScale:                 r.pay_scale as string | null,
    applicationFee:           r.application_fee as Record<string, unknown> | null,
    description:              r.description as string | null,
    descriptionHindi:         r.description_hindi as string | null,
    notificationDate:         r.notification_date as string | null,
    applicationStartDate:     r.application_start_date as string | null,
    applicationEndDate:       r.application_end_date as string | null,
    applicationUrl:           r.application_url as string | null,
    officialNotificationUrl:  r.official_notification_url as string | null,
    examDate:                 r.exam_date as string | null,
    admitCardDate:            r.admit_card_date as string | null,
    admitCardUrl:             r.admit_card_url as string | null,
    answerKeyDate:            r.answer_key_date as string | null,
    answerKeyUrl:             r.answer_key_url as string | null,
    examMode:                 r.exam_mode as string | null,
    resultDate:               r.result_date as string | null,
    resultUrl:                r.result_url as string | null,
    cutoffMarks:              r.cutoff_marks as string | null,
    totalCandidates:          r.total_candidates as number | null,
    passPercentage:           r.pass_percentage as number | null,
    interviewDate:            r.interview_date as string | null,
    documentVerificationDate: r.document_verification_date as string | null,
    meritListDate:            r.merit_list_date as string | null,
    meritListUrl:             r.merit_list_url as string | null,
    joiningDetails:           r.joining_details as string | null,
    walkInDate:               r.walk_in_date as string | null,
    walkInVenue:              r.walk_in_venue as string | null,
    verifiedAt:               (r.verified_at as string) ?? null,
    status:                   (r.status as SarkariStatus) ?? 'upcoming',
    isNew:                    (r.is_new as boolean) ?? false,
    isFeatured:               (r.is_featured as boolean) ?? false,
    isUrgent:                 (r.is_urgent as boolean) ?? false,
    tags:                     (r.tags as string[]) ?? [],
    searchKeywords:           (r.search_keywords as string[]) ?? [],
    seoTitle:                 r.seo_title as string | null,
    seoDescription:           r.seo_description as string | null,
    imageId:                  r.image_id as string | null,
    alternateLinks:           r.alternate_links as Record<string, string>[] | null,
    workflowStatus:           (r.workflow_status as WorkflowStatus) ?? 'draft',
    publishedAt:              r.published_at as string | null,
    sourceTable:              r.source_table as string | null,
    sourceId:                 r.source_id as string | null,
    createdBy:                r.created_by as string | null,
    createdAt:                r.created_at as string,
    updatedAt:                r.updated_at as string,
  }
}

// ── List ──────────────────────────────────────────────────────────────────────

export async function listSarkariNaukri(
  opts: SarkariNaukriListOpts = {}
): Promise<{ data: SarkariNaukri[]; count: number }> {
  let q = db
    .from('sarkari_naukri')
    .select('*', { count: 'exact' })
    .order('updated_at', { ascending: false })

  if (opts.recruitmentType) q = q.eq('recruitment_type', opts.recruitmentType)
  if (opts.status)          q = q.eq('status', opts.status)
  if (opts.state)           q = q.eq('state', opts.state)
  if (opts.category)        q = q.eq('category', opts.category)
  if (opts.department)      q = q.ilike('department', `%${opts.department}%`)
  if (opts.workflowStatus)  q = q.eq('workflow_status', opts.workflowStatus)
  if (opts.isFeatured !== undefined) q = q.eq('is_featured', opts.isFeatured)
  if (opts.isNew !== undefined)      q = q.eq('is_new', opts.isNew)
  if (opts.datesMissing)             q = q.is('notification_date', null).is('application_start_date', null).is('application_end_date', null)
  if (opts.unverified)               q = q.is('verified_at', null)
  // Search matches title OR slug (J3b — GSC clicks surface slugs the CMS must find).
  if (opts.search)          q = q.or(`title.ilike.%${opts.search}%,slug.ilike.%${opts.search}%`)
  if (opts.limit)           q = q.limit(opts.limit)
  if (opts.offset)          q = q.range(opts.offset, opts.offset + (opts.limit ?? 50) - 1)

  const { data, error, count } = await q
  if (error) throw error
  return { data: (data ?? []).map((r: any) => mapRow(r)), count: count ?? 0 }
}

// ── Get by ID ─────────────────────────────────────────────────────────────────

export async function getSarkariNaukriById(id: string): Promise<SarkariNaukri | null> {
  const { data, error } = await db
    .from('sarkari_naukri')
    .select('*')
    .eq('id', id)
    .single()
  if (error || !data) {
    if (error && error.code !== 'PGRST116') console.error(`[sarkariNaukriService] getSarkariNaukriById(${id}) failed:`, error)
    return null
  }
  return mapRow(data as Record<string, unknown>)
}

// ── Get by Slug ───────────────────────────────────────────────────────────────

export async function getSarkariNaukriBySlug(slug: string): Promise<SarkariNaukri | null> {
  const { data, error } = await db
    .from('sarkari_naukri')
    .select('*')
    .eq('slug', slug)
    .maybeSingle()
  if (error || !data) {
    if (error) console.error(`[sarkariNaukriService] getSarkariNaukriBySlug(${slug}) failed:`, error)
    return null
  }
  return mapRow(data as Record<string, unknown>)
}

// ── Create ────────────────────────────────────────────────────────────────────

export async function createSarkariNaukri(input: SarkariNaukriInput): Promise<SarkariNaukri> {
  const existing = await getSarkariNaukriBySlug(input.slug)
  if (existing) throw new Error(`Slug "${input.slug}" is already in use.`)

  const status = input.workflowStatus ?? 'draft'
  const publishedAt = status === 'published' ? new Date().toISOString() : null

  const { data, error } = await db
    .from('sarkari_naukri')
    .insert({
      slug: input.slug,
      recruitment_type: input.recruitmentType,
      title: input.title,
      title_hindi: input.titleHindi ?? null,
      organization: input.organization,
      organization_hindi: input.organizationHindi ?? null,
      department: input.department ?? null,
      state: input.state ?? null,
      district: input.district ?? null,
      category: input.category ?? null,
      vacancy_count: input.vacancyCount ?? null,
      eligibility: input.eligibility ?? null,
      age_limit: input.ageLimit ?? null,
      pay_scale: input.payScale ?? null,
      application_fee: input.applicationFee ?? null,
      description: input.description ?? null,
      description_hindi: input.descriptionHindi ?? null,
      notification_date: input.notificationDate ?? null,
      application_start_date: input.applicationStartDate ?? null,
      application_end_date: input.applicationEndDate ?? null,
      application_url: input.applicationUrl ?? null,
      official_notification_url: input.officialNotificationUrl ?? null,
      exam_date: input.examDate ?? null,
      admit_card_date: input.admitCardDate ?? null,
      admit_card_url: input.admitCardUrl ?? null,
      answer_key_date: input.answerKeyDate ?? null,
      answer_key_url: input.answerKeyUrl ?? null,
      exam_mode: input.examMode ?? null,
      result_date: input.resultDate ?? null,
      result_url: input.resultUrl ?? null,
      cutoff_marks: input.cutoffMarks ?? null,
      total_candidates: input.totalCandidates ?? null,
      pass_percentage: input.passPercentage ?? null,
      interview_date: input.interviewDate ?? null,
      document_verification_date: input.documentVerificationDate ?? null,
      merit_list_date: input.meritListDate ?? null,
      merit_list_url: input.meritListUrl ?? null,
      joining_details: input.joiningDetails ?? null,
      walk_in_date: input.walkInDate ?? null,
      walk_in_venue: input.walkInVenue ?? null,
      status: input.status ?? 'upcoming',
      is_new: input.isNew ?? false,
      is_featured: input.isFeatured ?? false,
      is_urgent: input.isUrgent ?? false,
      tags: input.tags ?? [],
      search_keywords: input.searchKeywords ?? [],
      seo_title: input.seoTitle ?? null,
      seo_description: input.seoDescription ?? null,
      image_id: input.imageId ?? null,
      alternate_links: input.alternateLinks ?? null,
      workflow_status: status,
      published_at: publishedAt,
      created_by: input.createdBy ?? null,
    })
    .select('*')
    .single()

  if (error) throw error
  const created = mapRow(data as Record<string, unknown>)
  // L5: saves must refresh the frontend's tagged caches (debounced batch —
  // silently skipped until the frontend integration is configured in settings).
  revalidateAfterSarkariNaukriSave({ slug: created.slug, state: created.state })
  return created
}

// ── Update ────────────────────────────────────────────────────────────────────

export async function updateSarkariNaukri(id: string, input: Partial<SarkariNaukriInput>, expectedUpdatedAt?: string): Promise<SarkariNaukri> {
  const updates: Record<string, unknown> = { updated_at: new Date().toISOString() }

  // Slug/state changes move the row between cache tags. Read the OLD identity
  // first (only on saves that touch them) so the previous tags are invalidated
  // too — otherwise a renamed slug stays stale on the frontend until timed ISR.
  const identityChanging = input.slug !== undefined || input.state !== undefined
  const oldRow = identityChanging ? await getSarkariNaukriById(id) : null

  const fieldMap: Record<string, string> = {
    slug: 'slug', recruitmentType: 'recruitment_type',
    title: 'title', titleHindi: 'title_hindi',
    organization: 'organization', organizationHindi: 'organization_hindi',
    department: 'department', state: 'state', district: 'district',
    category: 'category', vacancyCount: 'vacancy_count',
    eligibility: 'eligibility', ageLimit: 'age_limit', payScale: 'pay_scale',
    applicationFee: 'application_fee',
    description: 'description', descriptionHindi: 'description_hindi',
    notificationDate: 'notification_date',
    applicationStartDate: 'application_start_date',
    applicationEndDate: 'application_end_date',
    applicationUrl: 'application_url',
    officialNotificationUrl: 'official_notification_url',
    examDate: 'exam_date', admitCardDate: 'admit_card_date',
    admitCardUrl: 'admit_card_url', answerKeyDate: 'answer_key_date',
    answerKeyUrl: 'answer_key_url', examMode: 'exam_mode',
    resultDate: 'result_date', resultUrl: 'result_url',
    cutoffMarks: 'cutoff_marks', totalCandidates: 'total_candidates',
    passPercentage: 'pass_percentage',
    interviewDate: 'interview_date',
    documentVerificationDate: 'document_verification_date',
    meritListDate: 'merit_list_date', meritListUrl: 'merit_list_url',
    joiningDetails: 'joining_details', walkInDate: 'walk_in_date',
    walkInVenue: 'walk_in_venue',
    status: 'status', isNew: 'is_new', isFeatured: 'is_featured',
    isUrgent: 'is_urgent', tags: 'tags', searchKeywords: 'search_keywords',
    seoTitle: 'seo_title', seoDescription: 'seo_description',
    imageId: 'image_id', alternateLinks: 'alternate_links',
    createdBy: 'created_by',
  }

  for (const [key, col] of Object.entries(fieldMap)) {
    if ((input as Record<string, unknown>)[key] !== undefined) {
      updates[col] = (input as Record<string, unknown>)[key]
    }
  }

  if (input.workflowStatus !== undefined) {
    // App-layer pre-check (DB RLS + trigger are authoritative). Publishing needs publish_post.
    if (input.workflowStatus === 'published') {
      assertPermission(P.PUBLISH_POST, 'publish a recruitment')
    }
    updates.workflow_status = input.workflowStatus
    if (input.workflowStatus === 'published') {
      updates.published_at = new Date().toISOString()
    }
  }

  let query = db
    .from('sarkari_naukri')
    .update(updates)
    .eq('id', id)
  if (expectedUpdatedAt) query = query.eq('updated_at', expectedUpdatedAt)
  const { data, error } = await query.select('*')

  if (error) throw error
  if (expectedUpdatedAt && (!data || data.length === 0)) throw new SaveConflictError('This recruitment')
  // Zero rows under RLS = permission refusal (e.g. no edit_any_post and not the owner).
  assertAffected(data as unknown[] | null, 'edit this recruitment')
  const row = mapRow((data as Record<string, unknown>[])[0])
  // L5: revalidate the NEW identity, plus the OLD one when slug/state changed.
  // enqueueTags dedupes within the debounce window, so double-calls are free.
  revalidateAfterSarkariNaukriSave({ slug: row.slug, state: row.state })
  if (oldRow && (oldRow.slug !== row.slug || (oldRow.state ?? null) !== (row.state ?? null))) {
    revalidateAfterSarkariNaukriSave({ slug: oldRow.slug, state: oldRow.state })
  }
  // Owner batch 8, H3 — the social candidate hook for a vacancy. It fires on the PUBLISH
  // act only (the save that set workflow_status = 'published'), and only when the row is
  // also VERIFIED: an unverified vacancy has not been checked against the notice yet.
  if (input.workflowStatus === 'published') {
    queueVacancyCandidate(row)
  }
  return row
}

/**
 * Owner batch 8, H3 — the social candidate hook for a VACANCY.
 *
 * Fire-and-forget, and it never throws: a social failure must not block a publish or a
 * verify. `createCandidate` swallows its own errors and only logs them, and it also
 * refuses a `zz-test-` slug here (layer 1 of the three-layer test-content guard; the
 * Edge Function refuses it again, and social-publish refuses it a third time).
 *
 * The event is ALWAYS "published" for a vacancy, so a row that is verified and then
 * published collapses onto ONE idempotency key — and therefore one draft in the queue.
 * Two drafts of one notice would be two posts to the channel.
 */
function queueVacancyCandidate(row: SarkariNaukri): void {
  if (!mayQueueVacancyCandidate(row)) return
  void createCandidate({
    source_type: VACANCY_SOURCE_TYPE,
    source_id: row.id,
    event: VACANCY_CANDIDATE_EVENT,
    page_url: '',
    slug: row.slug,
  })
}

// ── Duplicate check (before a create) ─────────────────────────────────────────

/** A row that already covers this vacancy. */
export interface VacancyDuplicateHit {
  id: string
  slug: string
  title: string
  state: string | null
  workflowStatus: WorkflowStatus
  /** "slug" = the same URL; "title" = the same job under a different URL. */
  reason: 'slug' | 'title'
}

/**
 * Is this vacancy already in the table? Checks the exact slug AND a near-match on
 * the title's content words, and returns the rows it found so the editor can be
 * pointed at the existing page instead of creating a second copy of one notice.
 *
 * Read-only. The create path still refuses a duplicate slug on its own (see
 * createSarkariNaukri) — this is the EARLY warning, not the gate.
 */
export async function findVacancyDuplicates(
  slug: string,
  title: string,
): Promise<VacancyDuplicateHit[]> {
  const cleanSlug = (slug ?? '').trim().toLowerCase()
  const cleanTitle = (title ?? '').trim()
  if (!cleanSlug && !cleanTitle) return []

  const orParts: string[] = []
  if (cleanSlug) orParts.push(`slug.ilike.%${cleanSlug.replace(/[^a-z0-9-]/g, '')}%`)
  for (const token of distinctiveTitleTokens(cleanTitle)) {
    orParts.push(`title.ilike.%${token}%`)
  }
  if (orParts.length === 0) return []

  const { data, error } = await db
    .from('sarkari_naukri')
    .select('id, slug, title, state, workflow_status')
    .or(orParts.join(','))
    .limit(50)
  if (error) throw error

  const hits: VacancyDuplicateHit[] = []
  for (const row of (data ?? []) as Array<Record<string, unknown>>) {
    const rowSlug = String(row.slug ?? '')
    const rowTitle = String(row.title ?? '')
    const base = {
      id: String(row.id ?? ''),
      slug: rowSlug,
      title: rowTitle,
      state: (row.state as string | null) ?? null,
      workflowStatus: (row.workflow_status as WorkflowStatus) ?? 'draft',
    }
    if (cleanSlug && rowSlug.toLowerCase() === cleanSlug) {
      hits.push({ ...base, reason: 'slug' })
      continue
    }
    if (cleanTitle && vacancyTitleVerdict(cleanTitle, rowTitle).duplicate) {
      hits.push({ ...base, reason: 'title' })
    }
  }
  return hits
}

// ── Verification ─────────────────────────────────────────────────────────────

/**
 * Translate a verification trigger refusal into plain words for the editor.
 * The DB trigger (20260927140000) raises one of three guarded messages; we map
 * each to a human instruction so the UI never shows a raw Postgres error. The
 * PostgREST error is a plain object (NOT an instanceof Error), and its RAISE
 * text arrives on `.message`, so we read it directly.
 */
export function humanizeVerifyError(
  err: { message?: string; code?: string; details?: string; hint?: string } | null | undefined,
): string {
  const msg = String(err?.message ?? '')
  if (err?.code === '42501' || /permission denied/i.test(msg) || /publish_post/i.test(msg)) {
    return "You can’t verify this: your role doesn’t have the publish_post permission."
  }
  if (/official_notification_url/i.test(msg) || /notification url/i.test(msg)) {
    return "Can’t verify yet: add the official notification link (an http/https URL) and save first."
  }
  if (/application_end_date/i.test(msg) || /end date/i.test(msg)) {
    return "Can’t verify yet: set the application end date and save first."
  }
  return msg || 'Verification failed. Please try again.'
}

/**
 * Verify a recruitment against the official notification.
 * Sends a non-null verified_at value; the DB trigger replaces it with now()
 * and enforces preconditions (official_notification_url + application_end_date).
 * A trigger refusal is surfaced as an Error whose `.message` is plain words.
 */
export async function verifySarkariNaukri(id: string): Promise<SarkariNaukri> {
  const { data, error } = await db
    .from('sarkari_naukri')
    .update({ verified_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    .eq('id', id)
    .select('*')
  // The trigger RAISEs → PostgREST returns an error whose message is the guard
  // text; humanize it so callers can show it directly.
  if (error) throw new Error(humanizeVerifyError(error))
  if (!data || data.length === 0) {
    throw new Error('Verification was refused by the server (no rows updated). Check the official link, the application end date, and your publish permission.')
  }
  const row = mapRow(data[0] as Record<string, unknown>)
  // L5: verification flips verified_at-gated UI (result/merit link, dates) —
  // the frontend must drop its cached render of this vacancy.
  revalidateAfterSarkariNaukriSave({ slug: row.slug, state: row.state })
  // Owner batch 8, H3 — the second way a vacancy becomes publishable-and-verified. The
  // row may already have been published; the verification is what completes it, so the
  // candidate is queued from here too. The same idempotency key means the publish act
  // and the verify act can never leave two drafts of one notice.
  queueVacancyCandidate(row)
  return row
}

// ── Publish / Archive / Delete ────────────────────────────────────────────────

export async function publishSarkariNaukri(id: string): Promise<SarkariNaukri> {
  return updateSarkariNaukri(id, { workflowStatus: 'published' })
}

export async function archiveSarkariNaukri(id: string): Promise<SarkariNaukri> {
  return updateSarkariNaukri(id, { workflowStatus: 'archived' })
}

export async function deleteSarkariNaukri(id: string): Promise<void> {
  // Select the identity being deleted so the frontend caches can be dropped.
  const { data, error } = await db.from('sarkari_naukri').delete().eq('id', id).select('id, slug, state')
  if (error) throw error
  assertAffected(data as unknown[] | null, 'delete this recruitment')
  for (const r of (data ?? []) as { slug: string; state: string | null }[]) {
    revalidateAfterSarkariNaukriSave({ slug: r.slug, state: r.state })
  }
}

// ── Bulk operations ───────────────────────────────────────────────────────────

export async function bulkPublish(ids: string[]): Promise<void> {
  assertPermission(P.PUBLISH_POST, 'publish recruitments')
  // Select the changed identity so every caller gets revalidation for free.
  const { data, error } = await db
    .from('sarkari_naukri')
    .update({ workflow_status: 'published', published_at: new Date().toISOString() })
    .in('id', ids)
    .select('slug, state')
  if (error) throw error
  for (const r of (data ?? []) as { slug: string; state: string | null }[]) {
    revalidateAfterSarkariNaukriSave({ slug: r.slug, state: r.state })
  }
}

export async function bulkArchive(ids: string[]): Promise<void> {
  const { data, error } = await db
    .from('sarkari_naukri')
    .update({ workflow_status: 'archived' })
    .in('id', ids)
    .select('slug, state')
  if (error) throw error
  for (const r of (data ?? []) as { slug: string; state: string | null }[]) {
    revalidateAfterSarkariNaukriSave({ slug: r.slug, state: r.state })
  }
}

export async function bulkDelete(ids: string[]): Promise<void> {
  const { data, error } = await db.from('sarkari_naukri').delete().in('id', ids).select('slug, state')
  if (error) throw error
  for (const r of (data ?? []) as { slug: string; state: string | null }[]) {
    revalidateAfterSarkariNaukriSave({ slug: r.slug, state: r.state })
  }
}

// ── Search ────────────────────────────────────────────────────────────────────

export async function searchSarkariNaukri(query: string, limit = 20): Promise<SarkariNaukri[]> {
  if (!query.trim()) return []
  const { data, error } = await db
    .from('sarkari_naukri')
    .select('*')
    .or(`title.ilike.%${query}%,organization.ilike.%${query}%,department.ilike.%${query}%`)
    .order('updated_at', { ascending: false })
    .limit(limit)
  if (error) throw error
  return (data ?? []).map((r: any) => mapRow(r))
}

// ── Stats ─────────────────────────────────────────────────────────────────────

export async function getSarkariNaukriStats(): Promise<{
  total: number; exam: number; direct: number; published: number; featured: number
}> {
  const [total, exam, direct, published, featured] = await Promise.all([
    db.from('sarkari_naukri').select('id', { count: 'exact', head: true }),
    db.from('sarkari_naukri').select('id', { count: 'exact', head: true }).eq('recruitment_type', 'exam'),
    db.from('sarkari_naukri').select('id', { count: 'exact', head: true }).eq('recruitment_type', 'direct'),
    db.from('sarkari_naukri').select('id', { count: 'exact', head: true }).eq('workflow_status', 'published'),
    db.from('sarkari_naukri').select('id', { count: 'exact', head: true }).eq('is_featured', true),
  ])
  return {
    total: total.count ?? 0,
    exam: exam.count ?? 0,
    direct: direct.count ?? 0,
    published: published.count ?? 0,
    featured: featured.count ?? 0,
  }
}

// ── Facets (for filter dropdowns) ─────────────────────────────────────────────

export async function getStates(): Promise<{ state: string; count: number }[]> {
  const { data, error } = await db
    .from('sarkari_naukri')
    .select('state')
    .eq('workflow_status', 'published')
    .not('state', 'is', null)
  if (error) throw error
  // Aggregate client-side (Supabase doesn't support GROUP BY in select)
  const counts = new Map<string, number>()
  for (const row of (data ?? []) as { state: string }[]) {
    counts.set(row.state, (counts.get(row.state) ?? 0) + 1)
  }
  return Array.from(counts.entries())
    .map(([state, count]) => ({ state, count }))
    .sort((a, b) => b.count - a.count)
}

export async function getCategories(): Promise<{ category: string; count: number }[]> {
  const { data, error } = await db
    .from('sarkari_naukri')
    .select('category')
    .eq('workflow_status', 'published')
    .not('category', 'is', null)
  if (error) throw error
  const counts = new Map<string, number>()
  for (const row of (data ?? []) as { category: string }[]) {
    counts.set(row.category, (counts.get(row.category) ?? 0) + 1)
  }
  return Array.from(counts.entries())
    .map(([category, count]) => ({ category, count }))
    .sort((a, b) => b.count - a.count)
}
