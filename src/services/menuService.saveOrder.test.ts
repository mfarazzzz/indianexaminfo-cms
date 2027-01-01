// @vitest-environment node
/**
 * menuService.saveOrder.test.ts — saving a menu must never be able to blank the live mega-menu.
 *
 * The old saveMenuItems deleted every row of the menu FIRST and inserted the new list second,
 * and it passed the editor's placeholder id (`new-<timestamp>`) into a `uuid` column. So the
 * ordinary action "add one item, press Save" wiped the menu and then threw, leaving the public
 * site with nothing to render while the CMS still showed the old list from React state.
 *
 * These tests pin the new contract with a mocked service layer: writes happen before the delete,
 * a rejected write means nothing was deleted, placeholder ids are never sent, and an unlabellable
 * payload is refused before it touches the database at all.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/client", () => ({
  db: { from: vi.fn(), auth: { getUser: vi.fn(async () => ({ data: { user: { id: "u1" } } })) } },
}));

import { db } from "@/lib/supabase/client";
import { saveMenuItems, isStoredMenuItemId } from "./menuService";

const MENU = "3f2a1b4c-5d6e-7f80-91a2-b3c4d5e6f708";
const KEPT = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";

type Op = { table: string; kind: string; payload?: unknown };

/**
 * A fluent fake for the Supabase query builder. Every write records the operation it performed,
 * and awaiting the chain resolves successfully UNLESS the operation's kind is `failOn`, which
 * is how a test says "the database rejected the insert".
 */
function recorder(ops: Op[], failOn?: string) {
  return (table: string): any => {
    const q: any = {};
    const mark = (kind: string, payload?: unknown) => {
      ops.push({ table, kind, payload });
      // `then` is (re)assigned per write so the awaited result matches THAT operation.
      q.then = (f: (v: unknown) => unknown, r: (e: unknown) => unknown) =>
        Promise.resolve(
          failOn === kind
            ? { data: null, error: { message: `boom: ${kind}` } }
            : { data: [{ id: "generated-new-id" }], error: null },
        ).then(f, r);
      return q;
    };
    for (const m of ["insert", "upsert", "update", "delete"]) q[m] = vi.fn((payload: unknown) => mark(m, payload));
    for (const m of ["select", "eq", "not", "order"]) {
      q[m] = vi.fn((...args: unknown[]) => {
        if (m === "not") ops.push({ table, kind: "not", payload: args });
        else if (m === "eq" && args[0] === "menu_id") ops.push({ table, kind: "eq-menu", payload: args[1] });
        return q;
      });
    }
    // A chain that is awaited without a write (e.g. after only filters) resolves empty.
    q.then = (f: (v: unknown) => unknown, r: (e: unknown) => unknown) =>
      Promise.resolve({ data: [{ id: "generated-new-id" }], error: null }).then(f, r);
    return q;
  };
}

const item = (over: Record<string, unknown>) => ({
  id: KEPT, menuId: MENU, parentId: null, label: "SSC CGL", url: "/sarkari-result/ssc-cgl",
  opensInNewTab: false, icon: null, badge: null, badgeColor: null, orderIndex: 0,
  isActive: true, examId: null, categoryId: null, ...over,
});

let ops: Op[];
beforeEach(() => {
  ops = [];
  vi.mocked(db.from).mockReset().mockImplementation(recorder(ops));
});

describe("isStoredMenuItemId", () => {
  it("tells a database id from the editor placeholder", () => {
    expect(isStoredMenuItemId(KEPT)).toBe(true);
    expect(isStoredMenuItemId(`new-${Date.now()}`)).toBe(false);
  });
});

describe("saveMenuItems write order", () => {
  it("inserts the new rows before it deletes anything", async () => {
    await saveMenuItems(MENU, [item({}), item({ id: `new-1769000000000`, label: "New item" })] as any);
    const inserted = ops.findIndex((o) => o.kind === "insert");
    const deleted = ops.findIndex((o) => o.kind === "delete");
    expect(inserted).toBeGreaterThanOrEqual(0);
    expect(deleted).toBeGreaterThan(inserted);
  });

  it("never sends a placeholder id into the uuid column", async () => {
    await saveMenuItems(MENU, [item({ id: "new-1769000000000", label: "New item" })] as any);
    const insert = ops.find((o) => o.kind === "insert");
    expect(insert).toBeTruthy();
    const rows = insert!.payload as Record<string, unknown>[];
    expect(rows).toHaveLength(1);
    expect(rows[0]).not.toHaveProperty("id");
    expect(rows[0].label).toBe("New item");
  });

  it("leaves the menu alone when the database rejects the new rows", async () => {
    const run: Op[] = [];
    vi.mocked(db.from).mockImplementation(recorder(run, "insert"));

    await expect(saveMenuItems(MENU, [item({ id: "new-1", label: "New item" })] as any))
      .rejects.toThrow(/boom: insert/);

    // The proof that matters: the delete never ran, so the live menu still has its rows.
    expect(run.some((o) => o.kind === "delete")).toBe(false);
    expect(run.some((o) => o.kind === "upsert")).toBe(false);
  });

  it("refuses a payload with an unlabelled item before touching the database", async () => {
    await expect(saveMenuItems(MENU, [item({ label: "   " })] as any)).rejects.toThrow(/no label/);
    expect(db.from).not.toHaveBeenCalled();
  });

  it("spares both the kept ids and the ids the database just generated when deleting leftovers", async () => {
    await saveMenuItems(MENU, [item({}), item({ id: "new-2", label: "New item" })] as any);
    const notCall = ops.find((o) => o.kind === "not");
    expect(notCall).toBeTruthy();
    const [, , clause] = notCall!.payload as [string, string, string];
    expect(clause).toContain(KEPT);
    expect(clause).toContain("generated-new-id");
  });
});
