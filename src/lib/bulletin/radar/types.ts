export type RadarSourceKind = "official" | "news" | "aggregator";
export type RadarUsability = "usable" | "conditional" | "intermittent" | "unusable";
export type RadarItemType =
  | "new_vacancy"
  | "exam_notification"
  | "admit_card"
  | "answer_key"
  | "result"
  | "date_change"
  | "corrigendum"
  | "notice_withdrawn"
  | "other";
export type RadarPageKind = "exam" | "vacancy";
export type RadarChangeType =
  | "result"
  | "admit_card"
  | "answer_key"
  | "date_change"
  | "corrigendum"
  | "notice_withdrawn"
  | "link_dead";
export type RadarItemStatus = "new" | "seen" | "handled" | "dismissed";
export type RadarChangeStatus = "new" | "reviewed" | "dismissed" | "applied";

export interface RadarSource {
  id: string;
  name: string;
  kind: RadarSourceKind;
  region: string;
  body: string;
  url: string;
  feedUrl?: string | null;
  checkEveryHours: number;
  enabled: boolean;
  usability: RadarUsability;
  robots?: {
    status: number | null;
    disallowAll: boolean;
    applicableRules?: string[];
  };
  terms?: {
    status: number | null;
    url?: string;
    explicitProhibition?: boolean;
  };
  lastCheckedAt?: string | null;
}

export interface RadarCandidate {
  sourceId: string;
  sourceKind: RadarSourceKind;
  sourceName: string;
  sourceBody: string;
  sourceRegion: string;
  title: string;
  link: string;
  publishedAt?: string | null;
  deadline?: string | null;
  official?: boolean;
}

export interface RadarItemSource {
  sourceId: string;
  sourceKind: RadarSourceKind;
  sourceName: string;
  sourceBody: string;
  sourceRegion: string;
  title: string;
  link: string;
  publishedAt?: string | null;
  isOfficial: boolean;
}

export interface ExistingPage {
  id: string;
  kind: RadarPageKind;
  slug: string;
  name: string;
  pillar: string;
  region?: string | null;
  officialUrl?: string | null;
  published: boolean;
  verified: boolean;
  clicks?: number;
}

export interface RadarMatch {
  pageId: string;
  pageKind: RadarPageKind;
  confidence: number;
  reasons: string[];
}

export interface RadarItem {
  id: string;
  fingerprint: string;
  title: string;
  link: string;
  publishedAt?: string | null;
  deadline?: string | null;
  type: RadarItemType;
  bodyName?: string | null;
  pillar: string;
  official: boolean;
  usefulnessScore: number;
  status: RadarItemStatus;
  firstSeenAt: string;
  lastSeenAt: string;
  sources: RadarItemSource[];
  match?: RadarMatch | null;
}

export interface RadarDateFact {
  label: string;
  value: string;
}

export interface RadarLinkFact {
  label: string;
  url: string;
}

export interface RadarPageFacts {
  dates: RadarDateFact[];
  links: RadarLinkFact[];
  status: "live" | "dead";
}

export interface RadarChange {
  id: string;
  itemId?: string | null;
  pageId: string;
  pageKind: RadarPageKind;
  pageName: string;
  type: RadarChangeType;
  fieldName: string;
  previousValue?: string | null;
  nextValue?: string | null;
  evidenceUrl: string;
  official: boolean;
  status: RadarChangeStatus;
  createdAt: string;
}

export interface RadarSettings {
  killSwitch: boolean;
  dryRun: boolean;
  collectionEnabled: boolean;
  dailyRequestBudget: number;
  perRunRequestBudget: number;
  dailyItemCap: number;
  maxSourcesPerRun: number;
  maxRuntimeSeconds: number;
  minIntervalMs: number;
}

export interface RadarSourceRun {
  sourceId: string;
  status: "ok" | "skipped" | "timeout" | "http_error" | "parse_error" | "budget_exhausted" | "killed";
  httpStatus?: number | null;
  requestCount: number;
  itemCount: number;
  errorCode?: string | null;
  errorMessage?: string | null;
  durationMs: number;
}

export interface RadarRun {
  id: string;
  startedAt: string;
  finishedAt?: string | null;
  status: "running" | "ok" | "partial" | "budget_exhausted" | "quota_exhausted" | "killed" | "failed";
  dryRun: boolean;
  killSwitch: boolean;
  baseline: boolean;
  requestCount: number;
  itemCount: number;
  baselineItemCount: number;
  errorCount: number;
  budgetExhausted: boolean;
  sources: RadarSourceRun[];
}

export interface RadarFixtureResponse {
  ok: boolean;
  status: number;
  url: string;
  contentType: string;
  text: string;
}

export interface RadarPageSnapshot {
  pageKind: RadarPageKind;
  pageId: string;
  officialUrl: string;
  factsHash: string;
  facts: RadarPageFacts;
  httpStatus: number | null;
  checkedAt: string;
}

export interface RadarWatchResult {
  run: RadarRun;
  changes: RadarChange[];
  snapshots: RadarPageSnapshot[];
}

export interface RadarCollectResult {
  run: RadarRun;
  items: RadarItem[];
  dismissedFingerprints: string[];
}

export interface RadarInboxData {
  items: RadarItem[];
  changes: RadarChange[];
  runs: RadarRun[];
  sources: RadarSource[];
  dismissedFingerprints: string[];
  lastVisitAt: string;
  baselineComplete: boolean;
  existingPages: ExistingPage[];
  trafficAvailable: boolean;
  settings: RadarSettings;
  requestsUsedToday: number;
}
