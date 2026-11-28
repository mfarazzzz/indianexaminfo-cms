export interface DraftEnvelope<T> {
  version: 1;
  savedAt: string;
  data: T;
}

export type DraftStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export function editorDraftKey(scope: string, recordId: string): string {
  return `iei:cms:draft:${scope}:${recordId || "new"}`;
}

export function browserDraftStorage(): DraftStorage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

export function readEditorDraft<T>(storage: DraftStorage | null, key: string): DraftEnvelope<T> | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DraftEnvelope<T>>;
    if (parsed.version !== 1 || typeof parsed.savedAt !== "string" || !("data" in parsed)) return null;
    return parsed as DraftEnvelope<T>;
  } catch {
    return null;
  }
}

export function writeEditorDraft<T>(storage: DraftStorage | null, key: string, data: T): boolean {
  if (!storage) return false;
  const envelope: DraftEnvelope<T> = { version: 1, savedAt: new Date().toISOString(), data };
  try {
    storage.setItem(key, JSON.stringify(envelope));
    return true;
  } catch {
    return false;
  }
}

export function clearEditorDraft(storage: DraftStorage | null, key: string): void {
  try {
    storage?.removeItem(key);
  } catch {
    // A blocked storage API must never block a successful database save.
  }
}
