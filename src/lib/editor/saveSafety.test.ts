import { describe, expect, it } from "vitest";
import { SaveConflictError, formatSaveFailure, formatSaveValidation, isSaveConflict } from "./saveSafety";

describe("editor save safety", () => {
  it("recognizes local and PostgreSQL conflict codes", () => {
    expect(isSaveConflict(new SaveConflictError("This page"))).toBe(true);
    expect(isSaveConflict({ code: "40001" })).toBe(true);
    expect(isSaveConflict({ code: "23505" })).toBe(false);
  });

  it("gives every failed save a clear message and error id", () => {
    const result = formatSaveFailure(new Error("network down"), "PAGE-SAVE");
    expect(result.message).toContain("network down");
    expect(result.message).toMatch(/Error id: PAGE-SAVE-[A-Z0-9-]+/);
    expect(result.conflict).toBe(false);
  });

  it("tells an editor how to recover from a stale save", () => {
    const result = formatSaveFailure(new SaveConflictError("This page"), "PAGE-SAVE");
    expect(result.conflict).toBe(true);
    expect(result.message).toContain("Reload the latest version");
    expect(result.message).toContain("Error id:");
  });

  it("adds an error id to pre-write validation failures too", () => {
    expect(formatSaveValidation("Region is required", "EXAM-SAVE")).toMatch(/Region is required.*Error id: EXAM-SAVE-/);
  });
});
