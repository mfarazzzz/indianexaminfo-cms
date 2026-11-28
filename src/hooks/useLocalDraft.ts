import { useCallback, useEffect, useRef, useState } from "react";
import {
  browserDraftStorage,
  clearEditorDraft,
  readEditorDraft,
  writeEditorDraft,
  type DraftEnvelope,
} from "@/lib/editor/draftStorage";

interface Options<T> {
  key: string;
  enabled: boolean;
  dirty: boolean;
  value: T;
}

/** Browser-only recovery for an editor's existing Save flow. No database writes. */
export function useLocalDraft<T>({ key, enabled, dirty, value }: Options<T>) {
  const [recovered, setRecovered] = useState<DraftEnvelope<T> | null>(null);
  const [ready, setReady] = useState(false);
  const lastWritten = useRef<string | null>(null);

  useEffect(() => {
    setReady(false);
    setRecovered(null);
    lastWritten.current = null;
    if (!enabled) return;
    setRecovered(readEditorDraft<T>(browserDraftStorage(), key));
    setReady(true);
  }, [enabled, key]);

  useEffect(() => {
    if (!enabled || !ready || recovered) return;
    if (!dirty) {
      clearEditorDraft(browserDraftStorage(), key);
      lastWritten.current = null;
      return;
    }
    const serialized = JSON.stringify(value) ?? "null";
    if (serialized === lastWritten.current) return;
    if (writeEditorDraft(browserDraftStorage(), key, value)) lastWritten.current = serialized;
  }, [dirty, enabled, key, ready, recovered, value]);

  const acceptRecovery = useCallback((): DraftEnvelope<T> | null => {
    const draft = recovered;
    setRecovered(null);
    lastWritten.current = null;
    return draft;
  }, [recovered]);

  const discardRecovery = useCallback(() => {
    clearEditorDraft(browserDraftStorage(), key);
    setRecovered(null);
    lastWritten.current = null;
  }, [key]);

  const clearDraft = useCallback(() => {
    clearEditorDraft(browserDraftStorage(), key);
    lastWritten.current = null;
  }, [key]);

  return { recovered, acceptRecovery, discardRecovery, clearDraft };
}
