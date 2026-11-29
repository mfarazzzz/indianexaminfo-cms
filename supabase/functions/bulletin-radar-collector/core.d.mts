import type {
  ExistingPage,
  RadarCandidate,
  RadarChange,
  RadarItem,
  RadarItemType,
  RadarPageFacts,
} from "./types";

export function decodeEntities(value: unknown): string;
export function cleanText(value: unknown): string;
export function absoluteUrl(base: string, href: string): string;
export function normalizeUrl(value: string): string;
export function normalizeTitle(value: string): string;
export function titleCore(value: string): string;
export function bodyName(value: string): string;
export function guessPillar(sourceBody: string, title: string): string;
export function distinctiveTokens(value: string): string[];
export function detectType(value: string): RadarItemType;
export function isTestContent(title: string, slug?: string): boolean;
export function inferPublishedAt(title: string): string | null;
export function inferDeadline(title: string): string | null;
export function isNoiseCandidate(title: string, link: string, publishedAt: string | null | undefined, fromFeed: boolean, now?: string): boolean;
export function fingerprintFor(type: string, body: string, title: string, link?: string, publishedAt?: string): string;
export function parseFeedItems(xml: string, finalUrl: string, limit?: number): Array<{ title: string; link: string; publishedAt: string | null }>;
export function extractNoticeLinks(html: string, finalUrl: string, limit?: number): Array<{ title: string; link: string; publishedAt: string | null }>;
export function extractPageFacts(html: string, finalUrl: string): RadarPageFacts;
export function factsHash(facts: RadarPageFacts): string;
export function detectChanges(previous: RadarPageFacts | null, next: RadarPageFacts | null, page: ExistingPage, evidenceUrl: string, now?: string): RadarChange[];
export function dedupeCandidates(candidates: RadarCandidate[], options?: {
  now?: string;
  dismissedFingerprints?: string[];
  previousItems?: RadarItem[];
  baseline?: boolean;
}): RadarItem[];
export function matchExisting(item: RadarItem, pages: ExistingPage[]): RadarItem["match"];
export function usefulnessScore(item: RadarItem, match: RadarItem["match"], pages: ExistingPage[], now?: string): number;
export function sortRadarItems(items: RadarItem[]): RadarItem[];
export function rankWatchPages(pages: ExistingPage[], limit?: number): ExistingPage[];
export function officialLabel(item: RadarItem): string;
export function safeSourceError(error: unknown): { code: string; message: string };
