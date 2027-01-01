/**
 * ModeSwitch.tsx — the segmented editor-mode control (Phase 2, step 0 shell).
 *
 * DESIGN: docs/design/editor-modes.md §6.3 (UI) and §6.5 (keyboard, mobile, accessibility).
 *
 * ARIA: the group is a `radiogroup` labelled "Editor mode", each mode a `role="radio"` carrying
 * `aria-checked`, with a roving tabindex (only the selected one is a tab stop) and ←/→/↑/↓ moving
 * between them. That is the standard radio-group behaviour, not a custom focus trap. Alt+M cycles
 * the available modes, and a `role="status"` region announces the change for screen readers.
 *
 * STEP 0: it renders NOTHING while a screen has exactly one available mode. Showing a one-option
 * toggle is decoration, and the owner's line for this step is "zero behaviour change". The
 * context is still wired, so the control appears on its own the moment a later step adds a mode
 * to `IMPLEMENTED_MODES` — no page has to be touched again.
 */
import { useEffect, useRef } from "react";
import { MODE_LABELS, type EditorMode } from "./editorMode";
import type { EditorModeValue } from "./EditorModeContext";

export interface ModeSwitchProps {
  /** The editor's mode state, from useEditorModeState(). */
  state: EditorModeValue;
  /** Overrides the label above the control (default: "Editor mode"). */
  label?: string;
  className?: string;
}

export function ModeSwitch({ state, label = "Editor mode", className }: ModeSwitchProps) {
  const { mode, available, requestMode, cycle, announcement } = state;
  const refs = useRef<Partial<Record<EditorMode, HTMLButtonElement | null>>>({});

  // Alt+M cycles. A chord, so it cannot swallow a keystroke someone is typing into a field.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey && (e.key === "m" || e.key === "M")) {
        e.preventDefault();
        cycle();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [cycle]);

  // Nothing to choose yet — one mode means no decision to offer.
  if (available.length < 2) return null;

  const move = (from: EditorMode, delta: number) => {
    const at = available.indexOf(from);
    const next = available[(at + delta + available.length) % available.length];
    requestMode(next);
    refs.current[next]?.focus();
  };

  const onKeyDown = (e: React.KeyboardEvent, own: EditorMode) => {
    if (e.key === "ArrowRight" || e.key === "ArrowDown") { e.preventDefault(); move(own, 1); }
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") { e.preventDefault(); move(own, -1); }
  };

  return (
    <div className={className}>
      <div
        role="radiogroup"
        aria-label={label}
        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1"
      >
        <span className="px-2 text-xs font-medium text-slate-500" aria-hidden="true">{label}</span>
        {available.map((m) => {
          const checked = m === mode;
          return (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={checked}
              tabIndex={checked ? 0 : -1}
              ref={(el) => { refs.current[m] = el; }}
              onClick={() => requestMode(m)}
              onKeyDown={(e) => onKeyDown(e, m)}
              className={`min-h-[44px] rounded-md px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600 ${
                checked ? "bg-white text-blue-700 shadow-sm" : "text-slate-600 hover:bg-white/70"
              }`}
            >
              {MODE_LABELS[m]}
            </button>
          );
        })}
      </div>
      {/* Announced, not shown: it is the screen-reader answer to "did that take?". */}
      <p role="status" aria-live="polite" className="sr-only">{announcement}</p>
    </div>
  );
}
