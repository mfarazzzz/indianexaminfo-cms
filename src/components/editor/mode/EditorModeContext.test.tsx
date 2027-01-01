/**
 * EditorModeContext.test.tsx — the mode state a page owns (Phase 2, step 0).
 *
 * Four behaviours matter, and all four are things a later step could break without noticing:
 *  • an unbuilt mode cannot be entered, by click or by Alt+M (step 0 ships Detailed only);
 *  • `guardSwitch` INTERCEPTS — the mode does not change until the page calls `apply()`, which is
 *    how the owner's "guard the switch with the existing unsaved-changes blocker" instruction (
 *    2027-01-01) is honoured without a second prompt implementation;
 *  • the choice is remembered in localStorage per user and screen (design §6.1);
 *  • a profile that arrives after the first render (AuthContext hydrates asynchronously) must not
 *    wipe a choice the author already made.
 */
// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, renderHook } from "@testing-library/react";
import {
  EditorModeProvider, useEditorMode, useEditorModeState,
} from "./EditorModeContext";
import { modeKeys } from "./editorMode";

const session = vi.hoisted(() => ({ userId: "u1" as string | null, roleSlug: "admin" as string | null }));
vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({
    user: session.userId
      ? { id: session.userId, email: "e@x.in", profile: { name: "Owner", roleSlug: session.roleSlug, permissions: [] } }
      : null,
    permissions: [], isLoading: false,
    signIn: vi.fn(), signOut: vi.fn(), refreshUser: vi.fn(),
  }),
}));

const TWO = ["detailed", "guided"] as const;
/** What step 0 actually gives a screen: one mode, so nothing is switchable yet. */
const ONE = ["detailed"] as const;

beforeEach(() => {
  localStorage.clear();
  session.userId = "u1";
  session.roleSlug = "admin";
});

describe("what is reachable", () => {
  it("starts in Detailed for an admin with no stored choice", () => {
    const { result } = renderHook(() => useEditorModeState({ editorId: "content" }));
    expect(result.current.mode).toBe("detailed");
  });

  it("starts in Detailed even for a role whose default is Guided, because Guided is not built", () => {
    // Design §6.2 gives authors Guided; step 1 has not built it. The clamp is the whole point.
    session.roleSlug = "editor";
    const { result } = renderHook(() => useEditorModeState({ editorId: "content" }));
    expect(result.current.mode).toBe("detailed");
  });

  it("ignores a request for a mode that is not on the available list", () => {
    const { result } = renderHook(() => useEditorModeState({ editorId: "content", available: ONE }));
    act(() => result.current.requestMode("guided"));
    expect(result.current.mode).toBe("detailed");
    expect(localStorage.getItem(modeKeys("u1", "content").screen)).toBeNull();
  });

  it("ignores Alt+M while there is only one mode (a cycle to nowhere must be a no-op)", () => {
    const { result } = renderHook(() => useEditorModeState({ editorId: "content", available: ONE }));
    act(() => result.current.cycle());
    expect(result.current.mode).toBe("detailed");
  });
});

describe("switching once a second mode exists", () => {
  it("applies the mode, announces it and remembers it", () => {
    const { result } = renderHook(() => useEditorModeState({ editorId: "content", available: TWO }));
    act(() => result.current.requestMode("guided"));

    expect(result.current.mode).toBe("guided");
    expect(result.current.remembered).toBe(true);
    expect(result.current.announcement).toContain("Guided");
    expect(localStorage.getItem(modeKeys("u1", "content").screen)).toBe('"guided"');
    expect(localStorage.getItem(modeKeys("u1", "content").user)).toBe('"guided"');
  });

  it("cycles in design order and wraps", () => {
    const { result } = renderHook(() => useEditorModeState({ editorId: "content", available: TWO }));
    act(() => result.current.cycle());
    expect(result.current.mode).toBe("guided");
    act(() => result.current.cycle());
    expect(result.current.mode).toBe("detailed");
  });
});

describe("the unsaved-changes guard (owner instruction, 2027-01-01)", () => {
  it("holds the switch instead of applying it", () => {
    const guard = vi.fn();
    const { result } = renderHook(() =>
      useEditorModeState({ editorId: "content", available: TWO, guardSwitch: guard }),
    );

    act(() => result.current.requestMode("guided"));

    // The page decides; the mode layer only reports the request.
    expect(guard).toHaveBeenCalledWith("guided", expect.any(Function));
    expect(result.current.mode).toBe("detailed");
    expect(localStorage.getItem(modeKeys("u1", "content").screen)).toBeNull();
  });

  it("applies exactly when the page releases it", () => {
    const { result } = renderHook(() =>
      useEditorModeState({
        editorId: "content",
        available: TWO,
        guardSwitch: (_next, apply) => apply(),
      }),
    );

    act(() => result.current.requestMode("guided"));
    expect(result.current.mode).toBe("guided");
  });

  it("never asks the guard for the mode already showing or for an unavailable one", () => {
    const guard = vi.fn();
    const { result } = renderHook(() =>
      useEditorModeState({ editorId: "content", available: ONE, guardSwitch: guard }),
    );

    act(() => result.current.requestMode("detailed"));
    act(() => result.current.requestMode("advanced"));
    expect(guard).not.toHaveBeenCalled();
  });

  it("setMode is the bypass — for a caller that already asked the author", () => {
    const guard = vi.fn();
    const { result } = renderHook(() =>
      useEditorModeState({ editorId: "content", available: TWO, guardSwitch: guard }),
    );

    act(() => result.current.setMode("guided"));
    expect(guard).not.toHaveBeenCalled();
    expect(result.current.mode).toBe("guided");
  });
});

describe("a session that resolves after the first render", () => {
  it("adopts the stored choice rather than the late role default", () => {
    // Author opens the editor before the profile has hydrated, then switches.
    const { result, rerender } = renderHook(() => useEditorModeState({ editorId: "content", available: TWO }));
    act(() => result.current.requestMode("guided"));

    // AuthContext finishes; the identity effects re-run.
    session.roleSlug = "admin";
    rerender();

    expect(result.current.mode).toBe("guided");
  });

  it("follows a different user's own memory instead of inheriting the previous one", () => {
    const { result, rerender } = renderHook(() => useEditorModeState({ editorId: "content", available: TWO }));
    act(() => result.current.requestMode("guided"));

    session.userId = "u2";
    rerender();

    expect(result.current.mode).toBe("detailed");
  });

  it("keeps working with no signed-in user at all", () => {
    session.userId = null;
    const { result } = renderHook(() => useEditorModeState({ editorId: "content", available: TWO }));
    act(() => result.current.requestMode("guided"));
    expect(result.current.mode).toBe("guided");
    expect(localStorage.getItem(modeKeys(null, "content").screen)).toBe('"guided"');
  });
});

describe("the provider (design M-1: a mode is a view, not a second store)", () => {
  it("publishes the page's own object to a nested panel — one copy of the truth", () => {
    function Screen() {
      const state = useEditorModeState({ editorId: "content", available: TWO });
      return (
        <EditorModeProvider value={state}>
          <button type="button" onClick={() => state.requestMode("guided")}>switch</button>
          <ModeConsumer />
        </EditorModeProvider>
      );
    }
    render(<Screen />);

    expect(screen.getByTestId("mode-consumer").textContent).toBe("detailed");
    fireEvent.click(screen.getByRole("button", { name: "switch" }));
    // The panel sees the switch without owning or copying any mode state of its own.
    expect(screen.getByTestId("mode-consumer").textContent).toBe("guided");
  });

  it("refuses a consumer outside a screen instead of inventing a default mode", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(() => render(<ModeConsumer />)).toThrow(/EditorModeProvider/);
    spy.mockRestore();
  });
});

/** Stands in for a Guided section 300 lines deep: it reads, it never stores. */
function ModeConsumer() {
  const { mode } = useEditorMode();
  return <span data-testid="mode-consumer">{mode}</span>;
}
