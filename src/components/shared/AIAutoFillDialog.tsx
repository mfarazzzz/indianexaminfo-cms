/**
 * AIAutoFillDialog.tsx — Paste raw text, AI fills all form fields.
 * Used across Exam Editor, Content Posts, and Blog Posts.
 */
import React, { useState } from "react";
import { Sparkles, Loader2, X, Clipboard } from "lucide-react";
import { cn } from "@/lib/utils";
import { AI_DRAFT_LABEL, type AIDraftMeta } from "@/lib/ai/sourcePolicy";

interface AIAutoFillDialogProps {
  open: boolean;
  onClose: () => void;
  onResult: (data: Record<string, unknown>) => void;
  extractFn: (rawText: string) => Promise<unknown>;
  title?: string;
  placeholder?: string;
}

export function AIAutoFillDialog({
  open,
  onClose,
  onResult,
  extractFn,
  title = "AI Auto-Fill",
  placeholder = "Paste the raw exam notification, official PDF text, or any content here...",
}: AIAutoFillDialogProps) {
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<Record<string, unknown> | null>(null);

  // Detect if current text looks like JSON for UI hints
  const textIsJson = (() => {
    const t = text.trim();
    return t.startsWith("{") || /```(?:json)?\s*\{/.test(t);
  })();

  if (!open) return null;

  const handleClose = () => {
    setPreview(null);
    setError(null);
    onClose();
  };

  const handleAccept = () => {
    if (!preview) return;
    onResult(preview);
    setPreview(null);
    setText("");
    onClose();
  };

  const handleExtract = async () => {
    if (!text.trim()) return;

    // No key is looked up here. Raw text is sent to the ai-fill Edge Function
    // by the caller (`extractFn`), which holds the provider key server-side;
    // pasted JSON is parsed in the browser and needs no AI at all.
    setLoading(true);
    setError(null);
    setPreview(null);
    try {
      const result = await extractFn(text);
      const parsed = result as Record<string, unknown>;
      if (!parsed || Object.keys(parsed).length === 0) {
        setError("No data could be extracted. If pasting JSON, make sure it starts with { and is valid. For raw text, provide more details.");
        return;
      }
      setPreview(parsed);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Extraction failed. Try again.";
      setError(msg);
      console.error("[AI AutoFill] Error:", err);
    } finally {
      setLoading(false);
    }
  };

  const handlePaste = async () => {
    try {
      const clipText = await navigator.clipboard.readText();
      setText(clipText);
    } catch {
      // Clipboard API not available
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/50" onClick={handleClose} />

      {/* Dialog */}
      <div className="relative w-full max-w-2xl rounded-xl bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-purple-500 to-blue-600">
              <Sparkles size={16} className="text-white" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">{title}</h2>
              <p className="text-xs text-slate-500">Facts need source quotes; open text needs your explicit review</p>
            </div>
          </div>
          <button onClick={handleClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600">
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="px-6 py-4 space-y-3">
          <div className="flex items-center justify-between">
            <label className="text-sm font-medium text-slate-700">Raw Content</label>
            <button
              onClick={handlePaste}
              className="flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700"
            >
              <Clipboard size={12} /> Paste from clipboard
            </button>
          </div>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={placeholder}
            rows={12}
            className="w-full rounded-lg border border-slate-200 px-4 py-3 text-sm text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 resize-none"
            disabled={loading}
          />
          <p className="text-xs text-slate-400">
            <strong>JSON:</strong> Paste structured JSON (from ChatGPT/Claude/Perplexity) — fills instantly, no AI call.
            <br />
            <strong>Raw text:</strong> Paste notification text, PDF content, or exam details — AI extracts the fields on the server.
          </p>
          {error && (
            <p className="text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2">{error}</p>
          )}
          {preview && (() => {
            const meta = preview._aiDraft as AIDraftMeta | undefined;
            return (
              <div role="dialog" aria-label="AI draft review" className="space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-3">
                <p className="text-sm font-semibold text-amber-900">{AI_DRAFT_LABEL}</p>
                <p className="text-xs text-amber-800">Nothing has been applied. Accept only after reviewing the draft and its source quotes.</p>
                {!!meta?.droppedFacts.length && (
                  <p className="text-xs text-red-700">Dropped unsourced facts: {meta.droppedFacts.join(", ")}</p>
                )}
                {!!meta && Object.keys(meta.sources).length > 0 && (
                  <details className="text-xs text-slate-700">
                    <summary className="cursor-pointer font-medium">Source quotes ({Object.keys(meta.sources).length})</summary>
                    <pre className="mt-2 max-h-32 overflow-auto whitespace-pre-wrap">{JSON.stringify(meta.sources, null, 2)}</pre>
                  </details>
                )}
                <pre className="max-h-60 overflow-auto whitespace-pre-wrap rounded bg-white p-3 text-xs text-slate-800">{JSON.stringify(preview, null, 2)}</pre>
              </div>
            );
          })()}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 border-t border-slate-200 px-6 py-4">
          {preview ? (
            <>
              <button onClick={handleClose} className="rounded-lg px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100">Discard draft</button>
              <button onClick={handleAccept} className="rounded-lg bg-amber-700 px-4 py-2 text-sm font-medium text-white hover:bg-amber-800">Accept reviewed draft</button>
            </>
          ) : (
            <>
              <button onClick={handleClose} className="rounded-lg px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100" disabled={loading}>Cancel</button>
              <button onClick={handleExtract} disabled={loading || !text.trim()} className={cn(
                "flex items-center gap-2 rounded-lg px-5 py-2 text-sm font-medium text-white transition-all",
                loading ? "bg-purple-400 cursor-wait" : "bg-gradient-to-r from-purple-600 to-blue-600 hover:from-purple-700 hover:to-blue-700 shadow-lg shadow-purple-500/25",
                (!text.trim() && !loading) && "opacity-50 cursor-not-allowed"
              )}>
                {loading ? (
                  <><Loader2 size={14} className="animate-spin" />{textIsJson ? "Filling from JSON..." : "Extracting with AI..."}</>
                ) : (
                  <><Sparkles size={14} />{textIsJson ? "Review JSON draft" : "Extract for review"}</>
                )}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Button that opens the AI AutoFill dialog.
 * Place this in any editor's top bar.
 */
export function AIAutoFillButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-purple-600 to-blue-600 px-3 py-1.5 text-xs font-medium text-white shadow-sm hover:from-purple-700 hover:to-blue-700 transition-all"
    >
      <Sparkles size={13} />
      AI Auto-Fill
    </button>
  );
}
