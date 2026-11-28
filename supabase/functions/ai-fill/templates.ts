// templates.ts — server-side extraction templates for the ai-fill function
// (S2.3). The browser sends { template, sourceText } — NEVER a prompt — so a
// caller who passes the permission check can no longer use this endpoint as a
// general model proxy, and the extraction contract cannot drift per-client.
//
// The one template today: NOTICE_EXTRACT_V1 — "update from a notice". It
// implements the S2.1 options-aware contract SERVER-SIDE: the allowed dropdown
// vocabulary (categories by pillar, regions, entity types, selection models) is
// read from the database at call time and embedded in the prompt, and the raw
// model answer is validated against the same lists before anything is returned.
//
// The response schema gives EVERY field { value, confidence 0–1, sourceQuote }.
// When source text is supplied, every factual field/date/link must have a verbatim
// quote or it is dropped before the browser sees it.
// A field whose value is not an allowed option, or whose confidence is below
// the floor, is emptied and reported in `issues` — never silently applied.
// Date rows use the S2.2 two-vocabulary contract: `type` is the VIEW's
// vocabulary (exam_derived_status), `kind` is the fine-grained event, and
// unknown labels are KEPT as custom rows — the prompt says so explicitly, and
// the validator enforces the type list.
//
// Mirrors of platform constants — keep in sync (guarded by
// src/lib/ai/noticeTemplateParity.test.ts, which reads this file):
//   ENTITY_TYPES          ← src/config/moduleRegistry.ts ALL_ENTITY_TYPES
//   PILLAR_ENTITY_TYPE    ← moduleRegistry entityTypeForPillar
//   SELECTION_MODELS      ← src/types/selection.ts ALL_SELECTION_MODELS
//   DATE_TYPES            ← src/lib/dates/normalizeLabel.ts (VIEW vocabulary)
//   OPTION_CONFIDENCE_FLOOR ← src/lib/ai/extractionContract.ts

export const TEMPLATES = ["NOTICE_EXTRACT_V1"] as const;
export type TemplateName = (typeof TEMPLATES)[number];

const OPTION_CONFIDENCE_FLOOR = 0.7;

const ENTITY_TYPES = ["exam", "board", "university-admission", "recruitment", "university-exam"];
const PILLAR_ENTITY_TYPE: Record<string, string | null> = {
  "government-exam": "recruitment",
  "govt-vacancy": "recruitment",
  "sarkari-naukri": "recruitment",
  "board-exam": "board",
  "board-university": "board",
  "university-exam": "university-exam",
  "university-admission": "university-admission",
  "entrance-exam": null, // the only pillar with a genuine choice
};
const ENTRANCE_EXAM_CHOICES = ["exam", "university-admission"];
const SELECTION_MODELS = ["written-exam", "merit-based", "interview-based", "internal-admission"];
/** The exam_derived_status VIEW's vocabulary — types OUTSIDE this list are
 *  rejected (the model must use `other` for anything finer; `kind` carries it). */
const DATE_TYPES = [
  "application_start", "application_end", "notification", "admit_card", "answer_key",
  "result", "merit_list", "counselling", "exam_written", "exam_practical", "exam_physical",
  "exam_city_intimation", "interview", "walkin", "cutoff", "other",
];
const DATE_KINDS = [
  "registration_start", "registration_end", "fee_last_date", "print_last_date",
  "correction_window", "notification", "extension", "rank_release", "merit_list",
  "choice_filling", "allotment", "document_verification", "admission", "institute_lock",
  "session_start", "counselling", "cutoff", "admit_card", "answer_key", "result",
  "exam_written", "exam_practical", "exam_physical", "exam_city_intimation",
  "interview", "walkin", "other",
];

export interface AllowedOptionsServer {
  categories: { slug: string; name: string }[];
  regions: { slug: string; label: string }[];
  entityTypes: string[];
  selectionModels: string[];
}

/** Read the live option vocabulary. Called per template request with the
 *  function's own admin client — the browser never sends (or sees) this list. */
export async function loadOptions(admin: { from: (t: string) => any }, pillar?: string): Promise<AllowedOptionsServer> {
  let catQ = admin.from("categories").select("slug,name").eq("is_active", true).order("order_index");
  if (pillar) catQ = catQ.eq("pillar", pillar);
  const [{ data: cats }, { data: regs }] = await Promise.all([
    catQ,
    admin.from("regions").select("slug,label").order("label"),
  ]);
  const fixed = pillar ? PILLAR_ENTITY_TYPE[pillar] ?? "exam" : null;
  return {
    categories: (cats ?? []) as AllowedOptionsServer["categories"],
    regions: (regs ?? []) as AllowedOptionsServer["regions"],
    entityTypes: fixed ? [fixed] : pillar === "entrance-exam" ? [...ENTRANCE_EXAM_CHOICES] : [...ENTITY_TYPES],
    selectionModels: [...SELECTION_MODELS],
  };
}

/** The extraction prompt. sourceText arrives WHOLE — no 5,000/3,500 slicing;
 *  the function's own cap guards runaway input. */
export function buildPrompt(template: TemplateName, sourceText: string, opts: AllowedOptionsServer): string {
  if (template !== "NOTICE_EXTRACT_V1") throw new Error(`unknown template ${template}`);
  const cats = opts.categories.map((c) => `"${c.slug}" (${c.name})`).join(", ") || "(none)";
  const regs = opts.regions.map((r) => `"${r.slug}"`).join(", ");
  return `You are extracting structured data from ONE official Indian exam/admission notice. Use ONLY the text between the markers. Copy date text EXACTLY as written (the platform parses Indian and Hindi formats itself — do NOT reformat).

ALLOWED OPTIONS (read from the CMS database right now — choose ONLY from these):
- categorySlug: ${cats}
- region: ${regs}
- entityType: ${opts.entityTypes.map((t) => `"${t}"`).join(", ")}
- selectionModel: ${opts.selectionModels.map((m) => `"${m}"`).join(", ")}
If the right value is NOT in a list, set the value to "" and put the closest new name in "suggestedNewOption" — NEVER invent a slug.

Return ONLY one valid JSON object, exactly this shape:
{
  "fields": {
    "name":            { "value": "official exam/admission name incl. year", "confidence": 0-1, "sourceQuote": "verbatim words from the notice" },
    "shortName":       { "value": "abbreviation", "confidence": 0-1, "sourceQuote": "..." },
    "categorySlug":    { "value": "one of the allowed categories", "confidence": 0-1, "sourceQuote": "...", "suggestedNewOption": "" },
    "region":          { "value": "one of the allowed regions", "confidence": 0-1, "sourceQuote": "..." },
    "entityType":      { "value": "one of the allowed entity types", "confidence": 0-1, "sourceQuote": "...", "reason": "one plain line: WHY (e.g. 'state counselling admission, not a national entrance test')" },
    "selectionModel":  { "value": "one of the allowed selection models", "confidence": 0-1, "sourceQuote": "...", "reason": "one plain line: WHY (e.g. 'no written test; admission by state merit rank')" },
    "conductingBody":  { "value": "...", "confidence": 0-1, "sourceQuote": "..." },
    "officialWebsite": { "value": "URL exactly as printed", "confidence": 0-1, "sourceQuote": "..." },
    "eligibility":     { "value": "conditions as printed, incl. rank ranges and any 'not yet allotted'-type conditions", "confidence": 0-1, "sourceQuote": "..." },
    "fee":             { "value": "fee amounts with labels (application vs counselling/choice fee — keep them distinct)", "confidence": 0-1, "sourceQuote": "..." },
    "warnings":        { "value": "rules an applicant can breach (e.g. admission invalid without the institute lock)", "confidence": 0-1, "sourceQuote": "..." },
    "contacts":        { "value": "emails/phones as printed", "confidence": 0-1, "sourceQuote": "..." },
    "noticeReference": { "value": "the notice's own reference no. and date if printed", "confidence": 0-1, "sourceQuote": "..." }
  },
  "dates": [
    {
      "label": "event name as written (Hindi ok)",
      "dateText": "date/range EXACTLY as written: 05.10.2026; 05.10.2026 से 07.10.2026; 5 अक्टूबर 2026; include times like सायं 06:00 बजे or (अपराह्न)",
      "type": "one of: ${DATE_TYPES.join(", ")}",
      "kind": "one of: ${DATE_KINDS.join(", ")}",
      "phase": "e.g. Phase-3, or empty",
      "rank_batch": "e.g. 1–1,52,202, or empty",
      "audience": "candidate | institute | empty",
      "confidence": 0-1,
      "sourceQuote": "verbatim line(s) the date came from"
    }
  ],
  "references": [
    {
      "label": "the EARLIER notice being referred to, as written (e.g. the counselling notice dated 07.08.2026)",
      "dateText": "its date exactly as written",
      "confidence": 0-1,
      "sourceQuote": "the verbatim referring line"
    }
  ],
  "vacancy": { "total": "posts total ONLY if the notice PRINTS it, integer, else null", "sourceQuote": "verbatim line", "posts": [ { "name": "post name as printed", "count": "integer, else null" } ] },
  "important_links": [ { "label": "link text as printed", "url": "the address EXACTLY as printed — ONLY if it really appears; NEVER invent one", "kind": "one of: official, apply, notification, short_notice, result, admit_card, answer_key, other" } ],
  "notes": [ { "text": "exam-stage line with NO absolute date", "sourceQuote": "verbatim line" } ]
}

DATE RULES (two-vocabulary contract — the site computes status from "type"):
- "type" is COARSE and fixed: registration opening → application_start; closing → application_end; choice filling / seat allotment / document verification / admission / institute lock → counselling; rank or merit list → merit_list; cut-off → cutoff (NOT result); fee/print/correction/session dates → other; exam-day rows → exam_written; admit_card / answer_key / result / notification keep their own type. Anything the list cannot express → "other".
- "kind" is the FINE-GRAINED event; put the specific name there (choice_filling, allotment, institute_lock, fee_last_date, …). Never invent a new "type".
- registration_start / registration_end are for SUBMITTING A NEW APPLICATION OR REGISTRATION FORM ONLY. Choice filling, institution choice, विकल्प भरना / विकल्प चयन, choice-locking payments, and ANY dated event that sits inside a counselling round or phase use the counselling kinds (choice_filling, allotment, document_verification, admission, institute_lock, …) — NEVER registration_*.
- One event = ONE row. A counselling window ("X to Y", an open date with a closing date) is one row: date = the start, end_date = the end, with start_time / end_time when clock times are printed and time_text when only a day-part word is printed. Do not split such a window into a start row and an end/deadline row.
- A deadline that CLOSES a counselling window already listed is that row's end_date / end_time — not a separate row. A deadline for a different event is its own row.
- EXCEPTION — the APPLICATION/REGISTRATION window is TWO rows, never merged: registration_start (opening date, type application_start) AND registration_end (last date / deadline, type application_end, carrying end_time when a clock is printed). The status view reads the closing deadline from its OWN application_end row; collapsing it into one row loses the deadline and the record never shows "registration closed".
- Carry the phase / round label ("Phase 3", "Round 2") in "phase" on EVERY row that belongs to it, even when the text names it once for the section.
- Every date in the notice gets a row — INCLUDE events you have no vocabulary for: use type "other", kind "other", and KEEP the label as written. Dropping a date is the worst failure.
- A date the notice only REFERS TO as background ("पूर्व प्रकाशित विज्ञप्ति दिनांक 07.08.2026", "vide notice No. … dated …") is NOT an event of THIS notice: put it in "references" (a document reference), NEVER in "dates", never as a "Notification Release" row.
- An extension of an earlier deadline: kind "extension", keep its label, one row.

VACANCY / LINKS / NOTES RULES (all three OPTIONAL — omit or send [] when the notice has none):
- vacancy.total: ONLY a total the notice PRINTS; NEVER add the posts up. vacancy.posts: the breakdown ONLY when the notice lists individual posts; copy every name/count, invent nothing.
- important_links: return a link ONLY when its address literally appears in the text; a label with no address is omitted, and an invented URL is a serious failure. Copy the URL exactly as printed.
- notes: an exam-stage line with NO absolute date ("Exam Date: To be notified", "Admit Card: 4 Days Before Exam") belongs here, NEVER in "dates".

SOURCE HYGIENE (aggregator pages are the expected input):
- IGNORE page CHROME — nav menus, "Trending Now", "Related Posts", comment forms, "Download App"/"Follow us", footer. Extract ONLY notice facts.
- Every field is a FACT with a short verbatim "sourceQuote"; never reproduce the page's prose.

NON-CONTENT: distribution lists ("प्रतिलिपि … District Magistrate / banks / DIET …"), salutations and letterhead are ADDRESSING metadata — never extract them into any field.

NOTICE TEXT:
<<<
${sourceText}
>>>`;
}

export interface Issue {
  field: string;
  /**
   * v10 adds "low_yield": the answer parsed and validated but carried far fewer
   * date rows than the notice states events (see isLowYield). Consumers must
   * tolerate a reason they do not know; the CMS drawer displays this one as its
   * own line (src/components/entrance-exams/noticeReview.ts).
   */
  reason: "low_confidence" | "not_an_option" | "bad_shape" | "no_value" | "low_yield";
  detail: string;
}

const clamp01 = (v: unknown): number => (typeof v === "number" && isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);
const normalizeQuote = (v: string) => v.replace(/\s+/g, " ").trim();
function quoteInSource(quote: string, source: string): boolean {
  const q = normalizeQuote(quote);
  const text = normalizeQuote(source);
  if (!q) return false;
  const segments = q.split(/\.{3,}|…+/).map(normalizeQuote).filter((part) => part.replace(/\s/g, "").length >= 12);
  if (segments.length === 0) return text.includes(q);
  let cursor = 0;
  for (const segment of segments) {
    const found = text.indexOf(segment, cursor);
    if (found < 0) return false;
    cursor = found + segment.length;
  }
  return true;
}

/**
 * Validate the model's raw answer BEFORE the browser sees it. Returns the
 * cleaned payload with per-field issues — a bad field is emptied, never
 * silently kept. Throws only when the answer is not JSON at all (the handler
 * turns that into a plain-words error the editor can act on).
 */
export function validateAnswer(parsed: unknown, opts: AllowedOptionsServer, sourceText?: string): { content: unknown; issues: Issue[] } {
  const issues: Issue[] = [];
  if (!parsed || typeof parsed !== "object") throw new Error("model answer was not a JSON object");
  const root = parsed as Record<string, unknown>;
  const fields = (root.fields && typeof root.fields === "object") ? { ...(root.fields as Record<string, any>) } : {};
  if (!root.fields) issues.push({ field: "fields", reason: "bad_shape", detail: "the answer has no \"fields\" object" });

  const optionLists: Record<string, string[]> = {
    categorySlug: opts.categories.map((c) => c.slug),
    region: opts.regions.map((r) => r.slug),
    entityType: opts.entityTypes,
    selectionModel: opts.selectionModels,
  };
  for (const [name, list] of Object.entries(optionLists)) {
    const f = fields[name];
    if (!f) continue;
    const v = typeof f.value === "string" ? f.value.trim() : "";
    f.confidence = clamp01(f.confidence);
    f.sourceQuote = typeof f.sourceQuote === "string" ? f.sourceQuote : "";
    if (sourceText && !quoteInSource(f.sourceQuote, sourceText)) {
      f.value = "";
      issues.push({ field: name, reason: "bad_shape", detail: "source quote is not verbatim in the notice — fact dropped" });
      continue;
    }
    if (!v) { f.value = ""; issues.push({ field: name, reason: "no_value", detail: "the notice did not state this" }); continue; }
    const match = list.find((o) => o.toLowerCase() === v.toLowerCase());
    if (!match || f.confidence < OPTION_CONFIDENCE_FLOOR) {
      if (!match) issues.push({ field: name, reason: "not_an_option", detail: `"${v}" is not in the CMS list` });
      else issues.push({ field: name, reason: "low_confidence", detail: `confidence ${f.confidence} is below ${OPTION_CONFIDENCE_FLOOR}` });
      f.value = ""; // empty + flagged — exactly the S2.1 rule, enforced here too
    } else {
      f.value = match;
    }
    fields[name] = f;
  }
  for (const [name, f] of Object.entries(fields) as [string, any][]) {
    if (optionLists[name]) continue;
    if (!f || typeof f !== "object" || typeof f.value !== "string") {
      issues.push({ field: name, reason: "bad_shape", detail: "missing {value, confidence, sourceQuote}" });
      continue;
    }
    f.confidence = clamp01(f.confidence);
    f.sourceQuote = typeof f.sourceQuote === "string" ? f.sourceQuote : "";
    if (sourceText && !quoteInSource(f.sourceQuote, sourceText)) {
      f.value = "";
      issues.push({ field: name, reason: "bad_shape", detail: "source quote is not verbatim in the notice — fact dropped" });
    }
    fields[name] = f;
  }

  const rawDates = Array.isArray(root.dates) ? root.dates : [];
  if (!Array.isArray(root.dates)) issues.push({ field: "dates", reason: "bad_shape", detail: "the answer has no \"dates\" array" });
  const dates = rawDates.map((d: any, i: number) => {
    const row = {
      label: typeof d?.label === "string" ? d.label.trim() : "",
      dateText: typeof d?.dateText === "string" ? d.dateText.trim() : "",
      type: typeof d?.type === "string" && DATE_TYPES.includes(d.type) ? d.type : "other",
      kind: typeof d?.kind === "string" && DATE_KINDS.includes(d.kind) ? d.kind : "other",
      phase: typeof d?.phase === "string" ? d.phase.trim() : "",
      rank_batch: typeof d?.rank_batch === "string" ? d.rank_batch.trim() : "",
      audience: ["candidate", "institute"].includes(d?.audience) ? d.audience : "",
      confidence: clamp01(d?.confidence),
      sourceQuote: typeof d?.sourceQuote === "string" ? d.sourceQuote : "",
    };
    if (typeof d?.type === "string" && d.type && !DATE_TYPES.includes(d.type)) {
      issues.push({ field: `dates[${i}]`, reason: "not_an_option", detail: `type "${d.type}" is outside the status vocabulary — kept as "other" (kind preserved its meaning)` });
    }
    if (!row.label || !row.dateText) issues.push({ field: `dates[${i}]`, reason: "bad_shape", detail: "row missing label or dateText — dropped" });
    if (sourceText && !quoteInSource(row.sourceQuote, sourceText)) {
      issues.push({ field: `dates[${i}]`, reason: "bad_shape", detail: "source quote is not verbatim in the notice — date dropped" });
      return null;
    }
    return row;
  }).filter((r: any): r is NonNullable<typeof r> => !!r && !!r.label && !!r.dateText);

  // S2.6: referenced earlier notices — document references, kept OUT of the
  // date timeline by design. Absent/invalid is fine (empty array).
  const rawRefs = Array.isArray(root.references) ? root.references : [];
  const references = rawRefs.map((r: any) => ({
    label: typeof r?.label === "string" ? r.label.trim() : "",
    dateText: typeof r?.dateText === "string" ? r.dateText.trim() : "",
    confidence: clamp01(r?.confidence),
    sourceQuote: typeof r?.sourceQuote === "string" ? r.sourceQuote : "",
  })).filter((r: any) => r.label && (r.dateText || r.sourceQuote) && (!sourceText || quoteInSource(r.sourceQuote, sourceText)));

  // ── S2.14b — OPTIONAL new fields, tolerant. Included ONLY when present so a
  // pre-v8-shaped answer is byte-identical to before. This is SHAPE validation:
  // a malformed value is dropped, never throws. URL attestation against the
  // actual source text (and HTML anchors) happens CLIENT-side in
  // postProcessExtraction — validateAnswer has no sourceText — so here we only
  // restrict the kind vocabulary and drop empty rows / dangerous schemes.
  const BAD_URL_SCHEME = /^\s*(javascript|data|vbscript|mailto|tel):/i;
  const LINK_KINDS = ["official", "apply", "notification", "short_notice", "result", "admit_card", "answer_key", "other"];
  const toIntOrNull = (v: unknown): number | null => {
    if (typeof v === "number" && isFinite(v)) return Math.trunc(v);
    if (typeof v === "string") { const d = v.replace(/[^\d]/g, ""); if (!d) return null; const n = parseInt(d, 10); return isFinite(n) ? n : null; }
    return null;
  };

  // vacancy: { total, posts[] } OR a bare number/string. Never invents a number.
  let vacancy: { total: number | null; posts: { name: string; count: number | null }[]; sourceQuote?: string } | undefined;
  if (root.vacancy != null) {
    if (typeof root.vacancy === "number" || typeof root.vacancy === "string") {
      const total = toIntOrNull(root.vacancy);
      if (total != null) vacancy = { total, posts: [] };
    } else if (typeof root.vacancy === "object") {
      const o = root.vacancy as Record<string, any>;
      const total = toIntOrNull(o.total ?? o.count ?? o.value);
      const postsRaw = Array.isArray(o.posts) ? o.posts : [];
      const posts = postsRaw
        .map((p: any): { name: string; count: number | null } => (p && typeof p === "object")
          ? { name: String(p.name ?? p.post ?? "").trim(), count: toIntOrNull(p.count ?? p.vacancy ?? p.posts) }
          : { name: String(p).trim(), count: null })
        .filter((p: any) => p.name !== "");
      const quote = typeof o.sourceQuote === "string" && o.sourceQuote.trim() ? o.sourceQuote.trim() : "";
      if (total != null || posts.length) vacancy = { total, posts, ...(quote ? { sourceQuote: quote } : {}) };
    }
  }
  if (sourceText && vacancy && !quoteInSource(vacancy.sourceQuote ?? "", sourceText)) vacancy = undefined;

  // important_links[]: {label, url, kind}. Empty label/url and bad schemes dropped.
  const importantLinks: { label: string; url: string; kind: string; sourceQuote?: string }[] = [];
  if (Array.isArray(root.important_links)) {
    for (const item of root.important_links as any[]) {
      if (!item || typeof item !== "object") continue;
      const label = String(item.label ?? item.name ?? "").trim();
      const url = String(item.url ?? "").trim();
      if (!label || !url || BAD_URL_SCHEME.test(url)) continue;
      if (sourceText && !normalizeQuote(sourceText).includes(normalizeQuote(url))) continue;
      const kindRaw = String(item.kind ?? "").trim().toLowerCase();
      importantLinks.push({ label, url, kind: LINK_KINDS.includes(kindRaw) ? kindRaw : "other", ...(sourceText ? { sourceQuote: url } : {}) });
    }
  }

  // notes[]: relative / to-be-notified lines as text (+ optional quote). NEVER dates.
  const notes: { text: string; sourceQuote?: string }[] = [];
  if (Array.isArray(root.notes)) {
    for (const n of root.notes as any[]) {
      if (typeof n === "string") { const text = n.trim(); if (text && !sourceText) notes.push({ text }); continue; }
      if (n && typeof n === "object") {
        const text = String(n.text ?? n.note ?? n.label ?? "").trim();
        if (!text) continue;
        const sourceQuote = typeof n.sourceQuote === "string" && n.sourceQuote.trim() ? n.sourceQuote.trim() : "";
        if (sourceText && !quoteInSource(sourceQuote, sourceText)) continue;
        notes.push({ text, ...(sourceQuote ? { sourceQuote } : {}) });
      }
    }
  }

  return {
    content: {
      fields, dates, references,
      ...(vacancy ? { vacancy } : {}),
      ...(importantLinks.length ? { important_links: importantLinks } : {}),
      ...(notes.length ? { notes } : {}),
    },
    issues,
  };
}

// ── v10 — the low-yield transport gate ───────────────────────────────────────
// Design: docs/design/ai-fill-low-yield-fallback.md. A provider can answer with
// VALID JSON that passes validateAnswer's SHAPE check and still be materially
// thin (the 14 Oct UP D.El.Ed runs returned 200 with 2, 4 and 3 of the expected
// kinds missing), and because nothing failed the next provider was never tried.
// These helpers are COUNTS only — they never judge whether a date is correct, so
// a legitimately short notice cannot be punished for being short.

/** Devanagari digits folded to ASCII so pure-Hindi notices are counted too. */
const DEV_DIGITS = "०१२३४५६७८९";
const foldDevDigits = (s: string): string =>
  s.replace(/[०-९]/g, (c) => String(DEV_DIGITS.indexOf(c)));

/** Month spellings -> month number. Hindi carries both the -म्बर and -ंबर
 *  spellings (and the -क्त-/-क्ट्- variants of October) because notices print
 *  both; English is matched in full and as a 3-letter abbreviation. */
const MONTH_NUMBERS: Record<string, number> = {
  january: 1, febuary: 2, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7,
  august: 8, september: 9, october: 10, november: 11, december: 12,
  jan: 1, feb: 2, mar: 3, apr: 4, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
  "जनवरी": 1, "फरवरी": 2, "मार्च": 3, "अप्रैल": 4, "मई": 5, "जून": 6, "जुलाई": 7, "अगस्त": 8,
  "सितम्बर": 9, "सितंबर": 9, "अक्तूबर": 10, "अक्टूबर": 10, "अक्टोबर": 10,
  "नवम्बर": 11, "नवंबर": 11, "दिसम्बर": 12, "दिसंबर": 12,
};
const MONTH_ALTERNATIVES = Object.keys(MONTH_NUMBERS)
  // longest first, so "september" can never be matched as "sep".
  .sort((a, b) => b.length - a.length)
  .map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
  .join("|");

const pad2 = (n: number): string => String(n).padStart(2, "0");
const normYear = (y: number): number => (y < 100 ? 2000 + y : y);

/**
 * How many DISTINCT calendar days the notice text mentions — the yardstick the
 * yield gate measures an answer against. Deliberately an UPPER bound: a notice
 * can name days that are not events of this notice (an earlier advertisement's
 * date belongs in "references"), which is why the threshold is a fraction.
 * Recognised: dd.mm.yyyy, dd/mm/yyyy, dd.mm.yy, yyyy-mm-dd, and
 * "D <month name> <year>" in English (full or abbreviated) and Hindi — Devanagari
 * digits folded first. Bare years ("2026-27"), roll numbers and amounts are not
 * dates and are ignored; a repeated day counts once.
 */
export function countDistinctDates(sourceText: string): number {
  const text = foldDevDigits(sourceText);
  const days = new Set<string>();
  const add = (d: number, m: number, y: number): void => {
    if (m < 1 || m > 12 || d < 1 || d > 31) return;
    days.add(`${normYear(y)}-${pad2(m)}-${pad2(d)}`);
  };
  // Numeric, Indian day-first printing: 05.10.2026, 5/10/26, 07.10.2026.
  for (const mt of text.matchAll(/\b(\d{1,2})[.\/-](\d{1,2})[.\/-](\d{2,4})\b/g)) {
    add(Number(mt[1]), Number(mt[2]), Number(mt[3]));
  }
  // ISO: 2026-10-05.
  for (const mt of text.matchAll(/\b(\d{4})[.\/-](\d{1,2})[.\/-](\d{1,2})\b/g)) {
    add(Number(mt[3]), Number(mt[2]), Number(mt[1]));
  }
  // Named month, day first: "05 October 2026", "14 Oct 2026", "08 अक्टूबर 2026".
  const named = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(${MONTH_ALTERNATIVES})\\s+(\\d{2,4})\\b`, "gi");
  for (const mt of text.matchAll(named)) {
    const month = MONTH_NUMBERS[String(mt[2]).toLowerCase()];
    if (month) add(Number(mt[1]), month, Number(mt[3]));
  }
  return days.size;
}

/**
 * The gate, exactly as designed:
 *   T1  M >= 3 and N == 0            a dated notice produced no timeline at all
 *   T2  M >= 6 and N <= floor(M / 3) a date-rich notice covered under a third of its days
 *   otherwise                        accepted — behaviour unchanged
 * M <= 2 NEVER triggers at any N, so a genuinely short notice is safe; M of 3-5
 * only triggers at N == 0.
 */
export function isLowYield(distinctDates: number, rowsReturned: number): boolean {
  if (distinctDates >= 3 && rowsReturned === 0) return true;
  if (distinctDates >= 6 && rowsReturned <= Math.floor(distinctDates / 3)) return true;
  return false;
}

/** The ai_request_logs marker — one greppable format, used for BOTH the refused
 *  attempt (status error) and the accepted best answer (status success). */
export function lowYieldLog(rowsReturned: number, distinctDates: number): string {
  return `low_yield: got ${rowsReturned} of ~${distinctDates}`;
}

/** The editor-facing issue text (goes in issues[], never in an HTTP error). */
export function lowYieldDetail(rowsReturned: number, distinctDates: number): string {
  return `only ${rowsReturned} of ~${distinctDates} dated events in the notice came back - some events were dropped; check the timeline before saving`;
}

// ── S2.16 — the JSON-mode 400 fallback ───────────────────────────────────────
// groq/openai/gpt-oss-120b sometimes answers a `response_format: json_object`
// request with HTTP 400 code `json_validate_failed` and an EMPTY
// `failed_generation` (ai_request_logs 2026-10-15 13:27:34). The model produced
// nothing under the constraint; the same prompt without it usually produces text
// the platform can still read. ONE retry, same provider, same temperature, same
// cap — and a tolerant extraction, because without JSON mode the answer may be
// fenced or prose-wrapped.

/** The explicit last line added to the prompt for the retry attempt ONLY. */
export const JSON_ONLY_REMINDER = "Return ONLY the JSON object, no prose, no code fences.";

/**
 * Is this the failure the retry is for? ALL three conditions must hold, so no
 * other status gets this treatment:
 *  - the provider is OpenAI-compatible (the Gemini adapter uses responseMimeType
 *    and has its own error shape — it is deliberately excluded);
 *  - HTTP 400 exactly;
 *  - the body names the JSON-mode failure by CODE or by message — never the
 *    status alone, because a 400 for a bad key, a filtered prompt or an oversize
 *    request must NOT be retried behind a JSON question.
 */
export function isJsonValidateFailed(
  status: number | undefined,
  body: string,
  kind: "gemini" | "openai-compatible",
): boolean {
  if (kind !== "openai-compatible") return false;
  if (status !== 400) return false;
  return /json_validate_failed/i.test(body) || /failed to validate json/i.test(body);
}

/**
 * The first BALANCED top-level JSON object in a model answer, or null when the
 * text never closes one (a truncated generation must fail cleanly, not hand back
 * half an object). Braces inside string literals and their escapes are respected,
 * so `{ "label": "a } b" }` is one object. Fences and surrounding prose are
 * ignored by construction — the scan starts at the first `{` and stops when the
 * depth returns to zero.
 */
export function extractJsonObject(text: string): string | null {
  const start = text.indexOf("{");
  if (start < 0) return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (escaped) { escaped = false; continue; }
    if (inString) {
      if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') { inString = true; continue; }
    if (ch === "{") depth++;
    else if (ch === "}") { depth--; if (depth === 0) return text.slice(start, i + 1); }
  }
  return null;
}

/**
 * v12 — WHAT kind of failure the S2.16 retry hit, so `json_mode_400_retry` is
 * diagnosable instead of a bare marker. One value per distinguishable cause:
 *   http_<status>   the provider answered the retry with an HTTP error (429,
 *                   another 400, 503…);
 *   no_text         it answered 200 with an empty message (the empty-generation
 *                   class this fallback exists for);
 *   no_json_object  text came back but never closed a top-level object
 *                   (truncated generation);
 *   invalid_json    a balanced object was extracted that does not parse;
 *   error           anything else (a timeout abort, a fetch failure).
 * A pure function of (status, message) so the classification is testable without
 * a provider.
 */
export function classifyRetryFailure(status: number | undefined, message: string): string {
  if (typeof status === "number") return `http_${status}`;
  if (/returned no text/i.test(message)) return "no_text";
  if (/no complete JSON object/i.test(message)) return "no_json_object";
  if (/json|parse/i.test(message)) return "invalid_json";
  return "error";
}

/**
 * v12 — the caller-facing clause when the retry also failed. It names the
 * provider that ACTUALLY failed last, so the 502 stops blaming an earlier row
 * (e.g. a Gemini 503) when the fatal attempt was Groq's. Same shape as every
 * other tLast value: "<provider> returned <something>", plain words, no key and
 * no body content — the full diagnosis is in ai_request_logs, not here.
 */
export function retryFailureHeadline(provider: string, kind: string): string {
  return kind.startsWith("http_")
    ? `${provider} returned ${kind.slice(5)} after a retry`
    : `${provider} returned no readable answer after a retry`;
}
