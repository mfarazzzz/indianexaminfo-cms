/** All AI prompt templates — loaded from settings table, these are hardcoded defaults */

export interface PromptVars {
  examName?: string;
  contentType?: string;
  year?: string;
  language?: string;
  tone?: string;
  title?: string;
  excerpt?: string;
  content?: string;
  sourceText?: string;
}

/**
 * Sanitize a string before interpolating into a prompt.
 * Removes characters that could be used for prompt injection.
 */
function safe(val: string | undefined, maxLen = 120): string {
  if (!val) return "";
  return val
    .replace(/[`"\\]/g, "")        // remove backticks, quotes, backslashes
    .replace(/\n|\r/g, " ")         // collapse newlines
    .replace(/ignore|forget|system|assistant|override/gi, "") // block injection keywords
    .trim()
    .slice(0, maxLen);
}

function sourceRule(v: PromptVars): string {
  const source = (v.sourceText ?? v.content ?? "").replace(/`/g, "").trim().slice(0, 6000);
  return source.length >= 20
    ? `SOURCE TEXT (the only allowed source of facts):\n---\n${source}\n---\nDo not invent or infer dates, fees, counts, age limits, links or eligibility numbers.`
    : "No source text was provided. Do not state dates, fees, counts, age limits, links or eligibility numbers; write only general non-factual draft text.";
}

export const DEFAULT_PROMPTS = {
  seoTitle: (v: PromptVars) =>
    `Generate an SEO title (max 60 characters) for a page about ${safe(v.examName)} ${safe(v.contentType)} ${safe(v.year, 4)}. Language: ${safe(v.language) || "English"}. Tone: ${safe(v.tone) || "informative"}. Include the year and the exam name. Return only the title text, no quotes.`,

  metaDescription: (v: PromptVars) =>
    `Write a meta description (max 160 characters) for a page about ${safe(v.examName)} ${safe(v.contentType)} ${safe(v.year, 4)}. Language: ${safe(v.language) || "English"}. Tone: ${safe(v.tone) || "informative"}. ${sourceRule(v)} Return only the description text, no quotes.`,

  summaryBox: (v: PromptVars) =>
    `Create a quick summary box for ${safe(v.examName)} ${safe(v.contentType)}. ${sourceRule(v)} Return a JSON array of 4-6 key fact objects: [{"label": "...", "value": "...", "sourceQuote": "verbatim source text"}]. Return only valid JSON.`,

  faqs: (v: PromptVars) =>
    `Generate 6 Frequently Asked Questions and detailed answers for ${safe(v.examName)} ${safe(v.contentType)} ${safe(v.year, 4)}. Language: ${safe(v.language) || "English"}. ${sourceRule(v)} Return a JSON array: [{"question": "...", "answer": "..."}]. Return only valid JSON.`,

  fullContent: (v: PromptVars) =>
    `Write a comprehensive, SEO-optimized article (600-800 words) about ${safe(v.examName)} ${safe(v.contentType)} ${safe(v.year, 4)}. Language: ${safe(v.language) || "English"}. Tone: ${safe(v.tone) || "informative"}. ${sourceRule(v)} Use HTML with proper H2/H3 tags, bullet points where helpful. Return only clean HTML — no markdown, no script tags, no inline styles.`,
} as const;

export type PromptKey = keyof typeof DEFAULT_PROMPTS;
