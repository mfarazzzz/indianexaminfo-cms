export const AI_DRAFT_LABEL = "AI draft - not from the source";

export interface AIDraftMeta {
  label: typeof AI_DRAFT_LABEL;
  reviewRequired: true;
  sourceProvided: boolean;
  droppedFacts: string[];
  sources: Record<string, string>;
}

export interface SanitizedAIData {
  data: Record<string, unknown>;
  meta: AIDraftMeta;
}

const FACT_EXACT = new Set([
  "name", "shortName", "pillar", "categorySlug", "entityType", "selectionModel",
  "conductingBody", "officialWebsite", "status", "vacancy", "eligibility",
  "applicationFee", "selectionProcess", "dates", "importantDates", "quickLinks",
  "typeFields", "warnings", "contacts", "noticeReference", "rounds", "subjects",
  "sections", "categories", "steps", "mode", "markingScheme", "year",
]);

const FACT_PATTERN = /date|fee|vacancy|age|eligibility|link|marks|questions|duration|attempts|salary|pay.?scale|qualification|nationality|cut.?off|rank|percent|number.?of|total|registration|application(start|end)|release|declaration|notified|postcount/i;

const OPEN_TEXT = new Set([
  "title", "slug", "section", "postType", "contentType", "content", "body", "summary",
  "excerpt", "description", "notes", "seoTitle", "seoDescription", "tags",
  "searchKeywords", "faqs", "language", "tone", "selectionModelReason", "entityTypeReason",
  "_optionFlags",
]);

const normalize = (value: string) => value.replace(/\s+/g, " ").trim();

/** Verbatim quote containment, allowing a model to join source fragments with an ellipsis. */
export function quoteInSource(quote: string, source: string): boolean {
  const q = normalize(quote);
  const text = normalize(source);
  if (!q) return false;
  const segments = q.split(/\.{3,}|…+/).map(normalize).filter((part) => part.replace(/\s/g, "").length >= 12);
  if (segments.length === 0) return text.includes(q);
  let cursor = 0;
  for (const segment of segments) {
    const found = text.indexOf(segment, cursor);
    if (found < 0) return false;
    cursor = found + segment.length;
  }
  return true;
}

function isFactKey(key: string): boolean {
  return FACT_EXACT.has(key) || FACT_PATTERN.test(key);
}

function isOpenTextKey(key: string): boolean {
  return OPEN_TEXT.has(key);
}

function valueIsObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function quoteFor(key: string, value: unknown, record: Record<string, unknown>): string {
  if (valueIsObject(value) && typeof value.sourceQuote === "string") return value.sourceQuote;
  const sibling = record[`${key}SourceQuote`];
  return typeof sibling === "string" ? sibling : "";
}

function urlIsAttested(key: string, value: unknown, source: string): boolean {
  if (typeof value !== "string" || !/^https?:\/\//i.test(value.trim())) return true;
  if (!/link|website|url/i.test(key)) return true;
  return normalize(source).includes(normalize(value));
}

/**
 * Fail closed on AI-derived facts. A fact survives only with a verbatim source quote;
 * open text survives as a review-required draft. The returned source map travels with
 * the draft so the review UI can show the quote beside every accepted fact.
 */
export function sanitizeAiData(input: Record<string, unknown>, sourceText: string): SanitizedAIData {
  const source = sourceText.trim();
  const droppedFacts: string[] = [];
  const sources: Record<string, string> = {};

  const visit = (value: unknown, key: string, path: string, record?: Record<string, unknown>): unknown => {
    if (isFactKey(key)) {
      const quote = quoteFor(key, value, record ?? {});
      const validQuote = !!source && quoteInSource(quote, source);
      if (Array.isArray(value)) {
        const kept: unknown[] = [];
        value.forEach((item, index) => {
          const itemQuote = valueIsObject(item) && typeof item.sourceQuote === "string" ? item.sourceQuote : quote;
          const itemUrl = valueIsObject(item) ? (item.url ?? item.href) : undefined;
          if (source && quoteInSource(itemQuote, source) && urlIsAttested(`${key}.url`, itemUrl, source)) {
            kept.push(item);
            sources[`${path}[${index}]`] = itemQuote;
          } else {
            droppedFacts.push(`${path}[${index}]`);
          }
        });
        if (kept.length === 0) return undefined;
        return kept;
      }
      if (!validQuote || !urlIsAttested(key, value, source)) {
        droppedFacts.push(path);
        return undefined;
      }
      sources[path] = quote;
      return value;
    }

    if (Array.isArray(value)) return value.map((item, index) => visit(item, key, `${path}[${index}]`)).filter((item) => item !== undefined);
    if (valueIsObject(value)) return visitRecord(value, path);
    return value;
  };

  const visitRecord = (record: Record<string, unknown>, path: string): Record<string, unknown> => {
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(record)) {
      if (key === "sourceQuote" || key.endsWith("SourceQuote") || key === "_aiDraft") continue;
      if (isOpenTextKey(key)) {
        out[key] = value;
        continue;
      }
      const childPath = path ? `${path}.${key}` : key;
      const kept = visit(value, key, childPath, record);
      if (kept !== undefined) out[key] = kept;
    }
    return out;
  };

  const data = visitRecord(input, "");
  return {
    data,
    meta: {
      label: AI_DRAFT_LABEL,
      reviewRequired: true,
      sourceProvided: !!source,
      droppedFacts,
      sources,
    },
  };
}

export function withAiDraftMeta(input: Record<string, unknown>, sourceText: string): Record<string, unknown> {
  const { data, meta } = sanitizeAiData(input, sourceText);
  return { ...data, _aiDraft: meta };
}

export function hasReviewableAiDraft(data: Record<string, unknown>): boolean {
  return Object.keys(data).some((key) => key !== "_aiDraft");
}
