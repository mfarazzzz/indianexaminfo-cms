import React, { useState } from "react";
import { Sparkles, Loader2, RefreshCw } from "lucide-react";
import { generateText } from "@/lib/ai/aiFillClient";
import { DEFAULT_PROMPTS, type PromptVars, type PromptKey } from "@/lib/gemini/prompts";
import { useSettings } from "@/hooks/useSettings";
import { cn } from "@/lib/utils";
import { AI_DRAFT_LABEL } from "@/lib/ai/sourcePolicy";

interface AISuggestionProps {
  promptKey: PromptKey;
  vars: PromptVars;
  onResult: (result: string) => void;
  label?: string;
  className?: string;
  inline?: boolean;
}

export function AISuggestion({
  promptKey,
  vars,
  onResult,
  label,
  className,
  inline = true,
}: AISuggestionProps) {
  const { getSetting } = useSettings();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);

  const generate = async () => {
    const enabled = getSetting("ai_enabled", true);

    if (!enabled) {
      setError("AI features are disabled in Settings.");
      return;
    }

    setLoading(true);
    setError(null);
    try {
      if (promptKey === "summaryBox") {
        setError("Fact summaries require source quotes. Use Update from notice instead.");
        return;
      }
      const promptFn = DEFAULT_PROMPTS[promptKey];
      const prompt = promptFn(vars);
      // No key, no provider: the ai-fill Edge Function holds both.
      const result = await generateText(prompt, `ai-suggestion:${promptKey}`);
      setPreview(result.trim());
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={cn("flex flex-col gap-1", className)}>
      <button
        type="button"
        onClick={generate}
        disabled={loading}
        className={cn(
          "inline-flex items-center gap-1.5 text-xs font-medium transition-colors disabled:opacity-50",
          inline
            ? "text-purple-600 hover:text-purple-700"
            : "rounded bg-purple-50 px-3 py-1.5 text-purple-700 hover:bg-purple-100"
        )}
      >
        {loading ? (
          <Loader2 size={12} className="animate-spin" />
        ) : (
          <Sparkles size={12} />
        )}
        {label || "✨ AI Suggest"}
      </button>
      {error && <p className="text-xs text-red-600">{error}</p>}
      {preview && (
        <div role="dialog" aria-label="AI draft review" className="mt-2 space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-3">
          <p className="text-xs font-semibold text-amber-900">{AI_DRAFT_LABEL}</p>
          <pre className="max-h-48 overflow-auto whitespace-pre-wrap text-xs text-slate-800">{preview}</pre>
          <div className="flex gap-2">
            <button type="button" onClick={() => setPreview(null)} className="rounded border border-slate-300 px-2 py-1 text-xs text-slate-600">Discard</button>
            <button type="button" onClick={() => { onResult(preview); setPreview(null); }} className="rounded bg-amber-700 px-2 py-1 text-xs font-medium text-white">Accept reviewed draft</button>
          </div>
        </div>
      )}
    </div>
  );
}
