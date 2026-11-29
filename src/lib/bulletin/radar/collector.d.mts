import type {
  ExistingPage,
  RadarCollectResult,
  RadarFixtureResponse,
  RadarItem,
  RadarPageSnapshot,
  RadarSettings,
  RadarSource,
  RadarWatchResult,
} from "./types";

export function collectSources(options: {
  sources: RadarSource[];
  fetchImpl?: (url: string) => Promise<RadarFixtureResponse>;
  sleepImpl?: (ms: number) => Promise<void>;
  settings?: Partial<RadarSettings>;
  isKillSwitch?: () => boolean;
  now?: string;
  runId?: string;
  requestsUsedToday?: number;
  existingPages?: ExistingPage[];
  previousItems?: RadarItem[];
  dismissedFingerprints?: string[];
}): Promise<RadarCollectResult>;

export function watchPages(options: {
  pages: ExistingPage[];
  fetchImpl?: (url: string) => Promise<RadarFixtureResponse>;
  sleepImpl?: (ms: number) => Promise<void>;
  settings?: Partial<RadarSettings>;
  isKillSwitch?: () => boolean;
  now?: string;
  runId?: string;
  requestsUsedToday?: number;
  previousSnapshots?: RadarPageSnapshot[];
  limit?: number;
  pageCheckEveryHours?: number;
}): Promise<RadarWatchResult>;
