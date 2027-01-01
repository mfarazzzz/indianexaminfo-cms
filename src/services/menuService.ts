import { db } from "@/lib/supabase/client";
import type { Menu, MenuItem } from "@/types/menu";

function mapItem(row: any): MenuItem {
  return {
    id: row.id, menuId: row.menu_id, parentId: row.parent_id, label: row.label,
    url: row.url, opensInNewTab: row.opens_in_new_tab, icon: row.icon,
    badge: row.badge, badgeColor: row.badge_color, orderIndex: row.order_index,
    isActive: row.is_active, examId: row.exam_id, categoryId: row.category_id,
    createdAt: row.created_at,
  };
}

export async function getMenus(): Promise<Menu[]> {
  const { data, error } = await db.from("menus").select("*").order("name");
  if (error) throw error;
  return (data ?? []).map((r: any) => ({
    id: r.id, slug: r.slug, name: r.name, description: r.description,
    updatedAt: r.updated_at, updatedBy: r.updated_by,
  }));
}

export async function getMenuWithItems(menuId: string): Promise<Menu & { items: MenuItem[] }> {
  const [menuRes, itemsRes] = await Promise.all([
    db.from("menus").select("*").eq("id", menuId).single(),
    db.from("menu_items").select("*").eq("menu_id", menuId).order("order_index"),
  ]);
  if (menuRes.error) throw menuRes.error;
  const r = menuRes.data as any;
  return {
    id: r.id, slug: r.slug, name: r.name, description: r.description,
    updatedAt: r.updated_at, updatedBy: r.updated_by,
    items: (itemsRes.data ?? []).map(mapItem),
  };
}

/**
 * saveMenuItems — writes the whole item list for one menu.
 *
 * IT USED TO BE: delete every row of the menu, then insert the new list. That order turns any
 * failure in the second call into a blank mega-menu on the live site, and the second call used
 * to fail by construction: the editor gives a brand-new item a placeholder id (`new-<timestamp>`,
 * see pages/menus/MenusPage.tsx) and this function passed it straight into `menu_items.id`,
 * which is a `uuid` column. So "add one item, press Save" deleted the menu and then threw
 * `invalid input syntax for type uuid`. The items stayed on screen because they live in React
 * state, so the damage only showed up on the next reload.
 *
 * IT IS NOW: pre-flight the payload, write the rows that must exist, delete the leftovers last.
 * A bad payload or a rejected write can therefore only leave the menu exactly as it was.
 * Placeholder ids are never sent; the database generates those, and the ids it generates are
 * what the delete step is allowed to spare.
 */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** True for an id that came from the database; false for the editor's `new-<n>` placeholder. */
export function isStoredMenuItemId(id: string): boolean {
  return UUID_RE.test(id);
}

export async function saveMenuItems(menuId: string, items: Omit<MenuItem, "createdAt">[], userId?: string): Promise<void> {
  // 1. Pre-flight. Nothing has been touched yet, so refusing here costs nothing.
  const missingLabel = items.filter((item) => !String(item.label ?? "").trim()).length;
  if (missingLabel > 0) {
    throw new Error(
      `${missingLabel} menu item${missingLabel === 1 ? " has" : "s have"} no label. ` +
      `Every item needs a label before the menu can be saved - the menu was left unchanged.`,
    );
  }

  const rowOf = (item: Omit<MenuItem, "createdAt">): Record<string, unknown> => ({
    menu_id: menuId, parent_id: item.parentId ?? null,
    label: item.label, url: item.url ?? null, opens_in_new_tab: item.opensInNewTab,
    icon: item.icon ?? null, badge: item.badge ?? null, badge_color: item.badgeColor ?? null,
    order_index: item.orderIndex, is_active: item.isActive,
    exam_id: item.examId ?? null, category_id: item.categoryId ?? null,
  });

  const stored = items.filter((item) => isStoredMenuItemId(item.id));
  const fresh = items.filter((item) => !isStoredMenuItemId(item.id));

  // 2. Add the new rows first. select("id") so the delete step below knows they exist.
  const createdIds: string[] = [];
  if (fresh.length > 0) {
    const { data, error } = await db
      .from("menu_items")
      .insert(fresh.map(rowOf))
      .select("id");
    if (error) throw error;
    createdIds.push(...(((data ?? []) as { id: string }[])).map((r) => r.id));
  }

  // 3. Put the rows that already existed where the editor wants them (order, label, target).
  if (stored.length > 0) {
    const { error } = await db
      .from("menu_items")
      .upsert(stored.map((item) => ({ id: item.id, ...rowOf(item) })), { onConflict: "id" });
    if (error) throw error;
  }

  // 4. Only now remove what is no longer in the list - every wanted row is already in the table.
  const keep = [...stored.map((item) => item.id), ...createdIds];
  let removal = db.from("menu_items").delete().eq("menu_id", menuId);
  if (keep.length > 0) removal = removal.not("id", "in", `(${keep.join(",")})`);
  const { error: removeError } = await removal;
  if (removeError) throw removeError;

  await db.from("menus").update({ updated_at: new Date().toISOString(), updated_by: userId ?? null }).eq("id", menuId);
}
