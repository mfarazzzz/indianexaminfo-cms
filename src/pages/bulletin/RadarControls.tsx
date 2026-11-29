import React, { useState } from "react";
import type { RadarDryRunResponse } from "@/services/radarService";
import type { RadarInboxData } from "@/lib/bulletin/radar/types";

export interface RadarControlsProps {
  data: RadarInboxData;
  live: boolean;
  busy?: string | null;
  onKillSwitch: (enabled: boolean) => Promise<void>;
  onCollection: (enabled: boolean) => Promise<void>;
  onDryRun: (enabled: boolean) => Promise<void>;
  onSource: (sourceId: string, enabled: boolean) => Promise<void>;
  onDryRunNow: (sourceIds: string[]) => Promise<RadarDryRunResponse>;
}

export function RadarControls({ data, live, busy, onKillSwitch, onCollection, onDryRun, onSource, onDryRunNow }: RadarControlsProps) {
  const [message, setMessage] = useState("");
  const [sourceIds, setSourceIds] = useState("");
  const [dryRunResult, setDryRunResult] = useState<RadarDryRunResponse | null>(null);
  const run = data.runs[0];
  const sourceRuns = run?.sources ?? [];

  const change = async (action: () => Promise<void>, success: string) => {
    setMessage("");
    try {
      await action();
      setMessage(`${success} This change is reversible.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "The control change failed.");
    }
  };

  const dryRun = async () => {
    const ids = sourceIds.split(",").map((value) => value.trim()).filter(Boolean);
    if (ids.length > 3) { setMessage("Name at most three sources for a dry run."); return; }
    setMessage("Dry run started. It returns facts only and writes nothing.");
    try {
      const result = await onDryRunNow(ids);
      setDryRunResult(result);
      setMessage(`Dry run finished: ${result.requestCount} requests, ${result.itemCount} items, ${result.sources.filter((source) => source.errorCode).length} source errors. Nothing was written.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "The dry run failed.");
    }
  };

  return (
    <section aria-label="Radar controls" className="rounded-lg border border-slate-200 bg-white p-4">
      <h2 className="text-sm font-semibold text-slate-900">Radar controls</h2>
      <p className="mt-1 text-xs text-slate-500">
        {live ? "Live controls call the proposal’s permission-checked RPCs. Nothing starts a schedule automatically." : "Fixture controls change local screen state only; no database or Edge call is made."}
      </p>

      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        <label className="rounded border border-slate-200 p-3 text-xs text-slate-700">
          <span className="flex items-center gap-2 font-semibold"><input type="checkbox" checked={data.settings.killSwitch} disabled={Boolean(busy)} onChange={(event) => void change(() => onKillSwitch(event.target.checked), event.target.checked ? "Kill switch ON: new fetches stop and no new collection write starts." : "Kill switch OFF: approved collection may resume.")} />Kill switch</span>
          <span className="mt-1 block text-slate-500">Checked before fetching, every 5 seconds, and before saving. An in-progress database write may finish. Reversible.</span>
        </label>
        <label className="rounded border border-slate-200 p-3 text-xs text-slate-700">
          <span className="flex items-center gap-2 font-semibold"><input type="checkbox" checked={data.settings.collectionEnabled} disabled={Boolean(busy)} onChange={(event) => void change(() => onCollection(event.target.checked), event.target.checked ? "Collection ON: an approved run may store radar facts when dry-run is OFF." : "Collection OFF: no scheduled run may store radar facts.")} />Collection</span>
          <span className="mt-1 block text-slate-500">Does not create a schedule. Dry-run still prevents writes.</span>
        </label>
        <label className="rounded border border-slate-200 p-3 text-xs text-slate-700">
          <span className="flex items-center gap-2 font-semibold"><input type="checkbox" checked={data.settings.dryRun} disabled={Boolean(busy)} onChange={(event) => void change(() => onDryRun(event.target.checked), event.target.checked ? "Dry-run ON: fetch and report only; no radar facts are written." : "Dry-run OFF: the next approved collection run may write radar facts.")} />Dry-run</span>
          <span className="mt-1 block text-slate-500">Default ON. Turning it OFF never publishes portal content.</span>
        </label>
      </div>

      <div className="mt-4 grid gap-2 text-xs text-slate-600 sm:grid-cols-3">
        <p>Last run: {run ? new Date(run.finishedAt ?? run.startedAt).toLocaleString("en-IN") : "none"}</p>
        <p>Last status: {run?.status ?? "none"}</p>
        <p>Daily requests: {data.requestsUsedToday} / {data.settings.dailyRequestBudget}</p>
      </div>

      {sourceRuns.length > 0 && (
        <div className="mt-3 rounded border border-slate-200 p-3 text-xs text-slate-700">
          <p className="font-semibold">Per-source results from the last run</p>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-left">
              <thead className="text-slate-500"><tr><th className="py-1 pr-3">Source</th><th className="py-1 pr-3">Requests</th><th className="py-1 pr-3">Items</th><th className="py-1 pr-3">HTTP</th><th className="py-1">Error</th></tr></thead>
              <tbody>{sourceRuns.map((source) => (
                <tr key={`${run?.id}:${source.sourceId}`} className="border-t border-slate-100">
                  <td className="py-1 pr-3">{source.sourceId}</td><td className="py-1 pr-3">{source.requestCount}</td><td className="py-1 pr-3">{source.itemCount}</td><td className="py-1 pr-3">{source.httpStatus ?? "none"}</td>
                  <td className="py-1">{source.errorCode ? `${source.errorCode}: ${source.errorMessage ?? "source error"}` : "none"}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        </div>
      )}

      <details className="mt-4 rounded border border-slate-200 p-3">
        <summary className="cursor-pointer text-xs font-semibold text-slate-700">Source on/off ({data.sources.filter((source) => source.enabled).length} on)</summary>
        <ul className="mt-2 divide-y divide-slate-100">
          {data.sources.map((source) => (
            <li key={source.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs">
              <span className="min-w-0 break-words text-slate-700">{source.name} · {source.kind} · {source.usability}</span>
              <label className="flex items-center gap-2 font-semibold text-slate-700">
                <input type="checkbox" checked={source.enabled} disabled={Boolean(busy) || source.usability === "unusable"} onChange={(event) => void change(() => onSource(source.id, event.target.checked), `${source.name} ${event.target.checked ? "enabled for approved collection" : "disabled"}.`)} />
                {source.enabled ? "On" : "Off"}
              </label>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-[11px] text-slate-500">Unusable sources stay off; a named dry run can still diagnose them.</p>
      </details>

      <div className="mt-4 rounded border border-slate-200 p-3">
        <h3 className="text-xs font-semibold text-slate-900">Dry-run now</h3>
        <p className="mt-1 text-[11px] text-slate-500">Fetches at most three enabled or named sources and returns counts, titles and links without writing.</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <input value={sourceIds} onChange={(event) => setSourceIds(event.target.value)} placeholder="Optional source IDs, comma-separated" className="min-w-0 flex-1 rounded border border-slate-200 px-3 py-2 text-xs" />
          <button type="button" onClick={() => void dryRun()} disabled={!live || busy === "dry-run"} className="rounded bg-primary px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">Run dry-run</button>
        </div>
        {!live && <p className="mt-1 text-[11px] text-slate-500">Available only when RADAR_LIVE is ON and the collector is deployed.</p>}
      </div>

      {dryRunResult && dryRunResult.sources.length > 0 && (
        <section aria-label="Dry-run source results" className="mt-3 rounded border border-slate-200 p-3 text-xs text-slate-700">
          <h3 className="font-semibold">Dry-run source results</h3>
          <ul className="mt-1 space-y-1">
            {dryRunResult.sources.map((source) => <li key={`${source.sourceId}:${source.status}`}>{source.sourceId}: {source.status}; HTTP {source.httpStatus ?? "none"}; {source.requestCount} request(s); {source.itemCount} item(s); {source.errorCode ? `${source.errorCode}: ${source.errorMessage ?? "source error"}` : "no error"}</li>)}
          </ul>
        </section>
      )}

      {dryRunResult && dryRunResult.items.length > 0 && (
        <section aria-label="Dry-run results" className="mt-3 space-y-2">
          <h3 className="text-xs font-semibold text-slate-900">Dry-run titles and links</h3>
          {dryRunResult.items.map((item) => (
            <div key={`${item.title}|${item.link}`} className="rounded border border-slate-200 p-2 text-xs text-slate-700">
              <a href={item.link} target="_blank" rel="noopener noreferrer" className="break-words font-semibold text-primary">{item.title}</a>
              <p>{item.trust} · {item.status}</p>
            </div>
          ))}
        </section>
      )}
      {message && <p role="status" className="mt-3 text-xs text-slate-600">{message}</p>}
    </section>
  );
}
