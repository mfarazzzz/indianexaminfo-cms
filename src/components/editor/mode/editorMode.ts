/**
 * editorMode.ts — the editor-mode vocabulary and its browser storage (Phase 2, step 0).
 *
 * DESIGN: docs/design/editor-modes.md §1 (rules M-1…M-7), §6.1 (storage), §6.2 (defaults).
 *
 * A mode is a RENDERING of one form state, never a second editor. This module therefore owns
 * only three things: the names, the per-user storage, and the role default. It contains no
 * field list, no payload knowledge and no save logic — if it ever needs one, this file is wrong.
 *
 * STEP 0 SCOPE (owner, 2027-01-01): "payload extraction and the toggle shell (Detailed mode
 * only, zero behaviour change)". Guided and Advanced are NAMED here so the toggle and the tests
 * can talk about them, but they are not implemented and `IMPLEMENTED_MODES` keeps them out of
 * the UI. A mode becomes visible only by being added to that array, in the step that builds it.
 *
 * STORAGE (design §6.1, owner decision D-6): localStorage, per user id, with a role-based
 * default. Chosen because `user_profiles` has no preferences column and `settings` is global —
 * a DB-backed preference is proposal P-3, not this build. The accessor is the one the CMS
 * already uses for editor drafts (`lib/editor/draftStorage.ts`), and NOTHING here may throw:
 * a missing window, a denied frame or a full quota means "mode stays in memory", never a
 * broken editor.
 */
import { browserDraftStorage, type DraftStorage } from "@/lib/editor/draftStorage";

export type EditorMode = "detailed" | "guided" | "advanced";

/** Every mode the design names, in switch order (Alt+M cycles this order). */
export const ALL_MODES: readonly EditorMode[] = ["detailed", "guided", "advanced"];

/**
 * Modes that are actually built. Step 0 = Detailed only, which is the editor exactly as it
 * behaves today, so the shell changes nothing on screen.
 */
export const IMPLEMENTED_MODES: readonly EditorMode[] = ["detailed"];

/** Human labels. Design D-9: the owner's own words, no invented brand names. */
export const MODE_LABELS: Record<EditorMode, string> = {
  detailed: "Detailed",
  guided: "Guided",
  advanced: "Advanced",
};

/**
 * One-line explanation for the live region and the hint text. Worded as design §6.5 writes the
 * announcement ("Guided mode — pick fields from lists of real records"), so the two cannot drift.
 */
export const MODE_HINTS: Record<EditorMode, string> = {
  detailed: "every field, exactly as the record stores it.",
  guided: "pick fields from lists of real records.",
  advanced: "SEO writing with live checks on the body.",
};

/**
 * defaultModeForRole — design §6.2.
 *
 * Admins keep Detailed (they need every field, and Detailed is the status quo, so a role change
 * cannot surprise them). Editor-family roles start in Guided, which is the owner's stated
 * intent for authoring. `viewer`, an unknown slug and a signed-out/missing profile all fall
 * back to Detailed — the safe answer when we cannot tell who is asking.
 */
export function defaultModeForRole(roleSlug: string | null | undefined): EditorMode {
  switch (roleSlug) {
    case "editor":
    case "content-intern":
    case "writer":
      return "guided";
    default:
      return "detailed";
  }
}

/** Storage keys. The mode is a VALUE, never part of a key — so a draft or a mode written in
 *  one mode is still found from another (rule M-5). */
export function modeKeys(userId: string | null | undefined, editorId: string) {
  const who = userId || "-";
  return {
    screen: `iei:cms:mode:${who}:${editorId}`,
    user: `iei:cms:mode:${who}`,
  } as const;
}

/**
 * clampToAvailable — a mode nobody has built yet must never be applied, whoever asked for it.
 *
 * This matters the moment step 0 ships: the role default for an editor is Guided (§6.2), and
 * Guided has no layout until step 1. Without this clamp the toggle would promise a screen that
 * does not exist — so every resolved mode (stored or default) passes through here, and the
 * answer when nothing is available is Detailed, the editor as it behaves today.
 */
export function clampToAvailable(
  mode: EditorMode,
  available: readonly EditorMode[] = IMPLEMENTED_MODES,
): EditorMode {
  return available.includes(mode) ? mode : "detailed";
}

/**
 * readMode — screen value, else user default, else the role default, then clamped to what is
 * built (§6.1 + §6.2).
 *
 * A corrupt value (someone typed "wizard" into localStorage) is treated as absent rather than
 * trusted: an unknown mode has no layout, and falling back to Detailed keeps the editor usable.
 * Each key is decoded on its own, so one broken screen value still lets the user-level choice
 * through instead of discarding everything below it.
 */
function readStoredMode(storage: DraftStorage, key: string): EditorMode | null {
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    const value = JSON.parse(raw) as unknown;
    return typeof value === "string" && ALL_MODES.includes(value as EditorMode)
      ? (value as EditorMode)
      : null;
  } catch {
    return null;
  }
}

export function readMode(
  userId: string | null | undefined,
  editorId: string,
  roleSlug: string | null | undefined,
  available: readonly EditorMode[] = IMPLEMENTED_MODES,
): EditorMode {
  const keys = modeKeys(userId, editorId);
  try {
    const storage = browserDraftStorage();
    // No storage at all still has to honour the role default, clamped — a private-mode admin
    // and a private-mode intern must not see different screens from the same record.
    if (!storage) return clampToAvailable(defaultModeForRole(roleSlug), available);
    for (const key of [keys.screen, keys.user]) {
      const stored = readStoredMode(storage, key);
      if (stored) return clampToAvailable(stored, available);
    }
  } catch {
    // Unreadable storage is not an error state for the editor; it is "no stored preference".
    return clampToAvailable(defaultModeForRole(roleSlug), available);
  }
  return clampToAvailable(defaultModeForRole(roleSlug), available);
}

/**
 * writeMode — returns whether the choice was remembered. A false is cosmetic only: the mode is
 * already applied in memory, so a full or blocked localStorage costs cross-reload memory, not
 * the editing session. Never throws.
 */
export function writeMode(
  userId: string | null | undefined,
  editorId: string,
  mode: EditorMode,
): boolean {
  if (!ALL_MODES.includes(mode)) return false;
  const keys = modeKeys(userId, editorId);
  try {
    const storage = browserDraftStorage();
    if (!storage) return false;
    // Both levels on purpose: the screen key remembers this editor, the user key means a
    // screen the editor has never switched on follows their last choice instead of a default.
    // The read order (screen → user → role) is what makes a stored choice always beat the
    // default, which §6.2 requires.
    storage.setItem(keys.screen, JSON.stringify(mode));
    storage.setItem(keys.user, JSON.stringify(mode));
    return true;
  } catch {
    return false;   // quota / private mode / denied frame — memory keeps the mode
  }
}

/** Whether a mode may be offered at all. The single place step 1/3 flip a mode on. */
export function isModeAvailable(mode: EditorMode): boolean {
  return IMPLEMENTED_MODES.includes(mode);
}

/**
 * nextMode — what Alt+M cycles to: the next AVAILABLE mode, wrapping, and the current one when
 * only one exists (step 0, where cycling must be a no-op rather than a jump to unbuilt UI).
 */
export function nextMode(current: EditorMode, available: readonly EditorMode[] = IMPLEMENTED_MODES): EditorMode {
  if (available.length <= 1) return available[0] ?? current;
  const at = available.indexOf(current);
  return available[(at + 1) % available.length];
}
