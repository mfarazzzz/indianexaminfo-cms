import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearEditorDraft, editorDraftKey, readEditorDraft, writeEditorDraft, type DraftStorage } from "./draftStorage";
import { useLocalDraft } from "@/hooks/useLocalDraft";

class MemoryStorage implements DraftStorage {
  values = new Map<string, string>();
  getItem(key: string) { return this.values.get(key) ?? null; }
  setItem(key: string, value: string) { this.values.set(key, value); }
  removeItem(key: string) { this.values.delete(key); }
}

const storage = new MemoryStorage();
const key = editorDraftKey("page", "p1");

beforeEach(() => {
  storage.values.clear();
  vi.restoreAllMocks();
  vi.spyOn(Storage.prototype, "getItem").mockImplementation((k) => storage.getItem(k));
  vi.spyOn(Storage.prototype, "setItem").mockImplementation((k, v) => storage.setItem(k, v));
  vi.spyOn(Storage.prototype, "removeItem").mockImplementation((k) => storage.removeItem(k));
});

describe("browser editor drafts", () => {
  it("round-trips a versioned draft and ignores malformed data", () => {
    expect(writeEditorDraft(storage, key, { title: "Unsaved" })).toBe(true);
    expect(readEditorDraft<{ title: string }>(storage, key)?.data.title).toBe("Unsaved");
    storage.setItem(key, "not-json");
    expect(readEditorDraft(storage, key)).toBeNull();
  });

  it("never throws when browser storage is blocked or full", () => {
    const blocked: DraftStorage = {
      getItem: () => { throw new Error("blocked"); },
      setItem: () => { throw new Error("full"); },
      removeItem: () => { throw new Error("blocked"); },
    };
    expect(readEditorDraft(blocked, key)).toBeNull();
    expect(writeEditorDraft(blocked, key, {})).toBe(false);
    expect(() => clearEditorDraft(blocked, key)).not.toThrow();
  });

  it("offers a recovered draft without overwriting it before a decision", async () => {
    writeEditorDraft(storage, key, { title: "Recovered" });
    const { result } = renderHook(() => useLocalDraft({
      key, enabled: true, dirty: false, value: { title: "Server" },
    }));
    await waitFor(() => expect(result.current.recovered?.data.title).toBe("Recovered"));
    expect(readEditorDraft<{ title: string }>(storage, key)?.data.title).toBe("Recovered");
    act(() => { void result.current.acceptRecovery(); });
    expect(result.current.recovered).toBeNull();
    expect(readEditorDraft(storage, key)).toBeNull();
  });

  it("persists dirty work immediately and clears it after a clean save", async () => {
    const { result, rerender } = renderHook(
      ({ dirty, value }) => useLocalDraft({ key, enabled: true, dirty, value }),
      { initialProps: { dirty: true, value: { title: "Typed" } } },
    );
    await waitFor(() => expect(readEditorDraft<{ title: string }>(storage, key)?.data.title).toBe("Typed"));
    rerender({ dirty: false, value: { title: "Typed" } });
    await waitFor(() => expect(readEditorDraft(storage, key)).toBeNull());
    act(() => result.current.clearDraft());
  });

  it("discards a recovered draft only after the editor chooses discard", async () => {
    writeEditorDraft(storage, key, { title: "Old" });
    const { result } = renderHook(() => useLocalDraft({
      key, enabled: true, dirty: false, value: { title: "Server" },
    }));
    await waitFor(() => expect(result.current.recovered).not.toBeNull());
    act(() => result.current.discardRecovery());
    expect(readEditorDraft(storage, key)).toBeNull();
  });
});
