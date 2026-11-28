export const PUBLIC_BULLETIN_SECTION = "bulletin";

export type PublicBulletinKind = "alert" | "result" | "admit-card" | "correction";
export type PublicBulletinStatus = "draft" | "review" | "published" | "unpublished";

export interface PublicBulletinLink {
  type: "exam" | "vacancy" | "official";
  value: string;
}

export interface PublicBulletinInput {
  title: string;
  excerpt: string;
  kind: PublicBulletinKind;
  date: string;
  link: PublicBulletinLink;
  status: PublicBulletinStatus;
}

export interface PublicBulletinRecord extends PublicBulletinInput {
  id: string;
  slug: string;
  examId: string | null;
  examEntityName: string;
  updatedAt: string;
  publishedAt: string | null;
}

export interface PublicBulletinRow {
  id: string;
  slug: string;
  title: string;
  excerpt: string | null;
  content: string | null;
  status: PublicBulletinStatus;
  published_at: string | null;
  updated_at: string;
  exam_id: string | null;
  exam_entity_name: string | null;
  source_link: string | null;
  content_type_data: Record<string, unknown> | null;
}

export const PUBLIC_BULLETIN_KINDS: readonly PublicBulletinKind[] = ["alert", "result", "admit-card", "correction"];

export function isPublicBulletinKind(value: unknown): value is PublicBulletinKind {
  return typeof value === "string" && (PUBLIC_BULLETIN_KINDS as readonly string[]).includes(value);
}

export function validPublicBulletinDay(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function validatePublicBulletin(input: PublicBulletinInput, todayISO: string): string[] {
  const errors: string[] = [];
  if (input.title.trim().length < 3 || input.title.trim().length > 140) errors.push("Title must be 3–140 characters.");
  if (!input.excerpt.trim() || input.excerpt.trim().length > 280) errors.push("Summary must be 1–280 characters.");
  if (!isPublicBulletinKind(input.kind)) errors.push("Choose alert, result, admit card or correction.");
  if (!validPublicBulletinDay(input.date)) errors.push("Use a real date in YYYY-MM-DD format.");
  else if (input.date > todayISO) errors.push("A bulletin date cannot be in the future.");
  if (!input.link || !["exam", "vacancy", "official"].includes(input.link.type)) errors.push("Choose one official or related link.");
  else if (!input.link.value.trim()) errors.push("The selected link is required.");
  else if (input.link.type === "official") {
    try {
      const url = new URL(input.link.value.trim());
      if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("protocol");
    } catch { errors.push("Official source must be an http(s) URL."); }
  } else if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(input.link.value.trim())) {
    errors.push("Related exam/vacancy slug must be lowercase letters, numbers and hyphens.");
  }
  return errors;
}

export function publicBulletinLinkFromRow(row: PublicBulletinRow): PublicBulletinLink {
  const data = row.content_type_data ?? {};
  const stored = data.bulletin as { link?: PublicBulletinLink } | undefined;
  if (stored?.link && ["exam", "vacancy", "official"].includes(stored.link.type)) return stored.link;
  if (row.exam_id) return { type: "exam", value: row.slug };
  if (row.source_link) return { type: "official", value: row.source_link };
  return { type: "official", value: "" };
}

export function publicBulletinKindFromRow(row: PublicBulletinRow): PublicBulletinKind {
  const data = row.content_type_data ?? {};
  const stored = data.bulletin as { kind?: unknown } | undefined;
  return isPublicBulletinKind(stored?.kind) ? stored.kind : "alert";
}

export function publicBulletinDateFromRow(row: PublicBulletinRow): string {
  const data = row.content_type_data ?? {};
  const stored = data.bulletin as { date?: unknown } | undefined;
  if (typeof stored?.date === "string" && validPublicBulletinDay(stored.date)) return stored.date;
  return (row.published_at ?? row.updated_at).slice(0, 10);
}

export function mapPublicBulletinRow(row: PublicBulletinRow): PublicBulletinRecord {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    excerpt: row.excerpt ?? "",
    kind: publicBulletinKindFromRow(row),
    date: publicBulletinDateFromRow(row),
    link: publicBulletinLinkFromRow(row),
    status: row.status,
    examId: row.exam_id,
    examEntityName: row.exam_entity_name ?? "",
    updatedAt: row.updated_at,
    publishedAt: row.published_at,
  };
}
