/**
 * GscTrafficImportCard — Settings → SEO: "Import Search Console pages CSV".
 *
 * The owner downloads the Performance → Pages export from Search Console
 * (columns: url,host,path,clicks,impressions,ctr,position), enters the
 * reporting period manually, and this card upserts page/clicks/impressions
 * into page_traffic (migration 20260928042556). Re-importing the same period
 * refreshes the numbers; a different period stacks alongside it.
 *
 * Gated by manage_settings: the card is hidden without it AND the service
 * pre-checks the permission AND the table's RLS INSERT/UPDATE policies require
 * it — three layers, DB authoritative (there is NO delete policy).
 */
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Check, Loader2, Upload } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { P } from "@/config/permissions";
import { parseGscSpreadsheetRows, GscCsvError, GSC_MAX_ROWS, type GscPageRow } from "@/lib/gscCsv";
import { readSpreadsheetUpload } from "@/lib/utils/spreadsheetUpload";
import { importPageTraffic, getLatestTrafficPeriod } from "@/services/pageTrafficService";
import { getErrorMessage } from "@/lib/utils";

const inputCls =
  "w-full rounded border border-slate-200 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none";

type Preview = {
  fileName: string;
  rows: GscPageRow[];
  skipped: number;
  periodStart: string;
  periodEnd: string;
  totalClicks: number;
  totalImpressions: number;
};

export function GscTrafficImportCard() {
  const { permissions } = useAuth();
  const canImport = permissions.includes(P.MANAGE_SETTINGS);

  const fileRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [periodStart, setPeriodStart] = useState("");
  const [periodEnd, setPeriodEnd] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [latest, setLatest] = useState<{ periodStart: string; periodEnd: string; pages: number } | null>(null);

  const loadLatest = useCallback(async () => {
    try { setLatest(await getLatestTrafficPeriod()); } catch { /* hint only — never blocks */ }
  }, []);

  useEffect(() => { if (canImport) void loadLatest(); }, [canImport, loadLatest]);

  if (!canImport) return null;

  const handlePreview = async () => {
    const file = fileRef.current?.files?.[0];
    if (!file) { toast.error("Choose the Search Console Pages CSV first."); return; }
    if (!periodStart || !periodEnd) { toast.error("Enter the reporting period (start and end date)."); return; }
    setPreviewing(true);
    try {
      const upload = await readSpreadsheetUpload(file);
      const { rows, skipped } = parseGscSpreadsheetRows(upload.rows);
      if (rows.length === 0) throw new GscCsvError("CSV has no valid data rows to preview.");
      setPreview({
        fileName: file.name,
        rows,
        skipped,
        periodStart,
        periodEnd,
        totalClicks: rows.reduce((sum, row) => sum + row.clicks, 0),
        totalImpressions: rows.reduce((sum, row) => sum + row.impressions, 0),
      });
    } catch (err) {
      setPreview(null);
      toast.error(err instanceof GscCsvError ? err.message : getErrorMessage(err));
    } finally {
      setPreviewing(false);
    }
  };

  const handleImport = async () => {
    if (!preview) { toast.error("Preview the CSV and confirm it before importing."); return; }
    setImporting(true);
    try {
      const result = await importPageTraffic(preview.rows, preview.periodStart, preview.periodEnd, { confirmed: true });
      toast.success(
        `Imported ${result.upserted} pages for ${result.periodStart} → ${result.periodEnd}` +
        (preview.skipped > 0 ? ` (${preview.skipped} malformed line${preview.skipped === 1 ? "" : "s"} skipped)` : ""),
      );
      setPreview(null);
      setFileName(null);
      if (fileRef.current) fileRef.current.value = "";
      void loadLatest();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="mt-8 rounded-lg border border-slate-200 bg-white p-4">
      <h3 className="text-sm font-semibold text-slate-900">Import Search Console Pages CSV/XLSX</h3>
      <p className="mt-1 text-xs text-slate-500">
        Upload the Google Search Console <em>Performance → Pages</em> export (page, clicks,
        impressions) for a reporting period. Re-importing the same period updates the numbers.
      </p>
      {latest && (
        <p className="mt-1 text-xs text-slate-400">
          Latest loaded period: {latest.periodStart} → {latest.periodEnd} ({latest.pages} pages)
        </p>
      )}

      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        <div>
          <label htmlFor="gsc-traffic-file" className="mb-1 block text-xs font-medium text-slate-700">CSV or XLSX file</label>
          <input id="gsc-traffic-file" ref={fileRef} type="file" accept=".csv,.xlsx,.xls,text/csv" className={inputCls}
            onChange={(event) => { setFileName(event.target.files?.[0]?.name ?? null); setPreview(null); }} />
        </div>
        <div>
          <label htmlFor="gsc-traffic-start" className="mb-1 block text-xs font-medium text-slate-700">Period start</label>
          <input id="gsc-traffic-start" type="date" value={periodStart} onChange={(event) => { setPeriodStart(event.target.value); setPreview(null); }} className={inputCls} />
        </div>
        <div>
          <label htmlFor="gsc-traffic-end" className="mb-1 block text-xs font-medium text-slate-700">Period end</label>
          <input id="gsc-traffic-end" type="date" value={periodEnd} onChange={(event) => { setPeriodEnd(event.target.value); setPreview(null); }} className={inputCls} />
        </div>
      </div>
      <p className="mt-2 text-xs text-slate-500">Accepts Search Console CSV, XLSX or XLS. Limits: 5 MiB and {GSC_MAX_ROWS.toLocaleString("en-IN")} data rows. Preview writes nothing.</p>

      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button type="button" onClick={handlePreview} disabled={previewing || importing || !fileName}
          className="inline-flex items-center gap-2 rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">
          {previewing ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
          {previewing ? "Reading CSV…" : "Preview import"}
        </button>
        {fileName && <span className="text-xs text-slate-500">{fileName}</span>}
      </div>

      {preview && (
        <section aria-label="Traffic import preview" className="mt-4 rounded border border-blue-200 bg-blue-50/40 p-3">
          <h4 className="text-sm font-semibold text-slate-900">Preview of “{preview.fileName}”</h4>
          <p className="mt-1 text-xs text-slate-700">
            {preview.rows.length.toLocaleString("en-IN")} valid rows · {preview.totalClicks.toLocaleString("en-IN")} clicks · {preview.totalImpressions.toLocaleString("en-IN")} impressions · {preview.skipped} malformed rows skipped
          </p>
          <p className="mt-1 text-xs text-slate-700">Period {preview.periodStart} → {preview.periodEnd}. Re-importing this period upserts the same URLs.</p>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead><tr><th className="py-1 pr-3">Page</th><th className="py-1 pr-3">Clicks</th><th className="py-1">Impressions</th></tr></thead>
              <tbody>{preview.rows.slice(0, 5).map((row) => (
                <tr key={row.url}><td className="max-w-md break-all py-1 pr-3">{row.url}</td><td className="py-1 pr-3">{row.clicks}</td><td className="py-1">{row.impressions}</td></tr>
              ))}</tbody>
            </table>
          </div>
          {preview.rows.length > 5 && <p className="mt-1 text-xs text-slate-500">Showing the first 5 preview rows.</p>}
          <p className="mt-2 text-xs font-semibold text-slate-700">Nothing has been written. Confirm only after checking the period and rows.</p>
          <button type="button" onClick={handleImport} disabled={importing}
            className="mt-3 inline-flex items-center gap-2 rounded bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800 disabled:opacity-50">
            {importing ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
            {importing ? "Importing…" : `Confirm and import ${preview.rows.length.toLocaleString("en-IN")} rows`}
          </button>
        </section>
      )}
    </div>
  );
}
