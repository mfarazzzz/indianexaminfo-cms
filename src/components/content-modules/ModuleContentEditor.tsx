/**
 * ModuleContentEditor — Renders field editors for a module based on its schema.
 * Connects to useModuleAutosave for debounced persistence.
 */
import React, { useCallback, useEffect, useState } from "react";
import { FieldRenderer } from "@/components/entity-editor/modules/FieldRenderer";
import { useModuleAutosave } from "@/hooks/useModuleAutosave";
import type { FieldDefinition, ModuleContentData, SaveStatus } from "@/types/modules";
import { editorDraftKey } from "@/lib/editor/draftStorage";
import { useLocalDraft } from "@/hooks/useLocalDraft";

interface Props {
  editionId: string | null;
  moduleSlug: string;
  fields: FieldDefinition[];
  initialContent: ModuleContentData | null;
  onStatusChange?: (status: SaveStatus) => void;
  /** Reports whether this module has an unsaved (debouncing or in-flight) edit,
   *  so the parent can feed it into the unsaved-changes guard. */
  onPendingChange?: (pending: boolean) => void;
}

export function ModuleContentEditor({ editionId, moduleSlug, fields, initialContent, onStatusChange, onPendingChange }: Props) {
  const [content, setContent] = useState<Record<string, unknown>>(() => {
    if (!initialContent) return {};
    const { _meta, ...rest } = initialContent;
    return rest;
  });

  const baseMetaUpdatedAt = (initialContent as { _meta?: { updatedAt?: string } } | null)?._meta?.updatedAt ?? null;
  const { scheduleAutosave, status, pending, updateBaseVersion } = useModuleAutosave(editionId, moduleSlug, baseMetaUpdatedAt);
  const localDraft = useLocalDraft<{ content: Record<string, unknown>; baseMetaUpdatedAt: string | null }>({
    key: editorDraftKey("module", `${editionId ?? "none"}:${moduleSlug}`),
    enabled: !!editionId && !!moduleSlug,
    dirty: pending,
    value: { content, baseMetaUpdatedAt },
  });
  const recoveredModuleIsStale = !!localDraft.recovered
    && localDraft.recovered.data.baseMetaUpdatedAt !== baseMetaUpdatedAt;

  const restoreModuleDraft = () => {
    const recovered = localDraft.acceptRecovery();
    if (!recovered) return;
    setContent(recovered.data.content);
    updateBaseVersion(baseMetaUpdatedAt);
    scheduleAutosave(recovered.data.content);
  };

  useEffect(() => {
    onStatusChange?.(status);
  }, [status, onStatusChange]);

  useEffect(() => {
    onPendingChange?.(pending);
  }, [pending, onPendingChange]);

  // On unmount, stop reporting pending for this instance so a stale "dirty"
  // signal can't outlive the editor (e.g. after the module card collapses).
  useEffect(() => {
    return () => onPendingChange?.(false);
  }, [onPendingChange]);

  const handleFieldChange = useCallback((key: string, value: unknown) => {
    setContent((prev) => {
      const updated = { ...prev, [key]: value };
      scheduleAutosave(updated);
      return updated;
    });
  }, [scheduleAutosave]);

  return (
    <div className="space-y-4 py-3">
      {localDraft.recovered && (
        <div role="status" className="rounded border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          <p className="font-medium">
            {recoveredModuleIsStale
              ? "This module changed after the browser draft was made. Compare before restoring it."
              : "Unsaved module changes from this browser are available."}
          </p>
          <div className="mt-2 flex gap-2">
            <button type="button" onClick={restoreModuleDraft} className="rounded bg-amber-900 px-2 py-1 text-white">
              {recoveredModuleIsStale ? "Restore anyway" : "Restore draft"}
            </button>
            <button type="button" onClick={localDraft.discardRecovery} className="rounded border border-amber-300 px-2 py-1">Discard</button>
          </div>
        </div>
      )}
      {fields.map((field) => (
        <FieldRenderer
          key={field.key}
          field={field}
          value={content[field.key]}
          onChange={(val) => handleFieldChange(field.key, val)}
        />
      ))}
      {fields.length === 0 && (
        <p className="text-xs text-slate-400 italic">No fields defined for this module.</p>
      )}
    </div>
  );
}
