import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Generate a URL-safe slug from a string */
export function slugify(str: string): string {
  return str
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, "")
    .replace(/[\s_]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Truncate text to n chars with ellipsis */
export function truncate(str: string, n: number): string {
  return str.length > n ? str.slice(0, n - 1) + "…" : str;
}

/** Format a date string to "DD MMM YYYY" — safe against invalid input */
export function formatDate(dateStr: string | null | undefined): string {
  if (!dateStr) return "—";
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

/** Format a date string to relative time (e.g. "2 hours ago") — safe, never negative */
export function timeAgo(dateStr: string | null | undefined): string {
  if (!dateStr) return "—";
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return "—";
  const diff = Math.max(0, Date.now() - d.getTime());
  const secs = Math.floor(diff / 1000);
  if (secs < 60) return `${secs}s ago`;
  const mins = Math.floor(secs / 60);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  return formatDate(dateStr);
}

/** Estimate reading time in minutes from HTML string */
export function estimateReadingTime(html: string): number {
  const text = html.replace(/<[^>]+>/g, "");
  const words = text.trim().split(/\s+/).length;
  return Math.max(1, Math.round(words / 200));
}

/** Count words in HTML content */
export function countWords(html: string): number {
  const text = html.replace(/<[^>]+>/g, "");
  return text.trim().split(/\s+/).filter(Boolean).length;
}

/**
 * Sanitize HTML from the rich editor before saving to DB.
 * Strips script tags and on* event handlers — defense-in-depth
 * (Tiptap already restricts these, but we double-check here).
 */
export function sanitizeHtml(html: string): string {
  return html
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, "")
    .replace(/\s+on\w+\s*=\s*["'][^"']*["']/gi, "")
    .replace(/javascript:/gi, "")
    .replace(/data:text\/html/gi, "");
}

/**
 * Validate that a string is a safe internal URL path or https URL.
 * Rejects javascript: and data: URIs.
 */
export function isSafeUrl(url: string): boolean {
  if (!url) return true;
  const lower = url.toLowerCase().trim();
  if (lower.startsWith("javascript:")) return false;
  if (lower.startsWith("data:")) return false;
  if (lower.startsWith("vbscript:")) return false;
  return true;
}

// ── R1.8: URL tracking parameter stripping ────────────────────────────────────

/** Param names that are always tracking/analytics junk. */
const ALWAYS_STRIP_PARAMS = /^utm_|^gclid$|^fbclid$|^mc_cid$|^mc_eid$|^msclkid$|^dclid$/i;
/** Param names that are only stripped when their value matches AI/chat referral. */
const CONDITIONAL_REF_PARAMS = /^(ref|source)$/i;
/** Values in ref/source that indicate AI-generated or copy-pasted tracking. */
const TRACKING_REF_VALUES = /chatgpt\.com|perplexity|copilot|gemini|claude\.ai|bing\.com\/chat/i;

/**
 * Strip tracking/analytics parameters from a URL string.
 * Removes utm_*, gclid, fbclid, mc_cid, mc_eid, msclkid, dclid unconditionally.
 * Removes ref/source only when their value matches known AI/chat platforms.
 * Keeps all other query params intact.
 */
export function stripTrackingParams(rawUrl: string): string {
  try {
    const url = new URL(rawUrl);
    const toDelete: string[] = [];
    url.searchParams.forEach((value, key) => {
      if (ALWAYS_STRIP_PARAMS.test(key)) {
        toDelete.push(key);
      } else if (CONDITIONAL_REF_PARAMS.test(key) && TRACKING_REF_VALUES.test(value)) {
        toDelete.push(key);
      }
    });
    for (const k of toDelete) url.searchParams.delete(k);
    return url.toString();
  } catch {
    return rawUrl; // not parseable — leave untouched
  }
}

/**
 * Normalise a website value into a valid absolute URL.
 * Prepends "https://" when no protocol is present; returns "" if the result
 * doesn't parse. Multi-URL values (e.g. "https://a, https://b") fail new URL()
 * and return "" by design — fixed by hand, not parsed here.
 *
 * R1.8: also strips tracking parameters (utm_*, gclid, fbclid, mc_cid, mc_eid,
 * AI-referral source/ref) that AI Fill or copy-paste introduces.
 *
 * ⚠️ MUST STAY IDENTICAL to indianexaminfo-frontend/lib/utils.ts `normalizeUrl`.
 * The two repos don't share a package; keep both copies in sync. The DB CHECK
 * constraint on exams.official_website is the backstop if they ever drift.
 */
export function normalizeUrl(raw: string | null | undefined): string {
  if (!raw) return "";
  const trimmed = raw.trim();
  if (!trimmed) return "";
  // Reject multi-URL / junk BEFORE new URL(): a single clean URL never contains
  // whitespace or a comma. new URL() does NOT reject these — with a trailing
  // slash it turns the remainder into a percent-encoded path and returns a
  // truthy-but-broken URL. Also reject values that ALREADY contain %20/%2C,
  // because our own normaliser previously wrote those; without this a mangled
  // value re-saves as "valid" and the corruption never surfaces.
  if (/[\s,]/.test(trimmed) || /%20|%2c/i.test(trimmed)) return "";
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withProto).toString();
    return stripTrackingParams(parsed);
  } catch {
    return "";
  }
}

/**
 * Normalise a website for STORAGE, throwing if a non-empty value can't be
 * reduced to a single valid URL — so no writer (AI auto-save, bulk import,
 * pillarService, future callers) can silently blank the field. Empty in →
 * empty out (no throw). The interactive editor catches this earlier with a
 * friendly toast; this throw is the floor for every non-interactive path.
 */
export function normalizeUrlOrThrow(raw: string | null | undefined): string {
  if (raw === null || raw === undefined) return "";
  const trimmed = raw.trim();
  if (!trimmed) return "";
  const normalised = normalizeUrl(trimmed);
  if (!normalised) {
    throw new Error("Official Website must be a single valid URL (remove extra URLs or whitespace).");
  }
  return normalised;
}

/** Validate file type against allowed MIME types */
export const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif", "image/svg+xml"] as const;
export const MAX_UPLOAD_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

export function validateImageFile(file: File): string | null {
  if (!ALLOWED_IMAGE_TYPES.includes(file.type as (typeof ALLOWED_IMAGE_TYPES)[number])) {
    return `File type "${file.type}" is not allowed. Use JPG, PNG, WebP, GIF, or SVG.`;
  }
  if (file.size > MAX_UPLOAD_SIZE_BYTES) {
    return `File is too large (${(file.size / 1024 / 1024).toFixed(1)} MB). Maximum is 5 MB.`;
  }
  return null;
}

/** Discover featured images need a real raster, useful dimensions and a wide shape. */
export async function validateFeaturedImageFile(file: File): Promise<string | null> {
  const baseError = validateImageFile(file);
  if (baseError) return baseError;
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    return "Featured images must be JPG, PNG or WebP.";
  }
  const bitmap = await createImageBitmap(file);
  const width = bitmap.width;
  const height = bitmap.height;
  bitmap.close();
  if (width < 1200 || height < 630) {
    return `Featured image is ${width}×${height}px. Use at least 1200×630px.`;
  }
  const ratio = width / height;
  if (ratio < 1.7 || ratio > 2.1) {
    return `Featured image shape is ${ratio.toFixed(2)}:1. Use a wide 1200×630px-style image.`;
  }
  return null;
}


/**
 * A4 — map a Postgres/PostgREST SQLSTATE code to plain editor language.
 * Returns null when the code is unknown (caller falls back to the raw message).
 * Raw constraint names are NEVER shown to editors; the caller logs them to
 * console.error. Recognised: 23505 unique, 23503 foreign key, 23514 check,
 * 42501 insufficient privilege / RLS denial.
 */
function mapPgCodeToMessage(code: string | undefined, constraintName: string | undefined): string | null {
  switch (code) {
    case "23505":
      if (constraintName && constraintName.includes("uq_exam_edition_year_session"))
        return "That cycle already exists for this exam. Open it instead of creating a duplicate.";
      return "This already exists — a matching record is saved. Open the existing one instead of adding a duplicate.";
    case "23503":
      return "A linked record is missing or was just removed. Reload the page and try again.";
    case "23514":
      if (constraintName && constraintName.includes("important_dates"))
        return "One of the important dates is invalid — use a real date (YYYY-MM-DD) or leave it blank.";
      if (constraintName && constraintName.includes("edition_year"))
        return "The cycle year must be between 2000 and 2100.";
      return "A value you entered isn't allowed here. Check the highlighted field.";
    case "42501":
      return "You don't have permission to make this change.";
    default:
      return null;
  }
}

/** Extract the Postgres code + constraint name from any error shape. */
function readPgError(err: unknown): { code?: string; constraint?: string; raw?: string } {
  if (typeof err !== "object" || err === null) return {};
  const obj = err as Record<string, unknown>;
  const code = typeof obj.code === "string" ? obj.code : undefined;
  const raw = typeof obj.message === "string" ? obj.message : undefined;
  // PostgREST puts the constraint name in `message`/`detail`; some clients
  // surface it directly. Pull it out of the raw text when only a message exists.
  let constraint = typeof obj.constraint === "string" ? obj.constraint : undefined;
  if (!constraint && raw) {
    const m = raw.match(/constraint "([^"]+)"/);
    if (m) constraint = m[1];
  }
  return { code, constraint, raw };
}

/**
 * Extract a human-readable error message from any error shape.
 * Handles: Error instances, Supabase PostgrestError, plain strings, unknown objects.
 * Never returns "[object Object]". A4: well-known Postgres codes are mapped to
 * plain language; the raw constraint message is logged to console.error instead
 * of shown to the editor.
 */
export function getErrorMessage(err: unknown): string {
  if (!err) return "Unknown error";
  if (typeof err === "string") return err;

  // A4: map Postgres constraint codes before any raw message leaks through.
  const { code, constraint, raw } = readPgError(err);
  const friendly = mapPgCodeToMessage(code, constraint);
  if (friendly) {
    console.error(`[getErrorMessage] PG ${code}${constraint ? ` (${constraint})` : ""}: ${raw ?? ""}`, err);
    return friendly;
  }

  if (err instanceof Error) return err.message;
  // Supabase PostgrestError shape: { message: string, details?: string, hint?: string, code?: string }
  if (typeof err === "object" && err !== null) {
    const obj = err as Record<string, unknown>;
    if (typeof obj.message === "string") return obj.message;
    if (typeof obj.error === "string") return obj.error;
    if (typeof obj.details === "string") return obj.details;
    // Last resort: try JSON, but truncate
    try {
      const json = JSON.stringify(obj);
      return json.length > 120 ? json.slice(0, 120) + "…" : json;
    } catch {
      return "An unexpected error occurred";
    }
  }
  return String(err);
}

// ── Exam Data Deduplication: URL preview (Req 9) ──────────────────────────────

/**
 * Builds a clean URL preview from path segments, eliminating double-slash bugs.
 * Strips trailing slashes from each segment, leading slashes from the slug,
 * and joins with exactly one separator. Preserves protocol prefix.
 */
export function buildUrlPreview(
  pillar: string | null | undefined,
  category: string | null | undefined,
  slug: string
): string {
  const parts = [pillar, category, slug].filter(Boolean) as string[]
  if (parts.length === 0) return ''
  return '/' + parts.map(p => p.replace(/^\/+|\/+$/g, '')).join('/')
}
