import { describe, expect, it, vi } from "vitest";
import { runProviderChain, type ChainProvider } from "./providerChain";

const providers: ChainProvider[] = [
  { provider: "groq", model: "m1", providerId: "p1" },
  { provider: "gemini", model: "m2", providerId: "p2" },
];
const answer = { content: { fields: {}, dates: [{ date: "2026-11-27" }] }, issues: [] };

function opts(over: Record<string, unknown> = {}) {
  return {
    providers,
    distinctDates: 1,
    signal: new AbortController().signal,
    call: vi.fn(async () => ({})),
    validate: vi.fn(() => answer),
    log: vi.fn(async () => {}),
    health: vi.fn(async () => {}),
    backoffMs: 0,
    ...over,
  };
}

describe("real AI provider fallback chain", () => {
  it("tries the next provider after an exhausted/failing provider", async () => {
    const call = vi.fn()
      .mockRejectedValueOnce(Object.assign(new Error("groq returned 429"), { status: 429 }))
      .mockResolvedValueOnce({ ok: true });
    const result = await runProviderChain(opts({ call }));
    expect(call.mock.calls.map(([p]) => p.provider)).toEqual(["groq", "gemini"]);
    expect(result).toMatchObject({ kind: "success", provider: { provider: "gemini" } });
  });

  it("returns a clear all-provider error and never a partial answer", async () => {
    const call = vi.fn().mockRejectedValue(new Error("provider unavailable"));
    const health = vi.fn(async () => {});
    const result = await runProviderChain(opts({ call, health }));
    expect(result).toEqual({ kind: "error", message: "provider unavailable" });
    expect(health.mock.calls.every(([, used]) => used === false)).toBe(true);
    expect(result).not.toHaveProperty("answer");
  });

  it("falls back from a thin answer and returns the better provider", async () => {
    const call = vi.fn()
      .mockResolvedValueOnce({ thin: true })
      .mockResolvedValueOnce({ good: true });
    const validate = vi.fn()
      .mockReturnValueOnce({ content: { dates: [] }, issues: [] })
      .mockReturnValueOnce(answer);
    const result = await runProviderChain(opts({ call, validate, distinctDates: 3 }));
    expect(call).toHaveBeenCalledTimes(2);
    expect(result).toMatchObject({ kind: "success", provider: { provider: "gemini" } });
  });
});
