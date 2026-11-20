/**
 * verifyMode.ts — V1 (owner batch 12), the pure half of slice B1 from
 * docs/design/verify-mode.md.
 *
 * The panel these helpers feed shows the five stored fact groups next to ONE
 * "Open official source" link, so a verifier compares the record against the
 * notice without switching tabs. Everything here is a pure function of form
 * state: no reads, no writes, no network, no database. The single write in the
 * whole slice is the editor's existing setExamVerification call, reached only
 * through the panel's one button (see VerifyModePanel).
 *
 * Rules this file encodes:
 *  – A fact group with no stored data gets NO checkbox and blocks nothing: an
 *    editor cannot confirm a vacancy figure the record does not hold.
 *  – The source link is only rendered for http(s) targets. A stored
 *    "javascript:" or other scheme yields null, so a bad field cannot become a
 *    live script link in the CMS (see officialSourceHref).
 *  – Blockers are reported in the order the human hits them: the existing
 *    verifyBlockReasons list first (data/permission/unsaved), then the ticks.
 */

import { validDates } from "./verification";

export type VerifyFactKey = "dates" | "vacancy" | "fee" | "eligibility" | "selection";

export interface VerifyFact {
  key: VerifyFactKey;
  label: string;
  /** What the record currently holds, in one line. null = nothing stored. */
  summary: string | null;
  /** false = nothing to confirm, so no tick is required. */
  filled: boolean;
  /** Where the editor fills it, for the "not filled" hint. */
  where: string;
}

export interface VerifyFactsInput {
  dates: { date?: string | null; label?: string | null }[] | null | undefined;
  vacancy: string | number | null | undefined;
  fee: Record<string, unknown> | null | undefined;
  eligibility: Record<string, unknown> | null | undefined;
  /** isSelectionAnswered(form.selectionModel) — the same predicate the publish gate uses. */
  selectionAnswered: boolean;
}

function definedKeys(obj: Record<string, unknown> | null | undefined): string[] {
  if (!obj || typeof obj !== "object") return [];
  return Object.keys(obj).filter((k) => {
    const v = (obj as Record<string, unknown>)[k];
    return v !== null && v !== undefined && !(typeof v === "string" && v.trim() === "");
  });
}

/** The five reader-visible fact groups, in the order the decision is made. */
export function buildVerifyFacts(i: VerifyFactsInput): VerifyFact[] {
  const dates = validDates((i.dates ?? []) as { date?: string | null }[]);
  const vacancyRaw = typeof i.vacancy === "number" ? String(i.vacancy) : (i.vacancy ?? "").trim();
  const vacancyNum = Number(vacancyRaw);
  const hasVacancy = vacancyRaw !== "" && Number.isFinite(vacancyNum) && vacancyNum > 0;
  const feeKeys = definedKeys(i.fee);
  const eligKeys = definedKeys(i.eligibility);

  return [
    {
      key: "dates",
      label: "Important dates",
      summary: dates.length === 0 ? null : `${dates.length} date${dates.length === 1 ? "" : "s"} recorded (${dates[0]}${dates.length > 1 ? " …" : ""})`,
      filled: dates.length > 0,
      where: "Dates & Status tab",
    },
    {
      key: "vacancy",
      label: "Vacancy",
      summary: hasVacancy ? `${vacancyNum} post${vacancyNum === 1 ? "" : "s"}` : null,
      filled: hasVacancy,
      where: "Dates & Status tab",
    },
    {
      key: "fee",
      label: "Application fee",
      summary: feeKeys.length === 0 ? null : `${feeKeys.length} fee group${feeKeys.length === 1 ? "" : "s"} recorded`,
      filled: feeKeys.length > 0,
      where: "Dates & Status tab",
    },
    {
      key: "eligibility",
      label: "Eligibility",
      summary: eligKeys.length === 0 ? null : `${eligKeys.length} eligibility field${eligKeys.length === 1 ? "" : "s"} recorded`,
      filled: eligKeys.length > 0,
      where: "Dates & Status tab",
    },
    {
      key: "selection",
      label: "Selection",
      summary: i.selectionAnswered ? "How candidates are selected is answered" : null,
      filled: i.selectionAnswered,
      where: "Identity tab",
    },
  ];
}

/**
 * A stored official website as a safe absolute http(s) URL, or null.
 * Prefixes a bare domain with https:// and refuses every other scheme, so the
 * panel can never render a javascript:/data: target as a clickable link.
 */
export function officialSourceHref(raw: string | null | undefined): string | null {
  const s = (raw ?? "").trim();
  if (!s) return null;
  const scheme = s.match(/^([a-z][a-z0-9+.-]*):/i);
  if (scheme && !/^https?$/i.test(scheme[1])) return null;
  const candidate = scheme ? s : `https://${s}`;
  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    return null;
  }
  if (!/^https?:$/.test(url.protocol)) return null;
  if (!url.hostname.includes(".")) return null; // "https://localhost" is not an official source
  return url.toString();
}

/** The fact groups that must be ticked before Verify is allowed. */
export function requiredTicks(facts: readonly VerifyFact[]): VerifyFactKey[] {
  return facts.filter((f) => f.filled).map((f) => f.key);
}

export interface VerifyGateState {
  canVerify: boolean;
  /** Everything still standing in the way, human order: data/permission first. */
  blockers: string[];
  ticksNeeded: number;
  ticksDone: number;
}

/**
 * The ONE gate the panel's button reads. `reasons` is verifyBlockReasons(...)
 * computed by the editor from live form state — this function never re-derives
 * those rules, it only adds the tick requirement on top.
 */
export function verifyGateState(input: {
  facts: readonly VerifyFact[];
  ticked: Readonly<Record<string, boolean>>;
  reasons: readonly string[];
  alreadyVerified: boolean;
}): VerifyGateState {
  const needed = requiredTicks(input.facts);
  const done = needed.filter((k) => input.ticked[k] === true);
  const blockers: string[] = [...input.reasons];
  if (needed.length === 0) {
    blockers.push("Nothing is stored to compare against the notice yet");
  } else if (done.length < needed.length) {
    const missing = needed.length - done.length;
    blockers.push(`Tick ${missing} more fact group${missing === 1 ? "" : "s"} you checked against the notice`);
  }
  if (input.alreadyVerified) blockers.push("Already verified — remove the verification first to re-verify");
  return {
    canVerify: blockers.length === 0,
    blockers,
    ticksNeeded: needed.length,
    ticksDone: done.length,
  };
}

/** Where "Next in the queue" goes: the existing triage list, never a new route.
 *  The path is the one src/router/index.tsx already registers (NeedsVerificationPage). */
export const VERIFY_QUEUE_HREF = "/needs-verification";
