import React, { useState } from "react";
import { RadarInbox } from "./RadarInbox";
import { buildFixtureInbox } from "@/lib/bulletin/radar/fixtures";
import type { RadarChange, RadarInboxData, RadarItem } from "@/lib/bulletin/radar/types";

/**
 * Offline P2 screen. It reads only the saved real P1 snapshots and keeps actions
 * in local state. No Supabase query, collector, schedule or write is reachable.
 */
export function BulletinRadarPage() {
  const [data, setData] = useState<RadarInboxData>(() => buildFixtureInbox());

  const dismiss = (item: RadarItem) => {
    setData((current) => ({
      ...current,
      items: current.items.map((entry) => entry.fingerprint === item.fingerprint
        ? { ...entry, status: "dismissed" }
        : entry),
      dismissedFingerprints: current.dismissedFingerprints.includes(item.fingerprint)
        ? current.dismissedFingerprints
        : [...current.dismissedFingerprints, item.fingerprint],
    }));
  };

  const review = (change: RadarChange) => {
    setData((current) => ({
      ...current,
      changes: current.changes.map((entry) => entry.id === change.id
        ? { ...entry, status: "reviewed" }
        : entry),
    }));
  };

  return (
    <div>
      <p className="mb-4 border-l-2 border-amber-200 bg-amber-50/60 px-3 py-2 text-xs text-amber-800">
        Offline fixture mode. Saved real source snapshots plus fake page/traffic fixtures; no collection, database read/write, schedule or publish action is active. The P1 live probe found zero traffic rows, so real traffic ranking is unavailable.
      </p>
      <RadarInbox data={data} onDismiss={dismiss} onReviewChange={review} />
    </div>
  );
}
