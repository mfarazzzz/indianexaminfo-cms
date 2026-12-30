import React, { useEffect, useState } from "react";
import { flagOn } from "@/config/featureFlags";
import { RadarInbox } from "./RadarInbox";
import { RadarControls } from "./RadarControls";
import { buildFixtureInbox } from "@/lib/bulletin/radar/fixtures";
import { addManualLead, manualLeadCandidate, type ManualLeadInput } from "@/lib/bulletin/radar/manualLead";
import { isDuplicateLead } from "@/lib/bulletin/radar/leadIntake.mjs";
import {
  addRadarManualLead,
  dismissRadarItem,
  dryRunRadarNow,
  loadRadarInboxData,
  markRadarVisited,
  RadarTablesAbsentError,
  reviewRadarChange,
  setRadarCollectionEnabled,
  setRadarDryRun,
  setRadarKillSwitch,
  setRadarSourceEnabled,
  type RadarDryRunResponse,
} from "@/services/radarService";
import type { RadarChange, RadarInboxData, RadarItem, RadarSettings } from "@/lib/bulletin/radar/types";

type Mode = "fixtures" | "loading" | "live";

export function BulletinRadarPage() {
  const [data, setData] = useState<RadarInboxData>(() => buildFixtureInbox());
  const [mode, setMode] = useState<Mode>("fixtures");
  const [banner, setBanner] = useState("Offline fixture mode. RADAR_LIVE is OFF; no database or Edge call is made.");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const live = mode === "live";

  useEffect(() => {
    if (!flagOn("RADAR_LIVE")) return;
    let active = true;
    setMode("loading");
    setBanner("Checking the live radar tables. No collection is started.");
    void loadRadarInboxData().then((next) => {
      if (!active) return;
      setData(next);
      setMode("live");
      setBanner("Live radar tables connected. Controls use permission-checked RPCs; nothing starts automatically.");
      markRadarVisited();
    }).catch((cause) => {
      if (!active) return;
      setMode("fixtures");
      setBanner(cause instanceof RadarTablesAbsentError
        ? "Live radar tables are absent. Showing saved fixtures; no live read/write is possible."
        : "Live radar loading failed. Showing saved fixtures; the error is shown below.");
      setError(cause instanceof Error ? cause.message : "Live radar loading failed.");
    });
    return () => { active = false; };
  }, []);

  const reload = async () => {
    const next = await loadRadarInboxData();
    setData(next);
    markRadarVisited();
  };

  const perform = async (key: string, action: () => Promise<void>) => {
    setBusy(key);
    setError("");
    try {
      await action();
      if (live) await reload();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The radar action failed.");
      throw cause;
    } finally {
      setBusy(null);
    }
  };

  const dismiss = (item: RadarItem) => {
    if (live) {
      void perform("dismiss", () => dismissRadarItem(item.id)).catch(() => undefined);
      return;
    }
    setData((current) => ({
      ...current,
      items: current.items.map((entry) => entry.fingerprint === item.fingerprint ? { ...entry, status: "dismissed" } : entry),
      dismissedFingerprints: current.dismissedFingerprints.includes(item.fingerprint) ? current.dismissedFingerprints : [...current.dismissedFingerprints, item.fingerprint],
    }));
  };

  const review = (change: RadarChange) => {
    if (live) {
      void perform("review", () => reviewRadarChange(change.id, "reviewed")).catch(() => undefined);
      return;
    }
    setData((current) => ({
      ...current,
      changes: current.changes.map((entry) => entry.id === change.id ? { ...entry, status: "reviewed" } : entry),
    }));
  };

  const addLead = async (input: ManualLeadInput): Promise<"added" | "merged"> => {
    const candidate = manualLeadCandidate(input, data.sources);
    const duplicate = isDuplicateLead(data.items, candidate, { matchByLink: Boolean(input.url?.trim()) });
    if (live) {
      await perform("lead", async () => { await addRadarManualLead(input, data.sources); });
      return duplicate ? "merged" : "added";
    }
    setData((current) => ({
      ...current,
      items: addManualLead(current.items, candidate, {
        pages: current.existingPages,
        dismissedFingerprints: current.dismissedFingerprints,
        matchByLink: Boolean(input.url?.trim()),
      }),
    }));
    return duplicate ? "merged" : "added";
  };

  const patchSettings = (patch: Partial<RadarSettings>) => setData((current) => ({ ...current, settings: { ...current.settings, ...patch } }));

  const killSwitch = (enabled: boolean) => live
    ? perform("kill", () => setRadarKillSwitch(enabled))
    : (patchSettings({ killSwitch: enabled }), Promise.resolve());
  const collection = (enabled: boolean) => live
    ? perform("collection", () => setRadarCollectionEnabled(enabled))
    : (patchSettings({ collectionEnabled: enabled }), Promise.resolve());
  const dryRun = (enabled: boolean) => live
    ? perform("dry-run-setting", () => setRadarDryRun(enabled))
    : (patchSettings({ dryRun: enabled }), Promise.resolve());
  const source = (sourceId: string, enabled: boolean) => live
    ? perform("source", () => setRadarSourceEnabled(sourceId, enabled))
    : (setData((current) => ({ ...current, sources: current.sources.map((entry) => entry.id === sourceId ? { ...entry, enabled } : entry) })), Promise.resolve());
  const dryRunNow = async (sourceIds: string[]): Promise<RadarDryRunResponse> => {
    if (!live) return { ok: true, wrote: false, requestCount: 0, itemCount: 0, items: [], sources: [] };
    setBusy("dry-run");
    setError("");
    try {
      return await dryRunRadarNow(sourceIds);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The dry run failed.");
      throw cause;
    } finally {
      setBusy(null);
    }
  };

  return (
    <div>
      <p className="mb-4 border-l-2 border-amber-200 bg-amber-50/60 px-3 py-2 text-xs text-amber-800">{banner}</p>
      {error && <p role="alert" className="mb-4 rounded border border-red-200 bg-red-50 p-3 text-xs text-red-800">{error}</p>}
      <RadarControls
        data={data}
        live={live}
        busy={busy}
        onKillSwitch={killSwitch}
        onCollection={collection}
        onDryRun={dryRun}
        onSource={source}
        onDryRunNow={dryRunNow}
      />
      <div className="mt-4">
        <RadarInbox data={data} onDismiss={dismiss} onReviewChange={review} onAddLead={addLead} />
      </div>
    </div>
  );
}
