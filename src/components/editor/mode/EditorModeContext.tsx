/**
 * EditorModeContext.tsx — mode state for one editor screen (Phase 2, step 0).
 *
 * DESIGN: docs/design/editor-modes.md §1 (M-1: a mode owns no content), §6 (toggle), §6.4
 * (switching never loses data).
 *
 * TWO EXPORTS, ONE PURPOSE.
 *  • `useEditorModeState` is the state itself. A page calls it and owns the result, because the
 *    guard it needs (the page's unsaved-changes blocker) is page state.
 *  • `EditorModeProvider` / `useEditorMode` publish that same object to deeply nested mode
 *    panels, so a Guided section 300 lines down does not need six props threaded to it.
 *    The provider holds no state of its own: it is context around the hook, never a second copy
 *    of the truth (house rule: one fact, one place).
 *
 * What lives here and what deliberately does not:
 *  • here: which mode is showing, the per-user memory of it, and what a request does;
 *  • NOT here: any field, any value, any payload. A mode component receives the page's existing
 *    `control`/`form` as a prop (M-1) and renders inputs; unmounting an input must never drop a
 *    value, which is react-hook-form's default behaviour and rule M-2's test.
 *
 * `guardSwitch` exists because the owner asked (2027-01-01) for a mode switch to be covered by the
 * editor's EXISTING unsaved-changes blocker rather than a new prompt: the page passes a function
 * that either applies immediately or holds the request until the shared `UnsavedChangesDialog`
 * answers. With no guard given, the switch applies straight away.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useAuth } from "@/hooks/useAuth";
import {
  IMPLEMENTED_MODES, MODE_HINTS, MODE_LABELS, type EditorMode,
  nextMode as cycleMode, readMode, writeMode,
} from "./editorMode";

export interface EditorModeValue {
  editorId: string;
  mode: EditorMode;
  /** Modes this screen can actually render. Step 0: `["detailed"]`. */
  available: readonly EditorMode[];
  /** Applies a mode and remembers it. Bypasses the guard — for a caller that already asked. */
  setMode: (next: EditorMode) => void;
  /** What a click or a key press calls. Runs the page's guard first when it has one. */
  requestMode: (next: EditorMode) => void;
  /** Alt+M: cycles the available list; a no-op when only one mode exists. */
  cycle: () => void;
  /** False while the mode is in memory only (blocked or full localStorage). */
  remembered: boolean;
  /** Text for the role="status" live region. */
  announcement: string;
}

export interface UseEditorModeStateOptions {
  editorId: string;
  available?: readonly EditorMode[];
  guardSwitch?: (next: EditorMode, apply: () => void) => void;
}

export function useEditorModeState({
  editorId,
  available = IMPLEMENTED_MODES,
  guardSwitch,
}: UseEditorModeStateOptions): EditorModeValue {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const roleSlug = user?.profile?.roleSlug ?? null;

  const [mode, setModeState] = useState<EditorMode>(() => readMode(userId, editorId, roleSlug, available));
  const [remembered, setRemembered] = useState(true);
  const [announcement, setAnnouncement] = useState("");

  // The profile can arrive after the first render (AuthContext hydrates asynchronously), so the
  // role default has to be able to land late. A click writes storage BEFORE this can re-run, so
  // the re-read reproduces the chosen value instead of overwriting it.
  useEffect(() => {
    setModeState(readMode(userId, editorId, roleSlug, available));
  }, [userId, editorId, roleSlug, available]);

  const setMode = useCallback((next: EditorMode) => {
    if (!available.includes(next)) return;
    setModeState(next);
    setRemembered(writeMode(userId, editorId, next));
    setAnnouncement(`${MODE_LABELS[next]} mode — ${MODE_HINTS[next]}`);
  }, [available, editorId, userId]);

  const requestMode = useCallback((next: EditorMode) => {
    if (!available.includes(next) || next === mode) return;
    if (guardSwitch) { guardSwitch(next, () => setMode(next)); return; }
    setMode(next);
  }, [available, guardSwitch, mode, setMode]);

  const cycle = useCallback(() => requestMode(cycleMode(mode, available)), [available, mode, requestMode]);

  return useMemo(
    () => ({ editorId, mode, available, setMode, requestMode, cycle, remembered, announcement }),
    [editorId, mode, available, setMode, requestMode, cycle, remembered, announcement],
  );
}

const EditorModeContext = createContext<EditorModeValue | null>(null);

export function EditorModeProvider({ value, children }: { value: EditorModeValue; children: ReactNode }) {
  return <EditorModeContext.Provider value={value}>{children}</EditorModeContext.Provider>;
}

/** Inside an editor screen. Throws on purpose outside one — a silent default here would let a
 *  panel render against a mode that no screen is showing. */
export function useEditorMode(): EditorModeValue {
  const ctx = useContext(EditorModeContext);
  if (!ctx) throw new Error("useEditorMode must be used inside <EditorModeProvider>");
  return ctx;
}
