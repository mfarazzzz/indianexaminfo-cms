/**
 * ModeSwitch.test.tsx — the toggle shell (Phase 2, step 0), design §8 test **T-5**.
 *
 * The control is a radio group, so it is tested as one: one selectable option per mode, exactly one
 * `aria-checked`, a roving tabindex, arrow keys that move the selection, and a live region that says
 * what happened. Those are the behaviours a screen reader and a keyboard author depend on and the
 * ones a refactor to "just some buttons" would drop.
 *
 * Plus the step-0 rule that matters most to the owner's "zero behaviour change": with a single
 * available mode the component renders NOTHING. A one-option toggle is decoration.
 */
// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ModeSwitch } from "./ModeSwitch";
import { useEditorModeState } from "./EditorModeContext";
import { modeKeys } from "./editorMode";

const session = vi.hoisted(() => ({ userId: "u1", roleSlug: "admin" as string | null }));
vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({
    user: { id: session.userId, email: "e@x.in", profile: { name: "Owner", roleSlug: session.roleSlug, permissions: [] } },
    permissions: [], isLoading: false,
    signIn: vi.fn(), signOut: vi.fn(), refreshUser: vi.fn(),
  }),
}));

type Available = readonly ("detailed" | "guided" | "advanced")[];
const TWO: Available = ["detailed", "guided"];
const ONE: Available = ["detailed"];

/** Real state behind the control, so a click visibly moves the group. */
function Harness({ available, guardSwitch, label }: {
  available: Available;
  guardSwitch?: (next: never, apply: () => void) => void;
  label?: string;
}) {
  const state = useEditorModeState({
    editorId: "content",
    available,
    guardSwitch: guardSwitch as never,
  });
  return <ModeSwitch state={state} label={label} />;
}

beforeEach(() => { localStorage.clear(); });

describe("step 0: one mode means no control", () => {
  it("renders nothing when there is only one mode to pick", () => {
    const { container } = render(<Harness available={ONE} />);
    expect(container.innerHTML).toBe("");
    expect(screen.queryByRole("radiogroup")).toBeNull();
  });

  it("still writes no preference of its own accord", () => {
    render(<Harness available={ONE} />);
    expect(localStorage.getItem(modeKeys("u1", "content").screen)).toBeNull();
  });

  it("is a no-op for Alt+M, so the shortcut cannot reach unbuilt UI", () => {
    render(<Harness available={ONE} />);
    fireEvent.keyDown(window, { key: "m", altKey: true });
    expect(localStorage.getItem(modeKeys("u1", "content").screen)).toBeNull();
  });
});

describe("as a radio group (design §6.3, §6.5)", () => {
  beforeEach(() => { localStorage.clear(); });

  it("appears as soon as a second mode exists", () => {
    render(<Harness available={TWO} />);
    expect(screen.getByRole("radiogroup", { name: "Editor mode" })).toBeTruthy();
    expect(screen.getAllByRole("radio")).toHaveLength(2);
  });

  it("marks the current mode and makes it the only tab stop", () => {
    render(<Harness available={TWO} />);
    const detailed = screen.getByRole("radio", { name: "Detailed" });
    const guided = screen.getByRole("radio", { name: "Guided" });
    expect(detailed.getAttribute("aria-checked")).toBe("true");
    expect(guided.getAttribute("aria-checked")).toBe("false");
    expect(detailed.tabIndex).toBe(0);
    expect(guided.tabIndex).toBe(-1);
  });

  it("meets the 44px touch-target rule the design sets for the CMS toolbar", () => {
    render(<Harness available={TWO} />);
    for (const radio of screen.getAllByRole("radio")) {
      expect(radio.className).toContain("min-h-[44px]");
    }
  });

  it("moves the selection on click and remembers it", () => {
    render(<Harness available={TWO} />);
    fireEvent.click(screen.getByRole("radio", { name: "Guided" }));

    expect(screen.getByRole("radio", { name: "Guided" }).getAttribute("aria-checked")).toBe("true");
    expect(localStorage.getItem(modeKeys("u1", "content").screen)).toBe('"guided"');
  });

  it("moves the selection with the arrow keys, wrapping at the ends", () => {
    render(<Harness available={TWO} />);
    const detailed = screen.getByRole("radio", { name: "Detailed" });

    fireEvent.keyDown(detailed, { key: "ArrowRight" });
    expect(screen.getByRole("radio", { name: "Guided" }).getAttribute("aria-checked")).toBe("true");

    fireEvent.keyDown(screen.getByRole("radio", { name: "Guided" }), { key: "ArrowRight" });
    expect(screen.getByRole("radio", { name: "Detailed" }).getAttribute("aria-checked")).toBe("true");
  });

  it("cycles with Alt+M", () => {
    render(<Harness available={TWO} />);
    fireEvent.keyDown(window, { key: "m", altKey: true });
    expect(screen.getByRole("radio", { name: "Guided" }).getAttribute("aria-checked")).toBe("true");
  });

  it("announces the change to a screen reader and nothing before it", () => {
    render(<Harness available={TWO} />);
    const status = screen.getByRole("status");
    expect(status.textContent).toBe("");

    fireEvent.click(screen.getByRole("radio", { name: "Guided" }));
    expect(status.textContent).toContain("Guided");
  });

  it("puts the label on the group, so the control is announced with a name", () => {
    render(<Harness available={TWO} label="Article layout" />);
    expect(screen.getByRole("radiogroup", { name: "Article layout" })).toBeTruthy();
  });
});

describe("the unsaved-changes guard reaches the control", () => {
  it("does not move the selection while the page holds the request", () => {
    const guard = vi.fn();
    render(<Harness available={TWO} guardSwitch={guard as never} />);

    fireEvent.click(screen.getByRole("radio", { name: "Guided" }));

    expect(guard).toHaveBeenCalledWith("guided", expect.any(Function));
    expect(screen.getByRole("radio", { name: "Guided" }).getAttribute("aria-checked")).toBe("false");
    expect(localStorage.getItem(modeKeys("u1", "content").screen)).toBeNull();
  });
});
