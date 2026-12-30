// Types for leadIntake.mjs (mirrors core.d.mts convention). Facts-only lead intake.
import type { RadarCandidate, RadarItem } from "./types";

export interface LeadDuplicateOptions {
  now?: string;
  matchByLink?: boolean;
}

export interface LeadStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export declare function isDuplicateLead(
  items: RadarItem[],
  candidate: RadarCandidate,
  options?: LeadDuplicateOptions,
): boolean;

export declare function readLeadsToday(now?: Date, storage?: LeadStorage | null): number;

export declare function bumpLeadsToday(now?: Date, storage?: LeadStorage | null): number;
