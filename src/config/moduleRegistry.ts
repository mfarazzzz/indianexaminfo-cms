/**
 * moduleRegistry.ts — The single source of truth for all content modules.
 *
 * ARCHITECTURE:
 * - Each module is a first-class citizen with its own config, fields, validation, and lifecycle
 * - Modules are context-aware: fields adapt based on the parent entity type
 * - Entity types declare required vs optional modules
 * - The UI renders entirely from this registry — zero hardcoded module logic in components
 * - Adding a new module = add config here. No component changes needed.
 *
 * DESIGN PRINCIPLES:
 * - Progressive disclosure: essential fields first, advanced collapsed
 * - Repeatable collections modeled properly (not comma-separated hacks)
 * - Each module can have independent publish status and save state
 * - Context-aware fields: same module shows different fields per entity type
 */

import type { ContentType } from "@/types/exam";
// SelectionModel lives in types/selection.ts — neutral file owned by neither side.
// Re-exported here so existing `import { SelectionModel } from "@/config/moduleRegistry"`
// call-sites continue to work without changes.
export type { SelectionModel } from "@/types/selection";
export { ALL_SELECTION_MODELS } from "@/types/selection";
import type { SelectionModel } from "@/types/selection";

// Axis 1 vocabulary — mirrors the Postgres `entity_type` enum exactly.
// The exhaustiveness guard asserts every module covers all of these (or "*")
// or explicitly opts out. Adding a value here fails the test for any module
// that neither includes nor opts out of it — forcing a conscious decision.
export type EntityType = "exam" | "board" | "university-admission" | "recruitment" | "university-exam";
export const ALL_ENTITY_TYPES: EntityType[] = ["exam", "board", "university-admission", "recruitment", "university-exam"];

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// PILLAR → ENTITY TYPE — the single authority for "the pillar decides the type"
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// This mirrors the DB CHECK constraint `exams_pillar_entity_type_valid`. Every
// write path — the two editors AND Excel bulk import — MUST derive entity_type
// from the pillar through here, never from user input or a duplicated ternary.
//
// Four pillars are deterministic (one entity type each). Only entrance-exam
// carries a genuine choice: a competitive entrance exam ("exam"), or a
// counselling-route university admission ("university-admission"). For that
// pillar the editor offers the two, defaulting to "exam"; every other pillar
// has NO choice and the editor shows the type as read-only.

/** Entrance-exam is the ONLY pillar where the editor chooses the entity type. */
export const ENTRANCE_EXAM_ENTITY_CHOICES: EntityType[] = ["exam", "university-admission"];

/**
 * The fixed entity type for a pillar, or null when the pillar allows a choice
 * (currently only "entrance-exam"). Unknown pillars fall back to "exam" so a
 * brand-new pillar never silently writes an invalid pairing — it writes the
 * safe default and the DB constraint remains the backstop.
 */
export function entityTypeForPillar(pillar: string): EntityType | null {
  switch (pillar) {
    case "government-exam":
    case "govt-vacancy":
    case "sarkari-naukri":   // legacy alias for the recruitment pillar
      return "recruitment";
    case "board-exam":
    case "board-university": // legacy alias for the board pillar
      return "board";
    case "university-exam":
      return "university-exam";
    case "university-admission":
      return "university-admission";
    case "entrance-exam":
      return null;           // editor chooses exam | university-admission
    default:
      return "exam";
  }
}

/**
 * Resolve the entity type to WRITE for a pillar, honouring an editor's choice
 * only where the pillar actually allows one (entrance-exam). For every fixed
 * pillar the chosen value is ignored — the pillar wins. This is the function
 * every insert/upsert should call.
 */
export function resolveEntityType(pillar: string, chosen?: string | null): EntityType {
  const fixed = entityTypeForPillar(pillar);
  if (fixed !== null) return fixed;                 // pillar decides; ignore `chosen`
  // entrance-exam: accept a valid choice, else default to "exam".
  return ENTRANCE_EXAM_ENTITY_CHOICES.includes(chosen as EntityType)
    ? (chosen as EntityType)
    : "exam";
}

/**
 * The pillars the `exams` table actually ACCEPTS. Mirrored from the applied CHECK
 * constraint `exams_pillar_entity_type_valid`
 * (supabase/migrations/20260926023410_exams_pillar_entity_type_check.sql), which
 * pins each pillar to its legal entity_type. The `pillar_type` ENUM carries more
 * labels than this — `sarkari-naukri`, `sarkari-bharti`, `board-university`,
 * `university-admission`, `news`, `government-jobs`… — so a write can pass the
 * enum and still die with 23514 on the CHECK. Pinned by
 * src/config/examPillarConstraint.test.ts, which reads the migration file.
 */
export const EXAM_PILLARS: ExamPillarName[] = [
  "government-exam",
  "govt-vacancy",
  "entrance-exam",
  "board-exam",
  "university-exam",
];
export type ExamPillarName =
  | "government-exam"
  | "govt-vacancy"
  | "entrance-exam"
  | "board-exam"
  | "university-exam";

/** Labels for the pillar picker when the DB pillar list cannot be loaded. */
export const EXAM_PILLAR_OPTIONS: { value: ExamPillarName; label: string }[] = [
  { value: "government-exam", label: "Govt Exam" },
  { value: "govt-vacancy", label: "Govt Vacancy" },
  { value: "entrance-exam", label: "Entrance Exam" },
  { value: "board-exam", label: "Board Exam" },
  { value: "university-exam", label: "University Exam" },
];

/** Legacy/vocabulary label → the canonical pillar the CHECK accepts. */
const EXAM_PILLAR_ALIASES: Record<string, ExamPillarName> = {
  "sarkari-naukri": "government-exam",   // old name of the recruitment pillar
  "sarkari-bharti": "govt-vacancy",      // old name of the vacancy pillar
  "board-university": "board-exam",      // split in two in Sep 2026
  "government-jobs": "government-exam",
  "university-admission": "university-exam",
};

export function isExamPillar(value: string): value is ExamPillarName {
  return (EXAM_PILLARS as string[]).includes(value);
}

/**
 * Canonicalize a pillar for an `exams` write: legal pillar → itself, known legacy
 * alias → its replacement, anything else → null. Callers must DROP a null rather
 * than write the raw value — an unvalidated pillar is a guaranteed constraint
 * error, and the save then looks like a database failure to the editor.
 */
export function canonicalExamPillar(value?: string | null): ExamPillarName | null {
  if (!value) return null;
  const v = String(value).trim();
  if (isExamPillar(v)) return v;
  return EXAM_PILLAR_ALIASES[v] ?? null;
}

// Axis 3 — the LEVEL a module's data lives at. Every module must declare one so it's
// unambiguous where its content belongs and how it survives an edition rollover:
//   exam-identity     — stable across cycles, lives on the exam (e.g. syllabus, eligibility rules)
//   edition-cycle     — per-cycle, lives on the current edition's content_modules (dates, result, merit list)
//   accumulated-library — grows over time, never reset (previous papers, study material — exam_resources)
// The coverage test asserts every module declares a valid level (no silent omission).
export type ModuleLevel = "exam-identity" | "edition-cycle" | "accumulated-library";
export const ALL_MODULE_LEVELS: ModuleLevel[] = ["exam-identity", "edition-cycle", "accumulated-library"];

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// FIELD TYPES
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

export type FieldType =
  | "text"
  | "textarea"
  | "richtext"
  | "url"
  | "date"
  | "number"
  | "boolean"
  | "select"
  | "multi-select"
  | "file-upload"
  | "repeatable"
  | "fee-table"
  | "cutoff-table"
  | "schedule-table";

export interface FieldDef {
  key: string;
  label: string;
  type: FieldType;
  placeholder?: string;
  required?: boolean;
  hint?: string;
  options?: { value: string; label: string }[];
  /** For 'repeatable' type: defines the columns in each row */
  columns?: { key: string; label: string; type: "text" | "url" | "date" | "number"; placeholder?: string }[];
  /** Field group: 'essential' shows immediately, 'advanced' is collapsed */
  priority: "essential" | "advanced";
  /** Only show this field when entityType matches (empty = show for all) */
  contextFilter?: string[];
  /** Validation rule */
  validation?: { min?: number; max?: number; pattern?: string; message?: string };
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// MODULE DEFINITION
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

export interface ModuleDefinition {
  /** Unique identifier — matches content_type in DB */
  id: string;
  /** Display label */
  label: string;
  /** Icon emoji */
  icon: string;
  /** Short description for editors */
  description: string;
  /** Axis 1 — which entity types this module applies to */
  applicableTo: string[];  // ["recruitment", "exam", "board", "university-admission", "university-exam"] or ["*"] for all
  /**
   * Axis 2 — which selection models this module applies to.
   * OMITTED = applies to ALL selection models (backward compatible).
   * Only set this on modules whose relevance genuinely depends on how the
   * candidate is selected (e.g. Admit Card exists only for written-exam).
   */
  appliesToSelection?: SelectionModel[];
  /**
   * Explicit opt-outs for the exhaustiveness guard (moduleRegistry.coverage.test.ts).
   * A module must, for each axis, either COVER every defined value or list the
   * omitted values here with a reason. This makes "a new SelectionModel / entity
   * type was added and a module was forgotten" a TEST FAILURE, not a silent gap.
   * Omit these when the module already covers the whole axis (or uses "*").
   */
  selectionOptOut?: { value: SelectionModel; reason: string }[];
  entityOptOut?: { value: EntityType; reason: string }[];
  /** Module capabilities */
  capabilities: {
    supportsAttachments: boolean;
    supportsTimeline: boolean;
    supportsDownloads: boolean;
    supportsFAQs: boolean;
    supportsSEO: boolean;
    supportsAI: boolean;
    supportsVersionHistory: boolean;
    supportsPreview: boolean;
    isRepeatable: boolean;  // Can have multiple instances (e.g. multiple results)
  };
  /** Fields rendered in the module editor */
  fields: FieldDef[];
  /** Display order in the modules panel */
  displayOrder: number;
  /** Category for grouping in UI */
  category: "lifecycle" | "academic" | "resource" | "media" | "meta";
  /**
   * Axis 3 — the level this module's data lives at (exam-identity / edition-cycle /
   * accumulated-library). REQUIRED: the coverage test asserts every module declares one.
   * Determines where content belongs and how it survives an edition rollover.
   */
  level: ModuleLevel;
  /**
   * R2.2 (a): when FALSE, this module's applicability rule is DOCUMENTED but not
   * yet ALLOWED to hide the section in the CMS. The rule is present (so the coverage
   * guard applies and the panel no longer flags it "no rule"), but the ModulePanel
   * filter keeps the section visible. New rules ship with `enforceHiding: false`
   * until the owner approves switching hiding on; the existing rules leave it unset
   * (undefined) and keep hiding as they always have.
   */
  enforceHiding?: boolean;
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// ENTITY TYPE PROFILES
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

export interface EntityTypeProfile {
  id: string;
  label: string;
  description: string;
  icon: string;
  /** Modules that MUST have content before publishing */
  requiredModules: string[];
  /** Modules shown by default (but not mandatory) */
  defaultModules: string[];
  /** Additional fields shown in the General tab for this type */
  generalFields: FieldDef[];
  /** Additional fields for the Dates tab */
  dateFields: FieldDef[];
  /** Additional fields for the Eligibility tab */
  eligibilityFields: FieldDef[];
  /** Publish checklist — conditions that must be met */
  publishChecklist: { label: string; check: string }[];
}

export const ENTITY_TYPE_PROFILES: Record<string, EntityTypeProfile> = {
  recruitment: {
    id: "recruitment",
    label: "Government Recruitment",
    description: "Sarkari Naukri — SSC, IBPS, Railway, Defence, State PSC",
    icon: "🏛️",
    requiredModules: ["notification", "application", "vacancy-details"],
    defaultModules: ["notification", "application", "vacancy-details", "eligibility-details", "admit-card", "result"],
    publishChecklist: [
      { label: "Notification PDF uploaded", check: "module:notification.notificationPdfUrl" },
      { label: "Apply link provided", check: "module:application.applyOnlineUrl" },
      { label: "Vacancy count filled", check: "field:vacancy" },
      { label: "SEO title set", check: "field:seoTitle" },
    ],
    generalFields: [
      { key: "department", label: "Department / Ministry", type: "text", placeholder: "e.g. Ministry of Finance", priority: "essential" },
      { key: "postName", label: "Post Name(s)", type: "text", placeholder: "e.g. Probationary Officer, Clerk", priority: "essential" },
      { key: "totalPosts", label: "Total Posts", type: "number", placeholder: "e.g. 4500", priority: "essential" },
      { key: "jobLocation", label: "Job Location", type: "text", placeholder: "e.g. All India / State-wise", priority: "essential" },
      { key: "payScale", label: "Pay Scale / Salary", type: "text", placeholder: "e.g. ₹23,700 – ₹42,020", priority: "advanced" },
      { key: "groupLevel", label: "Group / Level", type: "select", priority: "advanced",
        options: [{ value: "group-a", label: "Group A" }, { value: "group-b", label: "Group B" }, { value: "group-c", label: "Group C" }, { value: "group-d", label: "Group D" }] },
      { key: "probationPeriod", label: "Probation Period", type: "text", placeholder: "e.g. 2 years", priority: "advanced" },
    ],
    dateFields: [
      { key: "notificationDate", label: "Notification Date", type: "date", priority: "essential" },
      { key: "lastDateApply", label: "Last Date to Apply", type: "date", priority: "essential", required: true },
      { key: "feeLastDate", label: "Fee Payment Last Date", type: "date", priority: "essential" },
      { key: "correctionWindow", label: "Correction Window", type: "date", priority: "advanced" },
      { key: "examDate", label: "Exam Date (tentative)", type: "date", priority: "essential" },
    ],
    eligibilityFields: [
      { key: "reservationPolicy", label: "Reservation Policy", type: "textarea", placeholder: "OBC-NCL 27%, SC 15%, ST 7.5%, EWS 10%…", priority: "essential" },
      { key: "physicalStandard", label: "Physical Standards", type: "textarea", placeholder: "Height, chest, eyesight (if applicable)", priority: "advanced" },
      { key: "medicalFitness", label: "Medical Fitness", type: "textarea", placeholder: "Medical standards required", priority: "advanced" },
      { key: "experienceRequired", label: "Experience Required", type: "text", placeholder: "e.g. 2 years in relevant field", priority: "advanced" },
    ],
  },

  exam: {
    id: "exam",
    label: "Entrance Exam",
    description: "JEE, NEET, GATE, CAT, CLAT, CUET and competitive exams",
    icon: "📝",
    requiredModules: ["notification", "application"],
    defaultModules: ["notification", "application", "exam-pattern", "syllabus", "admit-card", "answer-key", "result"],
    publishChecklist: [
      { label: "Conducting body filled", check: "field:conductingBody" },
      { label: "Exam pattern defined", check: "module:exam-pattern" },
      { label: "SEO title set", check: "field:seoTitle" },
    ],
    generalFields: [
      { key: "examDuration", label: "Exam Duration", type: "text", placeholder: "e.g. 3 hours", priority: "essential" },
      { key: "totalMarks", label: "Total Marks", type: "number", placeholder: "e.g. 720", priority: "essential" },
      { key: "totalQuestions", label: "Total Questions", type: "number", placeholder: "e.g. 200", priority: "essential" },
      { key: "negativeMarking", label: "Negative Marking", type: "text", placeholder: "e.g. -1/3 per wrong answer", priority: "essential" },
      { key: "examMode", label: "Exam Mode", type: "select", priority: "essential",
        options: [{ value: "online", label: "Online (CBT)" }, { value: "offline", label: "Offline (Pen & Paper)" }, { value: "hybrid", label: "Hybrid" }] },
      { key: "examMedium", label: "Medium / Language", type: "text", placeholder: "e.g. English, Hindi, Bilingual", priority: "advanced" },
      { key: "numberOfAttempts", label: "Max Attempts", type: "text", placeholder: "e.g. No limit / 3 attempts", priority: "advanced" },
      { key: "examFrequency", label: "Exam Frequency", type: "select", priority: "advanced",
        options: [{ value: "annual", label: "Annual" }, { value: "biannual", label: "Biannual" }, { value: "monthly", label: "Monthly" }, { value: "irregular", label: "Irregular" }] },
    ],
    dateFields: [
      { key: "registrationOpen", label: "Registration Opens", type: "date", priority: "essential" },
      { key: "registrationClose", label: "Registration Closes", type: "date", priority: "essential", required: true },
      { key: "examWindowStart", label: "Exam Window Start", type: "date", priority: "essential" },
      { key: "examWindowEnd", label: "Exam Window End", type: "date", priority: "advanced" },
      { key: "resultExpected", label: "Result Expected", type: "date", priority: "advanced" },
    ],
    eligibilityFields: [
      { key: "acceptedBy", label: "Score Accepted By", type: "textarea", placeholder: "IITs, NITs, IIITs, GFTIs…", priority: "essential" },
      { key: "subjectRequirements", label: "Subject Requirements", type: "textarea", placeholder: "PCM with 75% in 12th…", priority: "advanced" },
      { key: "numberOfPapers", label: "Number of Papers", type: "text", placeholder: "e.g. Paper 1 + Paper 2", priority: "advanced" },
    ],
  },

  board: {
    id: "board",
    label: "Board Exam",
    description: "CBSE, ICSE, State Boards — class 10/12 examinations",
    icon: "🏫",
    requiredModules: ["date-sheet"],
    defaultModules: ["date-sheet", "syllabus", "admit-card", "result"],
    publishChecklist: [
      { label: "Board name filled", check: "typeField:boardName" },
      { label: "Class specified", check: "typeField:className" },
      { label: "SEO title set", check: "field:seoTitle" },
    ],
    generalFields: [
      { key: "boardName", label: "Board Name", type: "text", placeholder: "e.g. CBSE, UP Board, Maharashtra Board", priority: "essential", required: true },
      { key: "className", label: "Class / Grade", type: "text", placeholder: "e.g. Class 10, Class 12", priority: "essential", required: true },
      { key: "stream", label: "Stream", type: "select", priority: "essential",
        options: [{ value: "science", label: "Science" }, { value: "commerce", label: "Commerce" }, { value: "arts", label: "Arts / Humanities" }, { value: "all", label: "All Streams" }] },
      { key: "examSession", label: "Exam Session", type: "text", placeholder: "e.g. March 2026", priority: "essential" },
      { key: "totalStudents", label: "Total Students Registered", type: "number", placeholder: "e.g. 3500000", priority: "advanced" },
    ],
    dateFields: [
      { key: "practicalStartDate", label: "Practical Exam Start", type: "date", priority: "essential" },
      { key: "theoryStartDate", label: "Theory Exam Start", type: "date", priority: "essential" },
      { key: "theoryEndDate", label: "Theory Exam End", type: "date", priority: "essential" },
      { key: "compartmentDate", label: "Compartment Exam Date", type: "date", priority: "advanced" },
      { key: "resultDate", label: "Result Declaration Date", type: "date", priority: "advanced" },
    ],
    eligibilityFields: [
      { key: "regularsOnly", label: "Regular Students Only?", type: "boolean", priority: "advanced" },
      { key: "privateCandidate", label: "Private Candidate Allowed?", type: "boolean", priority: "advanced" },
      { key: "attendanceRequired", label: "Min Attendance Required", type: "text", placeholder: "e.g. 75%", priority: "advanced" },
    ],
  },

  "university-admission": {
    id: "university-admission",
    label: "University Admission",
    description: "DU, JNU, State Universities — program admissions",
    icon: "🎓",
    requiredModules: ["application"],
    defaultModules: ["application", "eligibility-details", "counselling", "merit-list"],
    publishChecklist: [
      { label: "University name filled", check: "typeField:universityName" },
      { label: "Program name filled", check: "typeField:programName" },
      { label: "Admission basis specified", check: "typeField:admissionBasis" },
      { label: "SEO title set", check: "field:seoTitle" },
    ],
    generalFields: [
      { key: "universityName", label: "University Name", type: "text", placeholder: "e.g. Delhi University, JNU", priority: "essential", required: true },
      { key: "programName", label: "Program / Course", type: "text", placeholder: "e.g. B.Tech CSE, MBA, B.A. Hons", priority: "essential", required: true },
      { key: "degreeType", label: "Degree Type", type: "select", priority: "essential",
        options: [{ value: "ug", label: "Undergraduate (UG)" }, { value: "pg", label: "Postgraduate (PG)" }, { value: "diploma", label: "Diploma" }, { value: "phd", label: "Ph.D" }, { value: "certificate", label: "Certificate" }] },
      { key: "courseDuration", label: "Course Duration", type: "text", placeholder: "e.g. 4 years", priority: "essential" },
      { key: "admissionBasis", label: "Admission Based On", type: "text", placeholder: "e.g. CUET Score / JEE Rank / Merit", priority: "essential" },
      { key: "totalSeats", label: "Total Seats", type: "number", placeholder: "e.g. 500", priority: "essential" },
      { key: "accreditation", label: "Accreditation", type: "text", placeholder: "e.g. NAAC A++, NBA", priority: "advanced" },
      { key: "campusLocation", label: "Campus Location", type: "text", placeholder: "e.g. New Delhi", priority: "advanced" },
    ],
    dateFields: [
      { key: "admissionOpen", label: "Admission Portal Opens", type: "date", priority: "essential" },
      { key: "admissionClose", label: "Admission Portal Closes", type: "date", priority: "essential", required: true },
      { key: "counsellingStart", label: "Counselling Start", type: "date", priority: "essential" },
      { key: "classesBegin", label: "Classes Begin", type: "date", priority: "advanced" },
    ],
    eligibilityFields: [
      { key: "entranceExam", label: "Entrance Exam Required", type: "text", placeholder: "e.g. CUET-UG, JEE Main", priority: "essential" },
      { key: "minimumPercentage", label: "Minimum % Required", type: "text", placeholder: "e.g. 50% in 10+2", priority: "essential" },
      { key: "domicileRequired", label: "Domicile Required?", type: "boolean", priority: "advanced" },
      { key: "lateralEntry", label: "Lateral Entry Available?", type: "boolean", priority: "advanced" },
    ],
  },

  "university-exam": {
    id: "university-exam",
    label: "University Exam",
    description: "Semester / annual exams for already-enrolled students — date-sheets, results, revaluation, back papers",
    icon: "📚",
    requiredModules: ["date-sheet"],
    // Enrolled-student lifecycle: schedule → sit exam → result → revaluation/back-paper.
    // NO application / counselling / merit-list / seat-allotment / cutoff (those are admission).
    defaultModules: ["date-sheet", "admit-card", "syllabus", "result", "revaluation"],
    publishChecklist: [
      { label: "University name filled", check: "typeField:universityName" },
      { label: "Exam session / semester specified", check: "typeField:examSession" },
      { label: "Date sheet published", check: "module:date-sheet" },
      { label: "SEO title set", check: "field:seoTitle" },
    ],
    generalFields: [
      { key: "universityName", label: "University Name", type: "text", placeholder: "e.g. Delhi University, IGNOU", priority: "essential", required: true },
      { key: "examSession", label: "Exam Session / Semester", type: "text", placeholder: "e.g. Dec 2025 Semester, Term-End June 2026", priority: "essential", required: true },
      { key: "examType", label: "Exam Type", type: "select", priority: "essential",
        options: [{ value: "semester", label: "Semester Exam" }, { value: "annual", label: "Annual Exam" }, { value: "term-end", label: "Term-End Exam" }, { value: "supplementary", label: "Supplementary / Back Paper" }] },
      { key: "programName", label: "Program / Course", type: "text", placeholder: "e.g. B.A., B.Com, MBA", priority: "essential" },
      { key: "examMode", label: "Exam Mode", type: "select", priority: "advanced",
        options: [{ value: "offline", label: "Offline (Pen & Paper)" }, { value: "online", label: "Online (CBT)" }, { value: "hybrid", label: "Hybrid" }] },
    ],
    dateFields: [
      { key: "dateSheetRelease", label: "Date Sheet Release", type: "date", priority: "essential" },
      { key: "examStart", label: "Exam Start Date", type: "date", priority: "essential", required: true },
      { key: "examEnd", label: "Exam End Date", type: "date", priority: "essential" },
      { key: "resultDate", label: "Result Declaration Date", type: "date", priority: "advanced" },
    ],
    eligibilityFields: [
      { key: "enrolledOnly", label: "Enrolled Students Only?", type: "boolean", priority: "advanced" },
      { key: "attendanceRequired", label: "Min Attendance Required", type: "text", placeholder: "e.g. 75%", priority: "advanced" },
    ],
  },
};

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// MODULE REGISTRY — All content modules
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

export const MODULE_REGISTRY: ModuleDefinition[] = [

  // ─── R2.2 (a): the 12 module_registry DB slugs that had NO TS rule ─────────
  // These close the DB/TS vocabulary gap that forced the old silent fail-open.
  // Each now DECLARES an applicability rule (so the coverage guard applies and the
  // panel stops flagging it "no rule"), but every one ships with
  // `enforceHiding: false` and NO fields: the rule documents where the section
  // belongs; the owner has NOT approved switching rule-based hiding on yet, so
  // nothing here can hide a section this turn. The applicability is set so that
  // every entity type which CURRENTLY holds stored content for the slug is COVERED
  // (overview / eligibility / important-dates / news cover all; application-process
  // covers exam/university-admission/recruitment/board because one board edition
  // stores it) — so even if enforcement were switched on, no stored data would be
  // hidden, independent of the stored-data guard. See moduleHideReport.test.ts.

  {
    id: "overview", label: "Overview", icon: "📄",
    description: "A short plain-language summary of the exam or admission",
    applicableTo: ["*"], category: "meta", level: "exam-identity", displayOrder: 0.1,
    enforceHiding: false, fields: [],
    capabilities: { supportsAttachments: false, supportsTimeline: false, supportsDownloads: false, supportsFAQs: false, supportsSEO: true, supportsAI: true, supportsVersionHistory: true, supportsPreview: true, isRepeatable: false },
  },
  {
    id: "eligibility", label: "Eligibility", icon: "✅",
    description: "Who can apply — qualifications, conditions",
    applicableTo: ["*"], category: "academic", level: "exam-identity", displayOrder: 0.3,
    enforceHiding: false, fields: [],
    capabilities: { supportsAttachments: false, supportsTimeline: false, supportsDownloads: false, supportsFAQs: true, supportsSEO: true, supportsAI: true, supportsVersionHistory: true, supportsPreview: true, isRepeatable: false },
  },
  {
    id: "important-dates", label: "Important Dates", icon: "📅",
    description: "The key dates timeline for the cycle",
    applicableTo: ["*"], category: "lifecycle", level: "edition-cycle", displayOrder: 0.2,
    enforceHiding: false, fields: [],
    capabilities: { supportsAttachments: false, supportsTimeline: true, supportsDownloads: false, supportsFAQs: false, supportsSEO: true, supportsAI: true, supportsVersionHistory: true, supportsPreview: true, isRepeatable: false },
  },
  {
    id: "news", label: "News & Updates", icon: "📰",
    description: "Dated updates and announcements for the record",
    applicableTo: ["*"], category: "meta", level: "edition-cycle", displayOrder: 0.5,
    enforceHiding: false, fields: [],
    capabilities: { supportsAttachments: true, supportsTimeline: true, supportsDownloads: false, supportsFAQs: false, supportsSEO: true, supportsAI: false, supportsVersionHistory: true, supportsPreview: true, isRepeatable: true },
  },
  {
    id: "application-process", label: "Application Process", icon: "📝",
    description: "How and where to apply, step by step",
    applicableTo: ["exam", "university-admission", "recruitment", "board"],
    entityOptOut: [{ value: "university-exam", reason: "Semester exams have no application process — students are already enrolled" }],
    category: "lifecycle", level: "edition-cycle", displayOrder: 0.4,
    enforceHiding: false, fields: [],
    capabilities: { supportsAttachments: false, supportsTimeline: true, supportsDownloads: false, supportsFAQs: true, supportsSEO: true, supportsAI: true, supportsVersionHistory: true, supportsPreview: true, isRepeatable: false },
  },
  {
    id: "selection-process", label: "Selection Process", icon: "🧭",
    description: "The stages a candidate passes through to be selected",
    applicableTo: ["recruitment", "exam", "university-admission"],
    entityOptOut: [
      { value: "board", reason: "Boards publish a result, not a recruitment-style selection process" },
      { value: "university-exam", reason: "Semester exams have no selection process — enrollment is already done" },
    ],
    category: "academic", level: "exam-identity", displayOrder: 0.6,
    enforceHiding: false, fields: [],
    capabilities: { supportsAttachments: false, supportsTimeline: false, supportsDownloads: false, supportsFAQs: true, supportsSEO: true, supportsAI: true, supportsVersionHistory: true, supportsPreview: true, isRepeatable: false },
  },
  {
    id: "documents-required", label: "Documents Required", icon: "📑",
    description: "The documents a candidate must keep ready",
    applicableTo: ["recruitment"],
    entityOptOut: [
      { value: "exam", reason: "Entrance exam document lists ride the application module, not this section" },
      { value: "board", reason: "Boards issue certificates; a required-documents list is a recruitment concept" },
      { value: "university-admission", reason: "Admission reporting documents live in the counselling module" },
      { value: "university-exam", reason: "Enrolled students already submitted their documents at admission" },
    ],
    category: "resource", level: "exam-identity", displayOrder: 0.7,
    enforceHiding: false, fields: [],
    capabilities: { supportsAttachments: true, supportsTimeline: false, supportsDownloads: true, supportsFAQs: false, supportsSEO: true, supportsAI: true, supportsVersionHistory: true, supportsPreview: true, isRepeatable: false },
  },
  {
    id: "reservation", label: "Reservation Policy", icon: "🧩",
    description: "Category-wise reservation and quotas",
    applicableTo: ["recruitment"],
    entityOptOut: [
      { value: "exam", reason: "Reservation is a government-recruitment policy, not an entrance-exam section" },
      { value: "board", reason: "Boards grade marks; reservation is a recruitment policy concept" },
      { value: "university-admission", reason: "Admission seat reservations live in the seat-matrix, not here" },
      { value: "university-exam", reason: "Semester exams have no reservation policy section" },
    ],
    category: "academic", level: "exam-identity", displayOrder: 0.8,
    enforceHiding: false, fields: [],
    capabilities: { supportsAttachments: false, supportsTimeline: false, supportsDownloads: false, supportsFAQs: false, supportsSEO: true, supportsAI: false, supportsVersionHistory: true, supportsPreview: true, isRepeatable: false },
  },
  {
    id: "age-limit", label: "Age Limit", icon: "🎂",
    description: "Minimum and maximum age with relaxations",
    applicableTo: ["recruitment"],
    entityOptOut: [
      { value: "exam", reason: "Entrance exam age rules are stated in eligibility, not a separate age-limit section" },
      { value: "board", reason: "Board exams have no age-limit section" },
      { value: "university-admission", reason: "Admission age rules live in the eligibility criteria" },
      { value: "university-exam", reason: "Semester exams have no age-limit section" },
    ],
    category: "academic", level: "exam-identity", displayOrder: 0.9,
    enforceHiding: false, fields: [],
    capabilities: { supportsAttachments: false, supportsTimeline: false, supportsDownloads: false, supportsFAQs: false, supportsSEO: true, supportsAI: true, supportsVersionHistory: true, supportsPreview: true, isRepeatable: false },
  },
  {
    id: "salary", label: "Salary & Pay Scale", icon: "💰",
    description: "Pay scale and allowances for the post",
    applicableTo: ["recruitment"],
    entityOptOut: [
      { value: "exam", reason: "Entrance exams lead to a course, not a salary — pay scale is a job concept" },
      { value: "board", reason: "Board exams have no salary" },
      { value: "university-admission", reason: "Admissions have no pay scale; it is a recruitment concept" },
      { value: "university-exam", reason: "Semester exams have no salary" },
    ],
    category: "academic", level: "exam-identity", displayOrder: 0.95,
    enforceHiding: false, fields: [],
    capabilities: { supportsAttachments: false, supportsTimeline: false, supportsDownloads: false, supportsFAQs: false, supportsSEO: true, supportsAI: true, supportsVersionHistory: true, supportsPreview: true, isRepeatable: false },
  },
  {
    id: "cut-off", label: "Cut-off", icon: "📊",
    description: "Category-wise cut-off marks (the board/university slug; distinct from the recruitment 'cutoff' module)",
    applicableTo: ["exam", "university-admission", "board", "university-exam"],
    entityOptOut: [{ value: "recruitment", reason: "Recruitment cut-offs are the separate 'cutoff' module, not this board/university slug" }],
    category: "lifecycle", level: "edition-cycle", displayOrder: 6.5,
    enforceHiding: false, fields: [],
    capabilities: { supportsAttachments: true, supportsTimeline: false, supportsDownloads: true, supportsFAQs: true, supportsSEO: true, supportsAI: true, supportsVersionHistory: true, supportsPreview: true, isRepeatable: true },
  },
  {
    id: "practical-exams", label: "Practical Exams", icon: "🔬",
    description: "Practical / lab exam schedule for board and university exams",
    applicableTo: ["board", "university-exam"],
    entityOptOut: [
      { value: "exam", reason: "Entrance exams are written or computer-based, not practical exams" },
      { value: "university-admission", reason: "Admission has no practical exam stage" },
      { value: "recruitment", reason: "Recruitment has no practical exam section; skill tests live in the merit process" },
    ],
    category: "academic", level: "edition-cycle", displayOrder: 12.9,
    enforceHiding: false, fields: [],
    capabilities: { supportsAttachments: true, supportsTimeline: true, supportsDownloads: false, supportsFAQs: false, supportsSEO: true, supportsAI: false, supportsVersionHistory: true, supportsPreview: true, isRepeatable: false },
  },

  // ─── LIFECYCLE MODULES ─────────────────────────────────────────────────────

  {
    id: "notification",
    label: "Notification",
    icon: "🔔",
    description: "Official notification / recruitment advertisement",
    applicableTo: ["*"],
    category: "lifecycle",
    level: "edition-cycle",
    displayOrder: 1,
    capabilities: {
      supportsAttachments: true, supportsTimeline: true, supportsDownloads: true,
      supportsFAQs: true, supportsSEO: true, supportsAI: true,
      supportsVersionHistory: true, supportsPreview: true, isRepeatable: false,
    },
    fields: [
      { key: "notificationTitle", label: "Notification Title", type: "text", priority: "essential", required: true, placeholder: "Official notification headline" },
      { key: "notificationDate", label: "Notification Date", type: "date", priority: "essential", required: true },
      { key: "summary", label: "Summary", type: "textarea", priority: "essential", placeholder: "Brief overview of the notification" },
      { key: "notificationPdfUrl", label: "Notification PDF URL", type: "url", priority: "essential", placeholder: "https://…/notification.pdf", hint: "Official PDF from conducting body" },
      { key: "officialPageUrl", label: "Official Notification Page", type: "url", priority: "essential", placeholder: "https://…/official-page" },
      { key: "applyLink", label: "Apply Online Link", type: "url", priority: "essential", placeholder: "https://…/apply" },
      // Context-aware: only for recruitment
      { key: "vacancyCount", label: "Total Vacancies", type: "number", priority: "essential", placeholder: "e.g. 4455", contextFilter: ["recruitment"] },
      { key: "advertisementNo", label: "Advertisement Number", type: "text", priority: "advanced", placeholder: "e.g. IBPS/CRP-PO/MT-XIV", contextFilter: ["recruitment"] },
      // Repeatable: corrigendum / amendments
      { key: "corrigendums", label: "Corrigendum / Amendments", type: "repeatable", priority: "advanced",
        columns: [{ key: "date", label: "Date", type: "date" }, { key: "title", label: "Title", type: "text", placeholder: "Amendment description" }, { key: "url", label: "PDF URL", type: "url", placeholder: "https://…" }],
        hint: "Add each corrigendum or amendment to the original notification" },
      { key: "importantInstructions", label: "Important Instructions", type: "textarea", priority: "advanced", placeholder: "Key points candidates must know" },
    ],
  },

  {
    id: "application",
    label: "Application",
    icon: "📝",
    description: "Application form, fee, documents, and process",
    applicableTo: ["*"],
    category: "lifecycle",
    level: "edition-cycle",
    displayOrder: 2,
    capabilities: {
      supportsAttachments: true, supportsTimeline: true, supportsDownloads: true,
      supportsFAQs: true, supportsSEO: true, supportsAI: true,
      supportsVersionHistory: true, supportsPreview: true, isRepeatable: false,
    },
    fields: [
      { key: "applicationStartDate", label: "Application Start Date", type: "date", priority: "essential", required: true },
      { key: "applicationEndDate", label: "Application End Date", type: "date", priority: "essential", required: true },
      { key: "lastDateFeePayment", label: "Last Date — Fee Payment", type: "date", priority: "essential" },
      { key: "correctionWindowStart", label: "Correction Window Start", type: "date", priority: "advanced" },
      { key: "correctionWindowEnd", label: "Correction Window End", type: "date", priority: "advanced" },
      { key: "applyOnlineUrl", label: "Apply Online URL", type: "url", priority: "essential", required: true, placeholder: "https://…/apply-online" },
      { key: "fees", label: "Application Fee (₹)", type: "fee-table", priority: "essential", hint: "Category-wise fee breakdown" },
      { key: "documentsRequired", label: "Documents Required", type: "repeatable", priority: "essential",
        columns: [{ key: "name", label: "Document", type: "text", placeholder: "e.g. Photograph" }, { key: "specs", label: "Specs", type: "text", placeholder: "e.g. 3.5x4.5cm, <50KB" }] },
      { key: "howToApply", label: "How to Apply (Steps)", type: "textarea", priority: "essential", placeholder: "Step-by-step instructions for candidates" },
      { key: "paymentMethods", label: "Payment Methods", type: "text", priority: "advanced", placeholder: "e.g. Online, Challan, UPI" },
      { key: "applicationFormPdf", label: "Offline Application Form PDF", type: "url", priority: "advanced", placeholder: "https://…/form.pdf" },
    ],
  },

  {
    id: "admit-card",
    label: "Admit Card",
    icon: "🪪",
    description: "Hall ticket release, download, and exam day instructions",
    applicableTo: ["*"],
    appliesToSelection: ["written-exam"], // hall ticket exists only for a sit-down exam
    selectionOptOut: [
      { value: "merit-based", reason: "No sit-down exam → no hall ticket" },
      { value: "interview-based", reason: "No sit-down exam → no hall ticket" },
      { value: "internal-admission", reason: "No sit-down exam → no hall ticket" },
    ],
    category: "lifecycle",
    level: "edition-cycle",
    displayOrder: 3,
    capabilities: {
      supportsAttachments: true, supportsTimeline: true, supportsDownloads: true,
      supportsFAQs: true, supportsSEO: true, supportsAI: true,
      supportsVersionHistory: true, supportsPreview: true, isRepeatable: true,
    },
    fields: [
      { key: "releaseDate", label: "Admit Card Release Date", type: "date", priority: "essential", required: true },
      { key: "examDate", label: "Exam Date", type: "date", priority: "essential" },
      { key: "downloadUrl", label: "Download Admit Card URL", type: "url", priority: "essential", required: true, placeholder: "https://…/admit-card" },
      { key: "loginMethod", label: "Login Method", type: "text", priority: "essential", placeholder: "e.g. Registration No. + DOB / Password" },
      { key: "examCentreDetails", label: "Exam Centre Details", type: "textarea", priority: "advanced", placeholder: "How to find centre, city-wise links" },
      { key: "downloadInstructions", label: "Download Steps", type: "textarea", priority: "essential", placeholder: "Step-by-step download guide" },
      { key: "importantInstructions", label: "Exam Day Instructions", type: "textarea", priority: "essential", placeholder: "What to carry, what is NOT allowed" },
      { key: "itemsToCarry", label: "Items to Carry", type: "repeatable", priority: "advanced",
        columns: [{ key: "item", label: "Item", type: "text", placeholder: "e.g. Photo ID, Admit Card printout" }] },
    ],
  },

  {
    id: "answer-key",
    label: "Answer Key",
    icon: "🔑",
    description: "Provisional / final answer key and objection window",
    applicableTo: ["recruitment", "exam", "university-admission"],
    appliesToSelection: ["written-exam"], // gate is the WRITTEN PAPER (selectionModel), not entity type — a written-exam university (VITEEE) publishes one
    selectionOptOut: [
      { value: "merit-based", reason: "No question paper → no answer key" },
      { value: "interview-based", reason: "No question paper → no answer key" },
      { value: "internal-admission", reason: "No question paper → no answer key" },
    ],
    entityOptOut: [
      { value: "board", reason: "Boards publish results, not challengeable answer keys" },
      { value: "university-exam", reason: "Semester exams publish results directly; corrections go through revaluation, not an answer key" },
    ],
    category: "lifecycle",
    level: "edition-cycle",
    displayOrder: 4,
    capabilities: {
      supportsAttachments: true, supportsTimeline: true, supportsDownloads: true,
      supportsFAQs: true, supportsSEO: true, supportsAI: false,
      supportsVersionHistory: true, supportsPreview: true, isRepeatable: true,
    },
    fields: [
      { key: "keyType", label: "Key Type", type: "select", priority: "essential", required: true,
        options: [{ value: "provisional", label: "Provisional" }, { value: "final", label: "Final" }, { value: "revised", label: "Revised" }] },
      { key: "releaseDate", label: "Release Date", type: "date", priority: "essential", required: true },
      { key: "answerKeyUrl", label: "Answer Key URL / PDF", type: "url", priority: "essential", required: true, placeholder: "https://…/answer-key" },
      { key: "challengeStartDate", label: "Challenge Window Start", type: "date", priority: "essential" },
      { key: "challengeEndDate", label: "Challenge Window End", type: "date", priority: "essential" },
      { key: "objectionFee", label: "Objection Fee (₹ per question)", type: "number", priority: "advanced", placeholder: "e.g. 200" },
      { key: "challengePortalUrl", label: "Challenge Portal URL", type: "url", priority: "advanced", placeholder: "https://…/challenge" },
      { key: "responseSheetUrl", label: "Response Sheet URL", type: "url", priority: "advanced", placeholder: "https://…/response-sheet" },
      { key: "instructions", label: "Instructions", type: "textarea", priority: "advanced", placeholder: "How to match answers, raise objections" },
    ],
  },

  {
    id: "result",
    label: "Result",
    icon: "🏆",
    description: "Result declaration, scorecards, and merit lists",
    applicableTo: ["*"],
    category: "lifecycle",
    level: "edition-cycle",
    displayOrder: 5,
    capabilities: {
      supportsAttachments: true, supportsTimeline: true, supportsDownloads: true,
      supportsFAQs: true, supportsSEO: true, supportsAI: true,
      supportsVersionHistory: true, supportsPreview: true, isRepeatable: true,
    },
    fields: [
      { key: "resultDate", label: "Result Declared Date", type: "date", priority: "essential", required: true },
      { key: "resultUrl", label: "Result / Scorecard URL", type: "url", priority: "essential", required: true, placeholder: "https://…/result" },
      { key: "scoreCardUrl", label: "Individual Score Card URL", type: "url", priority: "essential", placeholder: "https://…/score-card" },
      { key: "meritListUrl", label: "Merit List PDF URL", type: "url", priority: "advanced", placeholder: "https://…/merit-list.pdf" },
      { key: "cutoffApplicable", label: "Cutoff Applicable?", type: "boolean", priority: "advanced" },
      { key: "totalQualified", label: "Total Candidates Qualified", type: "number", priority: "advanced", placeholder: "e.g. 25000" },
      { key: "nextSteps", label: "Next Steps After Result", type: "textarea", priority: "essential", placeholder: "Document verification, interview, counselling" },
      { key: "additionalLinks", label: "Additional Result Links", type: "repeatable", priority: "advanced",
        columns: [{ key: "label", label: "Label", type: "text", placeholder: "e.g. Category-wise list" }, { key: "url", label: "URL", type: "url", placeholder: "https://…" }] },
    ],
  },

  {
    id: "cutoff",
    label: "Cut Off",
    icon: "📊",
    description: "Category-wise cutoff marks and trends",
    applicableTo: ["recruitment", "exam", "university-admission"],
    // Cutoffs apply across ALL selection models: written-exam scores, merit lists,
    // interview panels, and internal-admission counselling all publish cutoffs.
    appliesToSelection: ["written-exam", "merit-based", "interview-based", "internal-admission"],
    entityOptOut: [
      { value: "board", reason: "Boards report pass/division, not competitive cutoffs" },
      { value: "university-exam", reason: "Semester exams grade against fixed criteria, not a competitive cutoff" },
    ],
    category: "lifecycle",
    level: "edition-cycle",
    displayOrder: 6,
    capabilities: {
      supportsAttachments: true, supportsTimeline: false, supportsDownloads: true,
      supportsFAQs: true, supportsSEO: true, supportsAI: true,
      supportsVersionHistory: true, supportsPreview: true, isRepeatable: true,
    },
    fields: [
      { key: "cutoffYear", label: "Cutoff Year", type: "text", priority: "essential", required: true, placeholder: "2025" },
      { key: "cutoffStage", label: "Stage", type: "select", priority: "essential",
        options: [{ value: "prelims", label: "Prelims" }, { value: "mains", label: "Mains" }, { value: "final", label: "Final" }, { value: "interview", label: "Interview" }] },
      { key: "categoryWiseCutoff", label: "Category-wise Cutoff", type: "cutoff-table", priority: "essential", hint: "Add: Category → Cutoff Marks" },
      { key: "cutoffPdfUrl", label: "Official Cutoff PDF", type: "url", priority: "advanced", placeholder: "https://…/cutoff.pdf" },
      { key: "previousYearComparison", label: "Previous Year Comparison", type: "textarea", priority: "advanced", placeholder: "Year-wise trend analysis" },
    ],
  },

  {
    id: "counselling",
    label: "Counselling",
    icon: "🤝",
    description: "Counselling rounds, seat allotment, and choice filling",
    applicableTo: ["exam", "university-admission"],
    // Re-scoped: used by exam/university admission lifecycles; selection-agnostic
    // (unconstrained) so it serves internal-admission universities too.
    entityOptOut: [
      { value: "recruitment", reason: "Jobs use document-verification/final-selection, not counselling" },
      { value: "board", reason: "Boards have no seat counselling" },
      { value: "university-exam", reason: "Counselling is an admission stage; enrolled-student exams have none" },
    ],
    category: "lifecycle",
    level: "edition-cycle",
    displayOrder: 7,
    capabilities: {
      supportsAttachments: true, supportsTimeline: true, supportsDownloads: true,
      supportsFAQs: true, supportsSEO: true, supportsAI: true,
      supportsVersionHistory: true, supportsPreview: true, isRepeatable: true,
    },
    fields: [
      { key: "counsellingBody", label: "Counselling Body", type: "text", priority: "essential", placeholder: "e.g. JoSAA, CCAA, State Authority" },
      { key: "registrationUrl", label: "Registration Portal URL", type: "url", priority: "essential", placeholder: "https://…/counselling-register" },
      { key: "rounds", label: "Counselling Rounds", type: "repeatable", priority: "essential",
        columns: [{ key: "round", label: "Round", type: "text", placeholder: "e.g. Round 1" }, { key: "startDate", label: "Start", type: "date" }, { key: "endDate", label: "End", type: "date" }, { key: "resultDate", label: "Result", type: "date" }] },
      { key: "choiceFillingGuide", label: "Choice Filling Guide", type: "textarea", priority: "essential", placeholder: "How to fill preferences, tips" },
      { key: "documentsForReporting", label: "Documents for Reporting", type: "repeatable", priority: "advanced",
        columns: [{ key: "document", label: "Document", type: "text", placeholder: "e.g. Original marksheet" }] },
      { key: "seatMatrix", label: "Seat Matrix URL", type: "url", priority: "advanced", placeholder: "https://…/seat-matrix" },
      { key: "feeStructure", label: "Fee After Allotment", type: "textarea", priority: "advanced", placeholder: "Acceptance fee, semester fee details" },
    ],
  },

  {
    id: "merit-list",
    label: "Merit List",
    icon: "📋",
    description: "Merit list publication and verification",
    applicableTo: ["recruitment", "university-admission"],
    // Re-scoped: the non-exam outcome document. Exam-based recruitment uses
    // Result instead, so exclude written-exam to avoid a duplicate outcome.
    appliesToSelection: ["merit-based", "interview-based", "internal-admission"],
    selectionOptOut: [{ value: "written-exam", reason: "Written exams publish Result (scorecard), not a merit list" }],
    entityOptOut: [
      { value: "exam", reason: "Entrance exams publish Result, not a merit list" },
      { value: "board", reason: "Boards publish Result, not a merit list" },
      { value: "university-exam", reason: "Merit lists are an admission stage; enrolled-student exams publish Result" },
    ],
    category: "lifecycle",
    level: "edition-cycle",
    displayOrder: 8,
    capabilities: {
      supportsAttachments: true, supportsTimeline: false, supportsDownloads: true,
      supportsFAQs: false, supportsSEO: true, supportsAI: false,
      supportsVersionHistory: true, supportsPreview: true, isRepeatable: true,
    },
    fields: [
      { key: "listType", label: "List Type", type: "select", priority: "essential",
        options: [{ value: "provisional", label: "Provisional" }, { value: "final", label: "Final" }, { value: "waiting", label: "Waiting List" }] },
      { key: "releaseDate", label: "Release Date", type: "date", priority: "essential", required: true },
      { key: "meritListUrl", label: "Merit List URL / PDF", type: "url", priority: "essential", required: true, placeholder: "https://…/merit-list.pdf" },
      { key: "totalSelected", label: "Total Selected", type: "number", priority: "essential", placeholder: "e.g. 5000" },
      { key: "verificationDates", label: "Document Verification Dates", type: "text", priority: "advanced", placeholder: "e.g. 15 July – 30 July 2025" },
      { key: "reportingVenue", label: "Reporting Venue", type: "textarea", priority: "advanced", placeholder: "Where to report for verification" },
    ],
  },

  // ─── NEW: non-exam selection lifecycle modules ─────────────────────────────

  {
    id: "document-verification",
    label: "Document Verification",
    icon: "📑",
    description: "Document verification schedule, venue, and required documents — the selection gate for merit/interview processes",
    applicableTo: ["recruitment"],
    appliesToSelection: ["merit-based", "interview-based"],
    selectionOptOut: [
      { value: "written-exam", reason: "Written-exam DV is folded into result/joining, not a standalone gate" },
      { value: "internal-admission", reason: "University verification happens at counselling/seat-allotment" },
    ],
    entityOptOut: [
      { value: "exam", reason: "Entrance exams verify at counselling, not a recruitment DV gate" },
      { value: "board", reason: "Boards have no DV stage" },
      { value: "university-admission", reason: "Universities verify at counselling/seat-allotment" },
      { value: "university-exam", reason: "Enrolled students are already verified; no DV stage" },
    ],
    category: "lifecycle",
    level: "edition-cycle",
    displayOrder: 9,
    capabilities: {
      supportsAttachments: true, supportsTimeline: true, supportsDownloads: true,
      supportsFAQs: true, supportsSEO: true, supportsAI: false,
      supportsVersionHistory: true, supportsPreview: true, isRepeatable: false,
    },
    fields: [
      { key: "startDate", label: "DV Start Date", type: "date", priority: "essential", required: true },
      { key: "endDate", label: "DV End Date", type: "date", priority: "essential" },
      { key: "venue", label: "Venue / Reporting Centre", type: "textarea", priority: "essential", placeholder: "Where candidates report for verification" },
      { key: "callLetterUrl", label: "DV Call Letter URL", type: "url", priority: "essential", placeholder: "https://…/dv-call-letter" },
      { key: "documentsRequired", label: "Documents to Bring", type: "repeatable", priority: "essential",
        columns: [{ key: "document", label: "Document", type: "text", placeholder: "e.g. Original 10th marksheet" }, { key: "notes", label: "Notes", type: "text", placeholder: "e.g. + 2 photocopies" }] },
      { key: "instructions", label: "Instructions", type: "textarea", priority: "advanced", placeholder: "What to expect, dress code, timings" },
    ],
  },

  {
    id: "interview-schedule",
    label: "Interview Schedule",
    icon: "🗣️",
    description: "Interview / personality-test dates, venue, and panel details",
    applicableTo: ["recruitment", "exam", "university-admission"],
    appliesToSelection: ["interview-based"],
    selectionOptOut: [
      { value: "written-exam", reason: "Written selection has no interview round" },
      { value: "merit-based", reason: "Merit selection has no interview round" },
      { value: "internal-admission", reason: "Admission is by allotment, not interview" },
    ],
    entityOptOut: [
      { value: "board", reason: "Boards have no interview" },
      { value: "university-exam", reason: "Semester exams have no interview round" },
    ],
    category: "lifecycle",
    level: "edition-cycle",
    displayOrder: 9.5,
    capabilities: {
      supportsAttachments: true, supportsTimeline: true, supportsDownloads: true,
      supportsFAQs: true, supportsSEO: true, supportsAI: false,
      supportsVersionHistory: true, supportsPreview: true, isRepeatable: true,
    },
    fields: [
      { key: "callLetterDate", label: "Call Letter Release Date", type: "date", priority: "essential" },
      { key: "callLetterUrl", label: "Interview Call Letter URL", type: "url", priority: "essential", placeholder: "https://…/interview-call-letter" },
      { key: "rounds", label: "Interview Rounds", type: "repeatable", priority: "essential",
        columns: [{ key: "round", label: "Round", type: "text", placeholder: "e.g. Technical / HR / GD" }, { key: "date", label: "Date", type: "date" }, { key: "venue", label: "Venue", type: "text", placeholder: "City / online" }] },
      { key: "marksWeightage", label: "Interview Weightage", type: "text", priority: "advanced", placeholder: "e.g. 100 marks / 25% of total" },
      { key: "instructions", label: "Instructions", type: "textarea", priority: "advanced", placeholder: "Documents to carry, reporting time" },
    ],
  },

  {
    id: "final-selection",
    label: "Final Selection",
    icon: "✅",
    description: "Final selected list / appointment where there is no exam scorecard",
    applicableTo: ["recruitment"],
    appliesToSelection: ["merit-based", "interview-based"],
    selectionOptOut: [
      { value: "written-exam", reason: "Written exams publish Result, not a separate final-selection list" },
      { value: "internal-admission", reason: "Universities allot seats, not appoint" },
    ],
    entityOptOut: [
      { value: "exam", reason: "Entrance exams publish Result" },
      { value: "board", reason: "Boards publish Result" },
      { value: "university-admission", reason: "Universities use seat-allotment" },
      { value: "university-exam", reason: "Semester exams publish Result, not a selection list" },
    ],
    category: "lifecycle",
    level: "edition-cycle",
    displayOrder: 9.7,
    capabilities: {
      supportsAttachments: true, supportsTimeline: false, supportsDownloads: true,
      supportsFAQs: false, supportsSEO: true, supportsAI: false,
      supportsVersionHistory: true, supportsPreview: true, isRepeatable: true,
    },
    fields: [
      { key: "releaseDate", label: "Final List Date", type: "date", priority: "essential", required: true },
      { key: "finalListUrl", label: "Final Selection List URL / PDF", type: "url", priority: "essential", required: true, placeholder: "https://…/final-selection.pdf" },
      { key: "totalSelected", label: "Total Selected", type: "number", priority: "essential", placeholder: "e.g. 1200" },
      { key: "joiningDetails", label: "Joining / Appointment Details", type: "textarea", priority: "advanced", placeholder: "Reporting date, posting, next steps" },
    ],
  },

  {
    id: "seat-allotment",
    label: "Seat Allotment",
    icon: "🎟️",
    description: "Round-wise seat allotment and acceptance — the admission analogue of a result",
    applicableTo: ["university-admission"],
    appliesToSelection: ["internal-admission"],
    selectionOptOut: [
      { value: "written-exam", reason: "Seat allotment is an admission outcome, not an exam outcome" },
      { value: "merit-based", reason: "Recruitment merit uses final-selection, not seat allotment" },
      { value: "interview-based", reason: "Recruitment interview uses final-selection, not seat allotment" },
    ],
    entityOptOut: [
      { value: "recruitment", reason: "Jobs appoint via final-selection" },
      { value: "exam", reason: "Entrance exams route to counselling, not per-exam seat allotment" },
      { value: "board", reason: "Boards have no seat allotment" },
      { value: "university-exam", reason: "Seat allotment is an admission stage; enrolled students already hold a seat" },
    ],
    category: "lifecycle",
    level: "edition-cycle",
    displayOrder: 9.9,
    capabilities: {
      supportsAttachments: true, supportsTimeline: true, supportsDownloads: true,
      supportsFAQs: true, supportsSEO: true, supportsAI: false,
      supportsVersionHistory: true, supportsPreview: true, isRepeatable: true,
    },
    fields: [
      { key: "rounds", label: "Allotment Rounds", type: "repeatable", priority: "essential",
        columns: [{ key: "round", label: "Round", type: "text", placeholder: "e.g. Round 1" }, { key: "allotmentDate", label: "Allotment Date", type: "date" }, { key: "reportingLastDate", label: "Reporting Last Date", type: "date" }] },
      { key: "allotmentResultUrl", label: "Allotment Result URL", type: "url", priority: "essential", placeholder: "https://…/seat-allotment" },
      { key: "seatMatrixUrl", label: "Seat Matrix URL", type: "url", priority: "advanced", placeholder: "https://…/seat-matrix" },
      { key: "acceptanceProcess", label: "Acceptance / Reporting Process", type: "textarea", priority: "essential", placeholder: "How to accept a seat, freeze/float, fee payment" },
    ],
  },

  // ─── ACADEMIC MODULES ──────────────────────────────────────────────────────

  {
    id: "exam-pattern",
    label: "Exam Pattern",
    icon: "📐",
    description: "Exam structure, papers, marking scheme",
    applicableTo: ["recruitment", "exam", "university-admission"],
    appliesToSelection: ["written-exam"], // gate is the WRITTEN PAPER (selectionModel), not entity type — a written-exam university has a paper structure
    selectionOptOut: [
      { value: "merit-based", reason: "No paper → no pattern" },
      { value: "interview-based", reason: "No paper → no pattern" },
      { value: "internal-admission", reason: "No paper → no pattern" },
    ],
    entityOptOut: [
      { value: "board", reason: "Boards use date-sheet + syllabus, not a competitive exam pattern" },
      { value: "university-exam", reason: "Semester exams use date-sheet + syllabus; no competitive exam pattern" },
    ],
    category: "academic",
    level: "exam-identity",
    displayOrder: 10,
    capabilities: {
      supportsAttachments: false, supportsTimeline: false, supportsDownloads: true,
      supportsFAQs: true, supportsSEO: true, supportsAI: true,
      supportsVersionHistory: true, supportsPreview: true, isRepeatable: false,
    },
    fields: [
      { key: "papers", label: "Papers / Stages", type: "repeatable", priority: "essential",
        columns: [{ key: "name", label: "Paper/Stage", type: "text", placeholder: "e.g. Prelims Paper I" }, { key: "subjects", label: "Subjects", type: "text", placeholder: "e.g. Reasoning, Quant" }, { key: "marks", label: "Marks", type: "number" }, { key: "duration", label: "Duration", type: "text", placeholder: "e.g. 60 min" }, { key: "questions", label: "Questions", type: "number" }] },
      { key: "totalMarks", label: "Total Marks (Overall)", type: "number", priority: "essential", placeholder: "e.g. 200" },
      { key: "passingMarks", label: "Passing / Qualifying Marks", type: "text", priority: "advanced", placeholder: "e.g. 40% overall" },
      { key: "negativeMarking", label: "Negative Marking Details", type: "text", priority: "essential", placeholder: "e.g. 0.25 marks deducted per wrong answer" },
      { key: "examMode", label: "Exam Mode", type: "select", priority: "essential",
        options: [{ value: "online", label: "Online (CBT)" }, { value: "offline", label: "Offline" }, { value: "hybrid", label: "Hybrid" }] },
      { key: "sectionWiseTime", label: "Section-wise Time Limit?", type: "boolean", priority: "advanced" },
      { key: "normalization", label: "Normalization Applied?", type: "boolean", priority: "advanced" },
      { key: "patternPdfUrl", label: "Official Pattern PDF", type: "url", priority: "advanced", placeholder: "https://…/exam-pattern.pdf" },
    ],
  },

  {
    id: "syllabus",
    label: "Syllabus",
    icon: "📚",
    description: "Subject-wise syllabus and topic breakdown",
    applicableTo: ["*"],
    category: "academic",
    level: "exam-identity",
    displayOrder: 11,
    capabilities: {
      supportsAttachments: true, supportsTimeline: false, supportsDownloads: true,
      supportsFAQs: true, supportsSEO: true, supportsAI: true,
      supportsVersionHistory: true, supportsPreview: true, isRepeatable: false,
    },
    fields: [
      { key: "syllabusYear", label: "Syllabus Year", type: "text", priority: "essential", placeholder: "e.g. 2025" },
      { key: "syllabusPdfUrl", label: "Official Syllabus PDF", type: "url", priority: "essential", placeholder: "https://…/syllabus.pdf" },
      { key: "subjects", label: "Subjects & Topics", type: "repeatable", priority: "essential",
        columns: [{ key: "subject", label: "Subject", type: "text", placeholder: "e.g. Mathematics" }, { key: "topics", label: "Key Topics", type: "text", placeholder: "Algebra, Geometry, Calculus" }, { key: "weightage", label: "Weightage", type: "text", placeholder: "e.g. 30%" }] },
      { key: "changesFromLastYear", label: "Changes from Last Year", type: "textarea", priority: "advanced", placeholder: "What's new or removed" },
      { key: "preparationStrategy", label: "Preparation Strategy", type: "textarea", priority: "advanced", placeholder: "Subject-wise prep tips" },
    ],
  },

  {
    id: "date-sheet",
    label: "Date Sheet / Schedule",
    icon: "📅",
    description: "Exam timetable / date sheet",
    applicableTo: ["board", "university-exam"],
    // Multi-subject scheduled timetable — boards/universities. Borderline: a
    // multi-paper written exam arguably has one too (flagged in NORMALIZATION_AUDIT).
    entityOptOut: [
      { value: "recruitment", reason: "Jobs use a single exam date, not a subject-wise date sheet" },
      { value: "exam", reason: "Entrance exams use a single exam date; multi-subject schedule is board/university" },
      { value: "university-admission", reason: "Admission has application/counselling dates, not a subject-wise exam date sheet" },
    ],
    category: "academic",
    level: "edition-cycle",
    displayOrder: 12,
    capabilities: {
      supportsAttachments: true, supportsTimeline: true, supportsDownloads: true,
      supportsFAQs: true, supportsSEO: true, supportsAI: false,
      supportsVersionHistory: true, supportsPreview: true, isRepeatable: false,
    },
    fields: [
      { key: "examStartDate", label: "Exam Start Date", type: "date", priority: "essential", required: true },
      { key: "examEndDate", label: "Exam End Date", type: "date", priority: "essential" },
      { key: "dateSheetPdfUrl", label: "Date Sheet PDF URL", type: "url", priority: "essential", placeholder: "https://…/date-sheet.pdf" },
      { key: "schedule", label: "Subject Schedule", type: "schedule-table", priority: "essential", hint: "Add: Date → Subject" },
      { key: "reportingTime", label: "Reporting Time", type: "text", priority: "advanced", placeholder: "e.g. 9:30 AM (30 min before exam)" },
      { key: "centreGuidelines", label: "Exam Centre Guidelines", type: "textarea", priority: "advanced", placeholder: "Dress code, items allowed/prohibited" },
    ],
  },

  {
    id: "revaluation",
    label: "Revaluation / Back Paper",
    icon: "🔁",
    description: "Revaluation, rechecking, and supplementary / back-paper exams for enrolled students",
    applicableTo: ["university-exam"],
    // Enrolled-student post-result stage: rechecking a result or re-sitting a
    // failed paper. Admission lifecycles never revalue — this is exam-only.
    entityOptOut: [
      { value: "recruitment", reason: "Recruitment results are final; no revaluation stage" },
      { value: "exam", reason: "Entrance exams challenge via answer-key objections, not revaluation" },
      { value: "board", reason: "Boards run compartment exams; tracked on the board result, not here" },
      { value: "university-admission", reason: "Admissions have no exam to revalue" },
    ],
    category: "lifecycle",
    level: "edition-cycle",
    displayOrder: 12.5,
    capabilities: {
      supportsAttachments: true, supportsTimeline: true, supportsDownloads: true,
      supportsFAQs: true, supportsSEO: true, supportsAI: false,
      supportsVersionHistory: true, supportsPreview: true, isRepeatable: true,
    },
    fields: [
      { key: "revalType", label: "Type", type: "select", priority: "essential", required: true,
        options: [{ value: "revaluation", label: "Revaluation" }, { value: "rechecking", label: "Rechecking / Retotalling" }, { value: "back-paper", label: "Back Paper / Supplementary" }, { value: "improvement", label: "Improvement Exam" }] },
      { key: "applicationStart", label: "Application Start Date", type: "date", priority: "essential", required: true },
      { key: "applicationEnd", label: "Application Last Date", type: "date", priority: "essential", required: true },
      { key: "applyUrl", label: "Apply / Portal URL", type: "url", priority: "essential", placeholder: "https://…/revaluation" },
      { key: "feePerPaper", label: "Fee per Paper (₹)", type: "number", priority: "essential", placeholder: "e.g. 500" },
      { key: "examDate", label: "Back Paper Exam Date", type: "date", priority: "advanced", placeholder: "For back-paper / supplementary only" },
      { key: "resultDate", label: "Revaluation Result Date", type: "date", priority: "advanced" },
      { key: "instructions", label: "Instructions", type: "textarea", priority: "advanced", placeholder: "Eligibility, how to apply, refund policy" },
    ],
  },

  {
    id: "vacancy-details",
    label: "Vacancy Details",
    icon: "👥",
    description: "Post-wise and category-wise vacancy breakdown",
    applicableTo: ["recruitment"],
    // Post-wise vacancy breakdown is a jobs concept. Universities admit to seats
    // (seat-allotment), entrance exams and boards have no vacancy count.
    entityOptOut: [
      { value: "exam", reason: "Entrance exams have no vacancies (admission, not hiring)" },
      { value: "board", reason: "Boards have no vacancies" },
      { value: "university-admission", reason: "Universities admit to seats (seat-allotment), not vacancies" },
      { value: "university-exam", reason: "Semester exams have no vacancies" },
    ],
    category: "academic",
    level: "edition-cycle",
    displayOrder: 13,
    capabilities: {
      supportsAttachments: true, supportsTimeline: false, supportsDownloads: true,
      supportsFAQs: false, supportsSEO: false, supportsAI: true,
      supportsVersionHistory: true, supportsPreview: true, isRepeatable: false,
    },
    fields: [
      { key: "totalVacancy", label: "Total Vacancy", type: "number", priority: "essential", required: true, placeholder: "e.g. 4500" },
      { key: "postWiseBreakdown", label: "Post-wise Breakdown", type: "repeatable", priority: "essential",
        columns: [{ key: "post", label: "Post Name", type: "text", placeholder: "e.g. PO" }, { key: "total", label: "Total", type: "number" }, { key: "ur", label: "UR", type: "number" }, { key: "obc", label: "OBC", type: "number" }, { key: "sc", label: "SC", type: "number" }, { key: "st", label: "ST", type: "number" }, { key: "ews", label: "EWS", type: "number" }] },
      { key: "stateWiseVacancy", label: "State-wise Vacancy", type: "repeatable", priority: "advanced",
        columns: [{ key: "state", label: "State", type: "text", placeholder: "e.g. UP" }, { key: "count", label: "Vacancies", type: "number" }] },
      { key: "backlogVacancy", label: "Includes Backlog Vacancy?", type: "boolean", priority: "advanced" },
      { key: "vacancyPdfUrl", label: "Vacancy PDF URL", type: "url", priority: "advanced", placeholder: "https://…/vacancy-details.pdf" },
    ],
  },

  {
    id: "eligibility-details",
    label: "Eligibility Details",
    icon: "✅",
    description: "Detailed eligibility criteria and relaxation",
    applicableTo: ["*"],
    category: "academic",
    level: "exam-identity",
    displayOrder: 14,
    capabilities: {
      supportsAttachments: false, supportsTimeline: false, supportsDownloads: false,
      supportsFAQs: true, supportsSEO: true, supportsAI: true,
      supportsVersionHistory: true, supportsPreview: true, isRepeatable: false,
    },
    fields: [
      { key: "minAge", label: "Minimum Age", type: "number", priority: "essential", placeholder: "e.g. 18" },
      { key: "maxAge", label: "Maximum Age", type: "number", priority: "essential", placeholder: "e.g. 30" },
      { key: "ageRelaxation", label: "Age Relaxation", type: "repeatable", priority: "essential",
        columns: [{ key: "category", label: "Category", type: "text", placeholder: "e.g. OBC-NCL" }, { key: "years", label: "Relaxation (years)", type: "number" }] },
      { key: "educationalQualification", label: "Educational Qualification", type: "textarea", priority: "essential", placeholder: "Minimum education required" },
      { key: "experienceRequired", label: "Experience", type: "text", priority: "advanced", placeholder: "e.g. Nil / 2 years" },
      { key: "nationality", label: "Nationality", type: "text", priority: "essential", placeholder: "Indian citizen" },
      { key: "otherConditions", label: "Other Conditions", type: "textarea", priority: "advanced", placeholder: "Any special eligibility conditions" },
    ],
  },

  // ─── RESOURCE MODULES ──────────────────────────────────────────────────────

  // RETIRED (2026-09-10): previous-papers, mock-test, study-material modules removed.
  // Their content moved to the exam_resources LIBRARY (level 3, year-tagged, shared across
  // editions). Editors add these via the Resources tab now; keeping the modules would be two
  // homes for one thing. sample-papers (DB-only row) retired alongside. See NORMALIZATION_AUDIT.
  // NOT retired: document-verification (real merit/interview stage), syllabus (structured).

  // ─── META MODULES ──────────────────────────────────────────────────────────

  {
    id: "important-links",
    label: "Important Links",
    icon: "🔗",
    description: "Official and useful links collection",
    applicableTo: ["*"],
    category: "meta",
    level: "exam-identity",
    displayOrder: 30,
    capabilities: {
      supportsAttachments: false, supportsTimeline: false, supportsDownloads: false,
      supportsFAQs: false, supportsSEO: false, supportsAI: false,
      supportsVersionHistory: false, supportsPreview: false, isRepeatable: false,
    },
    fields: [
      { key: "links", label: "Links", type: "repeatable", priority: "essential",
        columns: [{ key: "label", label: "Label", type: "text", placeholder: "e.g. Official Website" }, { key: "url", label: "URL", type: "url", placeholder: "https://…" }, { key: "isOfficial", label: "Official?", type: "text", placeholder: "Yes/No" }] },
    ],
  },

  {
    id: "downloads",
    label: "Downloads",
    icon: "⬇️",
    description: "Downloadable PDFs, forms, and documents",
    applicableTo: ["*"],
    category: "meta",
    level: "accumulated-library",
    displayOrder: 31,
    capabilities: {
      supportsAttachments: true, supportsTimeline: false, supportsDownloads: true,
      supportsFAQs: false, supportsSEO: false, supportsAI: false,
      supportsVersionHistory: false, supportsPreview: false, isRepeatable: false,
    },
    fields: [
      { key: "files", label: "Downloadable Files", type: "repeatable", priority: "essential",
        columns: [{ key: "label", label: "File Name", type: "text", placeholder: "e.g. Notification PDF" }, { key: "url", label: "URL", type: "url", placeholder: "https://…/file.pdf" }, { key: "fileType", label: "Type", type: "text", placeholder: "PDF/ZIP/DOC" }, { key: "size", label: "Size", type: "text", placeholder: "e.g. 2.4 MB" }] },
    ],
  },

  {
    id: "faqs",
    label: "FAQs",
    icon: "❓",
    description: "Frequently asked questions (JSON-LD schema)",
    applicableTo: ["*"],
    category: "meta",
    level: "exam-identity",
    displayOrder: 32,
    capabilities: {
      supportsAttachments: false, supportsTimeline: false, supportsDownloads: false,
      supportsFAQs: true, supportsSEO: true, supportsAI: true,
      supportsVersionHistory: false, supportsPreview: true, isRepeatable: false,
    },
    fields: [
      { key: "questions", label: "FAQ Items", type: "repeatable", priority: "essential",
        columns: [{ key: "question", label: "Question", type: "text", placeholder: "What is…?" }, { key: "answer", label: "Answer", type: "text", placeholder: "The answer is…" }],
        hint: "These generate FAQ structured data for Google rich snippets" },
    ],
  },

  {
    id: "gallery",
    label: "Gallery",
    icon: "🖼️",
    description: "Image gallery — campus, exam centre, admit card samples",
    applicableTo: ["*"],
    category: "media",
    level: "accumulated-library",
    displayOrder: 40,
    capabilities: {
      supportsAttachments: true, supportsTimeline: false, supportsDownloads: false,
      supportsFAQs: false, supportsSEO: false, supportsAI: false,
      supportsVersionHistory: false, supportsPreview: true, isRepeatable: false,
    },
    fields: [
      { key: "images", label: "Images", type: "repeatable", priority: "essential",
        columns: [{ key: "url", label: "Image URL", type: "url", placeholder: "https://…/image.jpg" }, { key: "alt", label: "Alt Text", type: "text", placeholder: "Description" }, { key: "caption", label: "Caption", type: "text", placeholder: "Optional caption" }] },
    ],
  },

  {
    id: "videos",
    label: "Videos",
    icon: "🎬",
    description: "Video resources — tutorials, announcements, guides",
    applicableTo: ["*"],
    category: "media",
    level: "accumulated-library",
    displayOrder: 41,
    capabilities: {
      supportsAttachments: false, supportsTimeline: false, supportsDownloads: false,
      supportsFAQs: false, supportsSEO: false, supportsAI: false,
      supportsVersionHistory: false, supportsPreview: true, isRepeatable: false,
    },
    fields: [
      { key: "videos", label: "Videos", type: "repeatable", priority: "essential",
        columns: [{ key: "title", label: "Title", type: "text", placeholder: "Video title" }, { key: "url", label: "YouTube/URL", type: "url", placeholder: "https://youtube.com/…" }, { key: "duration", label: "Duration", type: "text", placeholder: "10:30" }] },
    ],
  },
];

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// REGISTRY QUERY HELPERS
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

/** Get a module definition by ID */
export function getModule(id: string): ModuleDefinition | undefined {
  return MODULE_REGISTRY.find((m) => m.id === id);
}

/**
 * Get all modules structurally applicable to an entity type and (optionally)
 * a selection model. This is THE single authority for applicability.
 *
 * Two axes, both must pass:
 *   Axis 1 (entityType):     module.applicableTo includes "*" or the entityType
 *   Axis 2 (selectionModel): module.appliesToSelection is omitted (→ all models)
 *                            or includes the given selectionModel
 *
 * BACKWARD COMPATIBLE: when `selectionModel` is omitted, Axis 2 is not applied
 * at all, so the result is identical to the pre-selection-model behaviour.
 */
export function getModulesForEntityType(
  entityType: string,
  selectionModel?: SelectionModel,
): ModuleDefinition[] {
  return MODULE_REGISTRY
    .filter((m) => m.applicableTo.includes("*") || m.applicableTo.includes(entityType))
    .filter((m) =>
      !selectionModel                    // omitted arg → no selection filtering
      || !m.appliesToSelection           // omitted field → applies to all models
      || m.appliesToSelection.includes(selectionModel)
    )
    .sort((a, b) => a.displayOrder - b.displayOrder);
}

/** Get modules grouped by category for an entity type (+ optional selection model). */
export function getModulesGrouped(
  entityType: string,
  selectionModel?: SelectionModel,
): Record<string, ModuleDefinition[]> {
  const modules = getModulesForEntityType(entityType, selectionModel);
  const grouped: Record<string, ModuleDefinition[]> = {};
  for (const m of modules) {
    if (!grouped[m.category]) grouped[m.category] = [];
    grouped[m.category].push(m);
  }
  return grouped;
}

/**
 * STRUCTURAL applicability check — "can this module exist for this record?"
 * This is separate from hasData ("is it filled in?"). Never use hasData as a
 * proxy for applicability: a non-applicable module must not exist at all (no
 * CMS tab, no frontend section/route/sitemap entry), whereas an applicable-but-
 * empty module is a legitimate add-content state.
 */
export function isModuleApplicable(
  moduleId: string,
  entityType: string,
  selectionModel?: SelectionModel,
): boolean {
  return getModulesForEntityType(entityType, selectionModel).some((m) => m.id === moduleId);
}

/**
 * Does the TS registry actually define an applicability rule for this slug?
 *
 * The `module_registry` DB table and this MODULE_REGISTRY config use different
 * slug vocabularies (resolved in R2.2 step a). A DB slug with no MODULE_REGISTRY
 * entry has NO rule here — `isModuleApplicable` would answer false simply
 * because it cannot find the module, which is NOT the same as a real "does not
 * apply". The ModulePanel uses this to show such a section but FLAG it, instead
 * of silently hiding (or silently failing open) on an unknown slug.
 */
export function hasApplicabilityRule(moduleId: string): boolean {
  return MODULE_REGISTRY.some((m) => m.id === moduleId);
}

/**
 * Is this module's rule ALLOWED to hide the section yet? True for the established
 * rules (enforceHiding unset) and false for the R2.2 (a) rules the owner has not
 * yet approved for hiding. A module with no rule at all is not enforced either.
 */
export function isHidingEnforced(moduleId: string): boolean {
  const m = MODULE_REGISTRY.find((x) => x.id === moduleId);
  return !!m && m.enforceHiding !== false;
}

/**
 * THE STORED-DATA GUARD — "a section with stored data is never hidden by
 * applicability." Pure, so the CMS panel and the R2.2 (a) report both read ONE
 * answer. A section is hideable ONLY when it has a rule, that rule is enforced,
 * it is NOT applicable to the (entity type, selection model), AND it holds no
 * stored content for THIS record. The moment there is stored data it is never
 * hideable — an editor can always reach and edit content that exists.
 */
export function isSectionHideable(
  moduleId: string,
  entityType: string,
  selectionModel: SelectionModel | undefined,
  hasStoredData: boolean,
): boolean {
  if (hasStoredData) return false;                       // the guard: data wins
  if (!isHidingEnforced(moduleId)) return false;         // rule not switched on
  return !isModuleApplicable(moduleId, entityType, selectionModel);
}

/** Get the entity type profile */
export function getEntityProfile(entityType: string): EntityTypeProfile | undefined {
  return ENTITY_TYPE_PROFILES[entityType];
}

/** Get fields for a module, filtered by entity type context */
export function getModuleFields(moduleId: string, entityType: string): FieldDef[] {
  const module = getModule(moduleId);
  if (!module) return [];
  return module.fields.filter(
    (f) => !f.contextFilter || f.contextFilter.length === 0 || f.contextFilter.includes(entityType)
  );
}

/** Get essential fields only (for progressive disclosure) */
export function getEssentialFields(moduleId: string, entityType: string): FieldDef[] {
  return getModuleFields(moduleId, entityType).filter((f) => f.priority === "essential");
}

/** Get advanced fields only */
export function getAdvancedFields(moduleId: string, entityType: string): FieldDef[] {
  return getModuleFields(moduleId, entityType).filter((f) => f.priority === "advanced");
}

/** Check if a module is required for an entity type */
export function isModuleRequired(moduleId: string, entityType: string): boolean {
  const profile = getEntityProfile(entityType);
  return profile?.requiredModules.includes(moduleId) ?? false;
}

/** Check if a module is a default for an entity type */
export function isModuleDefault(moduleId: string, entityType: string): boolean {
  const profile = getEntityProfile(entityType);
  return profile?.defaultModules.includes(moduleId) ?? false;
}

/** Category labels for UI grouping */
export const MODULE_CATEGORY_LABELS: Record<string, { label: string; description: string }> = {
  lifecycle: { label: "Exam Lifecycle", description: "Notification → Application → Admit Card → Exam → Result" },
  academic: { label: "Academic & Eligibility", description: "Syllabus, pattern, vacancy, eligibility details" },
  resource: { label: "Resources", description: "Previous papers, mock tests, study material" },
  media: { label: "Media & Links", description: "Downloads, links, gallery, videos" },
  meta: { label: "Meta", description: "FAQs, downloads, important links" },
};
