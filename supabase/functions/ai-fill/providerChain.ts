import { isLowYield, lowYieldDetail, lowYieldLog, type Issue } from "./templates.ts";

export interface ChainProvider {
  provider: string;
  model: string;
  providerId: string | null;
}

export interface ValidatedAnswer<T = unknown> {
  content: T;
  issues: Issue[];
}

export type ProviderChainResult<T = unknown, P extends ChainProvider = ChainProvider> =
  | { kind: "success"; answer: ValidatedAnswer<T>; provider: P }
  | { kind: "low_yield"; answer: ValidatedAnswer<T>; provider: P; rows: number; distinctDates: number }
  | { kind: "error"; message: string };

export interface ProviderChainOptions<T = unknown, P extends ChainProvider = ChainProvider> {
  providers: P[];
  distinctDates: number;
  signal: AbortSignal;
  call: (provider: P, signal: AbortSignal) => Promise<unknown>;
  validate: (parsed: unknown) => ValidatedAnswer<T>;
  log: (provider: P, status: "success" | "error", detail: string | null, latencyMs: number) => Promise<void>;
  health: (provider: P, used: boolean, error: string | null) => Promise<void>;
  backoffMs?: number;
}

/** The real template-path fallback loop, isolated from Deno, Supabase and the network. */
export async function runProviderChain<T = unknown, P extends ChainProvider = ChainProvider>(opts: ProviderChainOptions<T, P>): Promise<ProviderChainResult<T, P>> {
  let lastMessage = "AI could not read that notice.";
  let bestLow: { rows: number; answer: ValidatedAnswer<T>; provider: P } | null = null;
  const started = Date.now();
  for (let index = 0; index < opts.providers.length; index++) {
    const provider = opts.providers[index];
    const attemptStart = Date.now();
    try {
      const parsed = await opts.call(provider, opts.signal);
      const answer = opts.validate(parsed);
      const rows = ((answer.content as { dates?: unknown[] })?.dates ?? []).length;
      if (isLowYield(opts.distinctDates, rows)) {
        if (!bestLow || rows > bestLow.rows) bestLow = { rows, answer, provider };
        await opts.log(provider, "error", lowYieldLog(rows, opts.distinctDates), Date.now() - attemptStart);
        if (index < opts.providers.length - 1) continue;
        break;
      }
      await opts.log(provider, "success", null, Date.now() - started);
      await opts.health(provider, true, null);
      return { kind: "success", answer, provider };
    } catch (error) {
      const aborted = opts.signal.aborted;
      const name = (error as { name?: string })?.name;
      const perAttemptTimeout = !aborted && (name === "TimeoutError" || name === "AbortError");
      const status = (error as { status?: number })?.status;
      const body = (error as { body?: string })?.body ?? "";
      lastMessage = aborted || perAttemptTimeout ? "timed out" : error instanceof Error ? error.message : String(error);
      const detail = body ? `${lastMessage}: ${body}` : lastMessage;
      await opts.log(provider, "error", detail.slice(0, 500), Date.now() - attemptStart);
      await opts.health(provider, false, detail.slice(0, 500));
      if (aborted) break;
      if (status === 429 && !perAttemptTimeout && opts.backoffMs) {
        await new Promise((resolve) => setTimeout(resolve, Math.max(0, opts.backoffMs)));
      }
    }
  }
  if (bestLow) {
    await opts.log(bestLow.provider, "success", lowYieldLog(bestLow.rows, opts.distinctDates), Date.now() - started);
    await opts.health(bestLow.provider, true, null);
    return {
      kind: "low_yield",
      answer: {
        content: bestLow.answer.content,
        issues: [...bestLow.answer.issues, { field: "dates", reason: "low_yield", detail: lowYieldDetail(bestLow.rows, opts.distinctDates) }],
      },
      provider: bestLow.provider,
      rows: bestLow.rows,
      distinctDates: opts.distinctDates,
    };
  }
  return { kind: "error", message: lastMessage };
}
