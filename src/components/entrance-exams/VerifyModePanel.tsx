/**
 * VerifyModePanel — V1 (owner batch 12), slice B1 of docs/design/verify-mode.md,
 * inside the exam editor and behind FEATURE_FLAGS.VERIFY_MODE (default OFF).
 *
 * What it is: the ONE screen a verification decision needs. The official source
 * link, the five stored fact groups with a tick each, and one button. It removes
 * the tab-switching the design measured; it adds no fetch, no extractor and no
 * new table.
 *
 * What it is NOT (the constraints the design put on this slice):
 *  – It never verifies anything by itself. There is no effect, no auto-submit, no
 *    "verify all". The only write is `onVerify`, wired by the editor to its
 *    existing handleVerifyToggle -> setExamVerification, so assertPermission and
 *    trg_enforce_exam_verify stay exactly where they are.
 *  – It never mutates the record. Ticks are local component state and vanish when
 *    the route changes; nothing is persisted, so a tick can never be mistaken for
 *    a stored confirmation.
 *  – A fact group with nothing stored gets no checkbox: there is nothing to
 *    compare, so it blocks nothing (verifyGateState encodes that).
 */
import { useState } from "react";
import { ShieldCheck, ExternalLink, ArrowRight, CheckCircle2, Circle } from "lucide-react";
import type { VerifyFact } from "@/lib/exams/verifyMode";
import { officialSourceHref, verifyGateState } from "@/lib/exams/verifyMode";

interface Props {
  facts: readonly VerifyFact[];
  /** form.officialWebsite — rendered as a link only when it is a safe http(s) URL. */
  officialWebsite: string;
  /** verifyBlockReasons(...) from the editor: data, permission and unsaved state. */
  reasons: readonly string[];
  /** The stored stamp (exams.verified_at) or null. */
  verifiedAt: string | null;
  busy: boolean;
  /** MUST be the editor's existing verify path. Called on click only. */
  onVerify: () => void;
  /** Where "Next in the queue" goes (defaults to the triage route). */
  nextHref: string;
}

export function VerifyModePanel({ facts, officialWebsite, reasons, verifiedAt, busy, onVerify, nextHref }: Props) {
  const [ticked, setTicked] = useState<Record<string, boolean>>({});

  const alreadyVerified = Boolean(verifiedAt);
  const source = officialSourceHref(officialWebsite);
  const gate = verifyGateState({ facts, ticked, reasons, alreadyVerified });
  const firstBlocker = gate.blockers[0] ?? null;

  return (
    <section
      aria-label="Verify mode"
      data-testid="verify-mode-panel"
      className="mb-3 rounded-lg border border-slate-200 bg-white"
    >
      <div className="flex items-center gap-2 border-b border-slate-100 px-3 py-2">
        <ShieldCheck size={14} className={alreadyVerified ? "text-emerald-600" : "text-slate-400"} />
        <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Verify mode</span>
        <span className="text-[11px] text-slate-400" data-testid="verify-mode-progress">
          {gate.ticksDone} of {gate.ticksNeeded} fact groups checked
        </span>
        {alreadyVerified && (
          <span className="text-[11px] font-medium text-emerald-700" data-testid="verify-mode-stamp">
            Verified {new Date(verifiedAt as string).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
          </span>
        )}
        <a
          href={nextHref}
          className="ml-auto inline-flex items-center gap-1 text-[11px] font-medium text-blue-700 hover:underline"
          data-testid="verify-mode-next"
          title="Open the existing verification queue"
        >
          Next in queue <ArrowRight size={11} />
        </a>
      </div>

      <div className="px-3 py-2">
        {/* 1. the source. A stored value that is not an http(s) URL is shown as text,
            never as a link — a bad field must not become a live target. */}
        <div className="mb-2 flex items-center gap-2 text-[12px]">
          <span className="text-slate-500">Official source:</span>
          {source ? (
            <a
              href={source}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-medium text-blue-700 hover:underline"
              data-testid="verify-mode-source"
            >
              Open official source <ExternalLink size={11} />
            </a>
          ) : (
            <span className="text-amber-700" data-testid="verify-mode-source-missing">
              {officialWebsite.trim() ? `Stored value is not a usable link: ${officialWebsite.trim()}` : "No official website on this record"}
            </span>
          )}
        </div>

        {/* 2. the stored facts the reader sees, one tick each. */}
        <ul className="divide-y divide-slate-50" data-testid="verify-mode-facts">
          {facts.map((f) => (
            <li key={f.key} className="flex items-start gap-2 py-1.5" data-testid={`verify-mode-fact-${f.key}`}>
              {f.filled ? (
                <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-2">
                  <input
                    type="checkbox"
                    className="mt-0.5"
                    checked={ticked[f.key] === true}
                    onChange={(e) => setTicked((prev) => ({ ...prev, [f.key]: e.target.checked }))}
                    data-testid={`verify-mode-tick-${f.key}`}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[12px] font-medium text-slate-700">{f.label}</span>
                    <span className="block text-[11px] text-slate-500">{f.summary}</span>
                  </span>
                </label>
              ) : (
                <div className="flex min-w-0 flex-1 items-start gap-2 text-slate-400">
                  <Circle size={12} className="mt-1 shrink-0" aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[12px] font-medium">{f.label}</span>
                    <span className="block text-[11px]" data-testid={`verify-mode-empty-${f.key}`}>
                      Nothing stored — fill it on the {f.where}, then verify
                    </span>
                  </span>
                </div>
              )}
              {f.filled && ticked[f.key] === true && (
                <CheckCircle2 size={12} className="mt-1 shrink-0 text-emerald-600" aria-hidden />
              )}
            </li>
          ))}
        </ul>

        {/* 3. one button, and the reason it is off. */}
        <div className="mt-2 flex items-center gap-2 border-t border-slate-100 pt-2">
          <button
            type="button"
            data-testid="verify-mode-submit"
            disabled={!gate.canVerify || busy}
            onClick={onVerify}
            title={
              gate.canVerify
                ? "Runs the existing verification call — permission asserted by the service, then the database trigger"
                : `Blocked: ${firstBlocker}`
            }
            className="rounded bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            Mark verified
          </button>
          {firstBlocker && (
            <span className="text-[11px] text-amber-700" data-testid="verify-mode-blocker">
              {firstBlocker}
            </span>
          )}
        </div>
        <p className="mt-1 text-[10px] leading-snug text-slate-400">
          Ticking is a local checklist: it saves nothing. Only “Mark verified” writes, and it calls the same
          verification service the header control uses.
        </p>
      </div>
    </section>
  );
}
