import type { DraftEnvelope } from "@/lib/editor/draftStorage";

interface Props<T> {
  draft: DraftEnvelope<T>;
  stale: boolean;
  onRestore: () => void;
  onDiscard: () => void;
}

/** Browser-only recovery prompt shared by the Batch 16 editor-safety surfaces. */
export function EditorDraftRecovery<T>({ draft, stale, onRestore, onDiscard }: Props<T>) {
  return (
    <div role="status" className="rounded border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
      <p className="font-medium">
        {stale
          ? "This record changed after the browser draft was made. Compare before restoring it."
          : "Unsaved changes from this browser are available."}
      </p>
      <p className="mt-1">Draft saved {new Date(draft.savedAt).toLocaleString("en-IN")}. Restoring does not write to the database.</p>
      <div className="mt-2 flex gap-2">
        <button type="button" onClick={onRestore} className="rounded bg-amber-900 px-2 py-1 text-white">
          {stale ? "Restore anyway" : "Restore draft"}
        </button>
        <button type="button" onClick={onDiscard} className="rounded border border-amber-300 px-2 py-1">Discard</button>
      </div>
    </div>
  );
}
