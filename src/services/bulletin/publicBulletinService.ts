import { db } from "@/lib/supabase/client";
import { SITE } from "@/config/site";
import { assertAffected } from "@/lib/auth/permissionGuard";
import { SaveConflictError } from "@/lib/editor/saveSafety";
import { buildBulletinCaption } from "../../../supabase/functions/_shared/social.ts";
import {
  PUBLIC_BULLETIN_SECTION,
  mapPublicBulletinRow,
  validatePublicBulletin,
  type PublicBulletinInput,
  type PublicBulletinRecord,
  type PublicBulletinRow,
} from "@/lib/bulletin/publicBulletinModel";

function fail(action: string, error: unknown): never {
  if (error instanceof SaveConflictError) throw error;
  const message = error instanceof Error ? error.message : String(error);
  throw new Error(`${action}. Error id: BULLETIN-${action.toUpperCase().replace(/[^A-Z0-9]+/g, "-")}. ${message}`);
}

function slugify(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80) || "item";
}

async function actorId(): Promise<string | null> {
  const { data } = await db.auth.getUser();
  return data.user?.id ?? null;
}

async function resolveLink(input: PublicBulletinInput["link"]): Promise<{ examId: string | null; examEntityName: string }> {
  if (input.type !== "exam") return { examId: null, examEntityName: "" };
  const { data, error } = await db.from("exams").select("id, name, slug").eq("slug", input.value.trim()).maybeSingle();
  if (error) fail("read linked exam", error);
  if (!data) fail("read linked exam", new Error("Exam slug was not found."));
  return { examId: String(data.id), examEntityName: String(data.name ?? "") };
}

async function assertVacancyExists(slug: string): Promise<void> {
  const { data, error } = await db.from("sarkari_naukri").select("id").eq("slug", slug).maybeSingle();
  if (error) fail("read linked vacancy", error);
  if (!data) fail("read linked vacancy", new Error("Vacancy slug was not found."));
}

export async function listPublicBulletins(): Promise<PublicBulletinRecord[]> {
  try {
    const { data, error } = await db.from("content_posts").select("*")
      .eq("section", PUBLIC_BULLETIN_SECTION)
      .order("updated_at", { ascending: false }).limit(100);
    if (error) throw error;
    return (data ?? []).map((row: PublicBulletinRow) => mapPublicBulletinRow(row));
  } catch (error) { fail("read bulletins", error); }
}

export async function getPublicBulletin(id: string): Promise<PublicBulletinRecord | null> {
  try {
    const { data, error } = await db.from("content_posts").select("*").eq("id", id).eq("section", PUBLIC_BULLETIN_SECTION).maybeSingle();
    if (error) throw error;
    return data ? mapPublicBulletinRow(data as PublicBulletinRow) : null;
  } catch (error) { fail("read bulletin", error); }
}

export async function savePublicBulletin(id: string | null, input: PublicBulletinInput, expectedUpdatedAt?: string): Promise<PublicBulletinRecord> {
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  const errors = validatePublicBulletin(input, today);
  if (errors.length) fail("validate bulletin", new Error(errors.join(" ")));
  if (input.link.type === "vacancy") await assertVacancyExists(input.link.value.trim());
  const linked = await resolveLink(input.link);
  const uid = await actorId();
  const payload: Record<string, unknown> = {
    title: input.title.trim(),
    excerpt: input.excerpt.trim(),
    content: input.excerpt.trim(),
    pillar: "news",
    content_type: "news",
    section: PUBLIC_BULLETIN_SECTION,
    post_type: "notification-update",
    status: input.status,
    exam_id: linked.examId,
    exam_entity_name: linked.examEntityName,
    source_link: input.link.type === "official" ? input.link.value.trim() : "",
    content_type_data: { bulletin: { kind: input.kind, date: input.date, link: input.link } },
    updated_at: new Date().toISOString(),
    updated_by: uid,
  };
  if (input.status === "published") payload.published_at = new Date().toISOString();
  try {
    if (id) {
      let query = db.from("content_posts").update(payload).eq("id", id).eq("section", PUBLIC_BULLETIN_SECTION);
      if (expectedUpdatedAt) query = query.eq("updated_at", expectedUpdatedAt);
      const { data, error } = await query.select();
      if (error) throw error;
      if (expectedUpdatedAt && (!data || data.length === 0)) throw new SaveConflictError("This bulletin");
      assertAffected(data as unknown[], "edit this bulletin");
      return mapPublicBulletinRow((data as PublicBulletinRow[])[0]);
    }
    payload.slug = `bulletin-${Date.now()}-${slugify(input.title)}`;
    payload.created_by = uid;
    const { data, error } = await db.from("content_posts").insert(payload).select().single();
    if (error) throw error;
    return mapPublicBulletinRow(data as PublicBulletinRow);
  } catch (error) { fail("write bulletin", error); }
}

export async function setPublicBulletinStatus(id: string, status: "review" | "published" | "unpublished", expectedUpdatedAt?: string): Promise<PublicBulletinRecord> {
  try {
    let query = db.from("content_posts").update({
      status,
      ...(status === "published" ? { published_at: new Date().toISOString() } : {}),
      updated_at: new Date().toISOString(),
      updated_by: await actorId(),
    }).eq("id", id).eq("section", PUBLIC_BULLETIN_SECTION);
    if (expectedUpdatedAt) query = query.eq("updated_at", expectedUpdatedAt);
    const { data, error } = await query.select();
    if (error) throw error;
    if (expectedUpdatedAt && (!data || data.length === 0)) throw new SaveConflictError("This bulletin");
    assertAffected(data as unknown[], "change this bulletin status");
    return mapPublicBulletinRow((data as PublicBulletinRow[])[0]);
  } catch (error) { fail("change bulletin status", error); }
}

export function bulletinLandingUrl(item: PublicBulletinRecord): string {
  if (item.link.type === "official") return item.link.value;
  return `${SITE.frontendUrl.replace(/\/+$/, "")}/go/${encodeURIComponent(item.link.value)}`;
}

export async function createPublicBulletinTelegramDraft(id: string): Promise<{ idempotency_key: string }> {
  const item = await getPublicBulletin(id);
  if (!item) fail("create Telegram draft", new Error("Bulletin was not found."));
  if (item.status !== "published") fail("create Telegram draft", new Error("Publish the bulletin first."));
  const key = `telegram|bulletin|${item.id}|published`;
  const caption = buildBulletinCaption({ title: item.title, kind: item.kind, dateISO: item.date, link: bulletinLandingUrl(item) });
  try {
    const { error } = await db.from("social_posts").upsert({
      status: "draft", channel: "telegram", source_type: "bulletin", source_id: item.id,
      source_label: item.title, caption, landing_url: bulletinLandingUrl(item), idempotency_key: key,
    }, { onConflict: "idempotency_key", ignoreDuplicates: true });
    if (error) throw error;
    return { idempotency_key: key };
  } catch (error) { fail("create Telegram draft", error); }
}

export function publicBulletinManualCopy(item: PublicBulletinRecord): Array<{ platform: string; text: string; imageGuidance: string }> {
  const html = buildBulletinCaption({ title: item.title, kind: item.kind, dateISO: item.date, link: bulletinLandingUrl(item) });
  const text = html.replace(/<\/?b>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
  return [
    { platform: "WhatsApp channel", text, imageGuidance: "1080×1080 px; use checked facts only." },
    { platform: "Facebook page", text, imageGuidance: "1200×630 px; keep essential text away from crop edges." },
    { platform: "Instagram", text, imageGuidance: "Feed 1080×1350 px; story 1080×1920 px. Caption URLs are not clickable." },
  ];
}
