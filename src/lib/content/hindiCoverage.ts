export const BILINGUAL_FALLBACK_SLUGS = ["about", "privacy-policy", "disclaimer", "contact"] as const;

export type HindiCoverage = "present" | "fallback" | "missing";

/** The public legal pages have bilingual hardcoded fallbacks when CMS content is empty. */
export function hindiCoverage(slug: string, content: string | null | undefined): HindiCoverage {
  if (/[ऀ-ॿ]/.test(content ?? "")) return "present";
  if ((BILINGUAL_FALLBACK_SLUGS as readonly string[]).includes(slug) && !content?.trim()) return "fallback";
  return "missing";
}
