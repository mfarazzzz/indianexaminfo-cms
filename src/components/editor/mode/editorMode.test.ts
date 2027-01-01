/**
 * editorMode.test.ts — Phase 2 step 0, design §8 test **T-1**.
 *
 * The mode layer is allowed to own exactly three facts: the names, the storage, the role default.
 * Each one has a rule attached that a later step could quietly break, so it is pinned here:
 *  • a mode that has not been built may never be applied (step 0 ships Detailed only, yet the
 *    author roles' DEFAULT is Guided — without the clamp the toggle would render a screen that
 *    does not exist);
 *  • the stored choice beats the role default, and the screen value beats the user value (§6.1);
 *  • storage is a courtesy, never a dependency — a denied, absent or corrupt localStorage falls
 *    back to the default instead of throwing, because an editor that will not open is worse than
 *    an editor that opens in the wrong layout.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ALL_MODES, IMPLEMENTED_MODES, clampToAvailable, defaultModeForRole, isModeAvailable,
  modeKeys, nextMode, readMode, writeMode,
} from "./editorMode";

/** The two-mode world step 1 will live in; step 0 must already behave correctly inside it. */
const TWO = ["detailed", "guided"] as const;

beforeEach(() => { localStorage.clear(); });
afterEach(() => { vi.unstubAllGlobals(); });

describe("role defaults (design §6.2)", () => {
  it("starts the admin family and anyone unknown in Detailed", () => {
    for (const role of ["super-admin", "admin", "viewer", "reviewer", "something-new", null, undefined]) {
      expect(defaultModeForRole(role), role ?? "null").toBe("detailed");
    }
  });

  it("starts the author family in Guided", () => {
    for (const role of ["editor", "content-intern", "writer"]) {
      expect(defaultModeForRole(role)).toBe("guided");
    }
  });
});

describe("storage keys (design §6.1, rule M-5)", () => {
  it("is per user and per screen, with a user-level default", () => {
    expect(modeKeys("u1", "content")).toEqual({
      screen: "iei:cms:mode:u1:content",
      user: "iei:cms:mode:u1",
    });
  });

  it("still has one stable key space when nobody is identified", () => {
    const keys = modeKeys(null, "content");
    expect(keys.screen).toBe("iei:cms:mode:-:content");
    expect(keys.user).toBe("iei:cms:mode:-");
  });

  /** M-5: drafts and mode memory must survive a switch, so no key may name a mode. */
  it("never puts a mode name in a key", () => {
    for (const mode of ALL_MODES) {
      expect(modeKeys("u1", "content").screen).not.toContain(mode);
      expect(modeKeys("u1", "content").user).not.toContain(mode);
    }
  });
});

describe("clampToAvailable", () => {
  it("keeps a mode that exists", () => {
    expect(clampToAvailable("detailed", TWO)).toBe("detailed");
    expect(clampToAvailable("guided", TWO)).toBe("guided");
  });

  it("drops a mode nobody has built to Detailed", () => {
    expect(clampToAvailable("guided", IMPLEMENTED_MODES)).toBe("detailed");
    expect(clampToAvailable("advanced")).toBe("detailed");
  });
});

describe("readMode", () => {
  it("uses the role default when nothing is stored, clamped to what is built", () => {
    // An editor's default is Guided, but step 0 has no Guided screen: Detailed is what they get.
    expect(readMode("u1", "content", "editor")).toBe("detailed");
    // Once step 1 builds it, the same author default becomes reachable.
    expect(readMode("u1", "content", "editor", TWO)).toBe("guided");
  });

  it("prefers the screen choice over the user-wide choice", () => {
    localStorage.setItem("iei:cms:mode:u1", JSON.stringify("detailed"));
    localStorage.setItem("iei:cms:mode:u1:content", JSON.stringify("guided"));
    expect(readMode("u1", "content", "admin", TWO)).toBe("guided");
  });

  it("beats the role default once the author has chosen", () => {
    expect(writeMode("u1", "content", "detailed")).toBe(true);
    expect(readMode("u1", "content", "editor", TWO)).toBe("detailed");
  });

  it("does not let one screen's choice leak into another", () => {
    writeMode("u1", "content", "guided");
    // The user-level key is what another editor reads, and writeMode sets both on purpose.
    expect(readMode("u1", "vacancy", "admin", TWO)).toBe("guided");
    // A different user gets their own answer.
    expect(readMode("u2", "content", "admin", TWO)).toBe("detailed");
  });

  it("treats an unknown stored value as absent instead of trusting it", () => {
    localStorage.setItem("iei:cms:mode:u1:content", JSON.stringify("wizard"));
    expect(readMode("u1", "content", "admin", TWO)).toBe("detailed");
  });

  it("survives storage that is not JSON at all, and still reads the level below it", () => {
    localStorage.setItem("iei:cms:mode:u1:content", "{");
    localStorage.setItem("iei:cms:mode:u1", JSON.stringify("guided"));
    expect(() => readMode("u1", "content", "admin", TWO)).not.toThrow();
    // A broken screen value must not discard a valid user-wide choice.
    expect(readMode("u1", "content", "admin", TWO)).toBe("guided");
  });

  it("clamps a stored mode the current build cannot render", () => {
    localStorage.setItem("iei:cms:mode:u1:content", JSON.stringify("guided"));
    expect(readMode("u1", "content", "admin")).toBe("detailed");
  });

  it("falls back to the role default when the window has no localStorage", () => {
    vi.stubGlobal("window", {});
    expect(readMode("u1", "content", "editor", TWO)).toBe("guided");
  });

  it("falls back when merely touching localStorage throws (private mode)", () => {
    vi.stubGlobal("window", {
      get localStorage(): Storage { throw new Error("SecurityError: access denied"); },
    });
    expect(() => readMode("u1", "content", "editor", TWO)).not.toThrow();
    expect(readMode("u1", "content", "editor", TWO)).toBe("guided");
  });
});

describe("writeMode", () => {
  it("remembers for the screen and for the user", () => {
    expect(writeMode("u1", "content", "guided")).toBe(true);
    expect(localStorage.getItem("iei:cms:mode:u1:content")).toBe('"guided"');
    expect(localStorage.getItem("iei:cms:mode:u1")).toBe('"guided"');
  });

  it("refuses a mode outside the vocabulary rather than storing it", () => {
    expect(writeMode("u1", "content", "wizard" as never)).toBe(false);
    expect(localStorage.getItem("iei:cms:mode:u1:content")).toBeNull();
  });

  it("reports failure but never throws when storage is full or blocked", () => {
    vi.stubGlobal("window", {
      localStorage: {
        getItem: () => null,
        setItem: () => { throw new Error("QuotaExceededError"); },
        removeItem: () => undefined,
      },
    });
    expect(() => writeMode("u1", "content", "guided")).not.toThrow();
    expect(writeMode("u1", "content", "guided")).toBe(false);
  });
});

describe("what step 0 makes reachable", () => {
  it("ships Detailed and nothing else", () => {
    expect(IMPLEMENTED_MODES).toEqual(["detailed"]);
    expect(isModeAvailable("detailed")).toBe(true);
    expect(isModeAvailable("guided")).toBe(false);
    expect(isModeAvailable("advanced")).toBe(false);
  });

  it("names all three modes in switch order for later steps", () => {
    expect(ALL_MODES).toEqual(["detailed", "guided", "advanced"]);
  });

  it("makes the cycle a no-op while one mode exists (Alt+M must not jump to unbuilt UI)", () => {
    expect(nextMode("detailed")).toBe("detailed");
  });

  it("wraps through the available list once there is more than one", () => {
    expect(nextMode("detailed", ALL_MODES)).toBe("guided");
    expect(nextMode("advanced", ALL_MODES)).toBe("detailed");
  });
});
