import { normalizeUrl } from "./core.mjs";

const PILLARS = new Set(["government-exam", "entrance-exam", "board-exam", "university-exam"]);

export interface RadarPrefill {
  sourceUrl: string;
  title: string;
  pillar: string | null;
  type: string | null;
}

/** Query prefill only. This never creates, verifies or publishes anything. */
export function radarPrefillFrom(params: URLSearchParams): RadarPrefill {
  const rawUrl = (params.get("sourceUrl") ?? "").trim();
  let sourceUrl = "";
  try {
    const parsed = new URL(rawUrl);
    if (["http:", "https:"].includes(parsed.protocol) && !parsed.username && !parsed.password) {
      sourceUrl = normalizeUrl(rawUrl).slice(0, 2048);
    }
  } catch { /* reject malformed or unsafe URLs */ }
  const title = (params.get("title") ?? "").trim().slice(0, 240);
  const rawPillar = params.get("pillar");
  const pillar = rawPillar && PILLARS.has(rawPillar) ? rawPillar : null;
  const type = (params.get("radarType") ?? "").trim().slice(0, 40) || null;
  return { sourceUrl, title, pillar, type };
}
