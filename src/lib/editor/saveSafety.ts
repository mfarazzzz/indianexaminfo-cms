import { getErrorMessage } from "@/lib/utils";

export class SaveConflictError extends Error {
  readonly code = "SAVE_CONFLICT";

  constructor(resource: string) {
    super(`${resource} changed since you opened it. Reload the latest version before saving.`);
    this.name = "SaveConflictError";
  }
}

export function isSaveConflict(err: unknown): boolean {
  if (err instanceof SaveConflictError) return true;
  if (!err || typeof err !== "object") return false;
  const code = (err as { code?: unknown }).code;
  return code === "SAVE_CONFLICT" || code === "40001";
}

export function createSaveErrorId(scope: string): string {
  const uuid = globalThis.crypto?.randomUUID?.()
    ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `${scope}-${uuid.slice(0, 8)}`.toUpperCase();
}

export function formatSaveFailure(err: unknown, scope: string, prefix = "Save failed"): {
  id: string;
  message: string;
  conflict: boolean;
} {
  const id = createSaveErrorId(scope);
  const conflict = isSaveConflict(err);
  const detail = conflict
    ? "This record changed since you opened it. Reload the latest version before saving."
    : getErrorMessage(err);
  return { id, message: `${prefix}: ${detail}. Error id: ${id}`, conflict };
}

export function formatSaveValidation(message: string, scope: string): string {
  const id = createSaveErrorId(scope);
  return `${message} Error id: ${id}`;
}
