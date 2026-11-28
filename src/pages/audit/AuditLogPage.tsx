import React, { useEffect, useState, useCallback } from "react";
import { toast } from "sonner";
import { Search, ChevronDown, ChevronUp } from "lucide-react";
import { getAuditLogs } from "@/services/auditService";
import { formatDate , getErrorMessage } from "@/lib/utils";
import type { AuditLog } from "@/types/audit";

const ACTION_COLORS: Record<string, string> = {
  create:    "bg-green-50 text-green-700",
  created:   "bg-green-50 text-green-700",
  update:    "bg-blue-50 text-blue-700",
  updated:   "bg-blue-50 text-blue-700",
  publish:   "bg-purple-50 text-purple-700",
  published: "bg-purple-50 text-purple-700",
  verify:    "bg-emerald-50 text-emerald-700",
  delete:    "bg-red-50 text-red-700",
  deleted:   "bg-red-50 text-red-700",
};

function displayValue(value: unknown): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "string") return value;
  return JSON.stringify(value);
}

function csvCell(value: unknown): string {
  const text = value == null ? "" : String(value);
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

function AuditDetails({ details }: { details: AuditLog["details"] }) {
  const changed = details && typeof details === "object" && !Array.isArray(details)
    ? (details as Record<string, unknown>).changed
    : null;
  if (changed && typeof changed === "object" && !Array.isArray(changed)) {
    return (
      <div className="overflow-auto rounded border border-slate-200 bg-white">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 text-left text-slate-500">
            <tr><th className="px-3 py-2">Field</th><th className="px-3 py-2">Before</th><th className="px-3 py-2">After</th></tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {Object.entries(changed as Record<string, unknown>).map(([field, value]) => {
              const diff = value && typeof value === "object" && !Array.isArray(value)
                ? value as Record<string, unknown>
                : {};
              return (
                <tr key={field}>
                  <td className="px-3 py-2 font-medium text-slate-700">{field}</td>
                  <td className="max-w-xs break-words px-3 py-2 text-slate-500">{displayValue(diff.from)}</td>
                  <td className="max-w-xs break-words px-3 py-2 text-slate-700">{displayValue(diff.to)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  }
  return (
    <pre className="max-h-64 overflow-auto rounded border border-slate-200 bg-white p-3 text-xs text-slate-600">
      {JSON.stringify(details, null, 2)}
    </pre>
  );
}

export function AuditLogPage() {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [filters, setFilters] = useState({ entityType: "", action: "", dateFrom: "", dateTo: "", search: "" });
  const [offset, setOffset] = useState(0);
  const limit = 50;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data, count } = await getAuditLogs({ ...filters, limit, offset });
      setLogs(data);
      setTotal(count);
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [filters, offset]);

  useEffect(() => { load(); }, [load]);

  const updateFilter = (key: keyof typeof filters, value: string) => {
    setFilters((current) => ({ ...current, [key]: value }));
    setOffset(0);
  };

  const exportCSV = () => {
    const header = "Timestamp,User,Role,Action,Entity Type,Entity ID,Entity Name";
    const rows = logs.map((l) => [
      l.createdAt, l.userName, l.userRole, l.action, l.entityType, l.entityId, l.entityName,
    ].map(csvCell).join(","));
    const blob = new Blob([[header, ...rows].join("\n")], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `audit-log-${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Audit Log</h1>
          <p className="text-sm text-slate-500">{total} entries — append-only</p>
        </div>
        <button onClick={exportCSV}
          className="rounded border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
          Export CSV
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-3 rounded-lg border border-slate-200 bg-white p-4">
        <label className="relative min-w-[240px] flex-1">
          <span className="sr-only">Search audit trail</span>
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={filters.search}
            onChange={(e) => updateFilter("search", e.target.value)}
            placeholder="Search user, record, entity or action"
            className="w-full rounded border border-slate-200 py-2 pl-9 pr-3 text-sm focus:outline"
          />
        </label>
        <select value={filters.entityType} onChange={(e) => updateFilter("entityType", e.target.value)}
          className="rounded border border-slate-200 px-3 py-2 text-sm focus:outline-none">
          <option value="">All Entities</option>
          {["exams","exam_editions","sarkari_naukri","content_posts","blog_posts","categories","regions","menus","menu_items","pages","media","reader_messages","exam_resources","exam_syllabus","exam_syllabus_subjects","settings","roles","user_profiles"].map((e) => (
            <option key={e} value={e}>{e.replace(/_/g, " ")}</option>
          ))}
        </select>
        <select value={filters.action} onChange={(e) => updateFilter("action", e.target.value)}
          className="rounded border border-slate-200 px-3 py-2 text-sm focus:outline-none">
          <option value="">All Actions</option>
          {["create","update","publish","verify","delete","created","updated","published","approved","rejected","deleted"].map((a) => (
            <option key={a} value={a}>{a}</option>
          ))}
        </select>
        <input type="date" value={filters.dateFrom} onChange={(e) => updateFilter("dateFrom", e.target.value)}
          className="rounded border border-slate-200 px-3 py-2 text-sm focus:outline-none" />
        <input type="date" value={filters.dateTo} onChange={(e) => updateFilter("dateTo", e.target.value)}
          className="rounded border border-slate-200 px-3 py-2 text-sm focus:outline-none" />
        <button onClick={() => { setFilters({ entityType: "", action: "", dateFrom: "", dateTo: "", search: "" }); setOffset(0); }}
          className="rounded border border-slate-200 bg-white px-3 py-2 text-sm text-slate-600 hover:bg-slate-50">
          Clear
        </button>
      </div>

      {/* Table */}
      <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
        <table className="w-full text-sm">
          <thead className="border-b border-slate-200 bg-slate-50">
            <tr>
              <th className="px-4 py-3 text-left text-xs font-semibold uppercase text-slate-500">Timestamp</th>
              <th className="px-4 py-3 text-left text-xs font-semibold uppercase text-slate-500">User</th>
              <th className="px-4 py-3 text-left text-xs font-semibold uppercase text-slate-500">Role</th>
              <th className="px-4 py-3 text-left text-xs font-semibold uppercase text-slate-500">Action</th>
              <th className="px-4 py-3 text-left text-xs font-semibold uppercase text-slate-500">Entity</th>
              <th className="px-4 py-3 text-left text-xs font-semibold uppercase text-slate-500">Name</th>
              <th className="px-4 py-3 w-8" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              Array.from({ length: 8 }).map((_, i) => (
                <tr key={i}>
                  {Array.from({ length: 7 }).map((_, j) => (
                    <td key={j} className="px-4 py-3"><div className="h-4 animate-pulse rounded bg-slate-100" /></td>
                  ))}
                </tr>
              ))
            ) : logs.length === 0 ? (
              <tr><td colSpan={7} className="px-4 py-8 text-center text-sm text-slate-400">No audit entries found.</td></tr>
            ) : logs.map((log) => (
              <React.Fragment key={log.id}>
                <tr className="hover:bg-slate-50 cursor-pointer" onClick={() => setExpanded(expanded === log.id ? null : log.id)}>
                  <td className="px-4 py-3 text-xs text-slate-500 whitespace-nowrap">{formatDate(log.createdAt)}</td>
                  <td className="px-4 py-3 font-medium text-slate-900">{log.userName}</td>
                  <td className="px-4 py-3 text-xs text-slate-500 capitalize">{log.userRole}</td>
                  <td className="px-4 py-3">
                    <span className={`inline-block rounded px-2 py-0.5 text-xs font-medium capitalize ${ACTION_COLORS[log.action] ?? "bg-slate-100 text-slate-600"}`}>
                      {log.action}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-500">
                    <div>{log.entityType ?? "—"}</div>
                    {log.entityId && <div className="max-w-[180px] truncate font-mono text-[10px] text-slate-400" title={log.entityId}>{log.entityId}</div>}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-700">{log.entityName ?? "—"}</td>
                  <td className="px-4 py-3">
                    {expanded === log.id ? <ChevronUp size={14} className="text-slate-400" /> : <ChevronDown size={14} className="text-slate-400" />}
                  </td>
                </tr>
                {expanded === log.id && (
                  <tr>
                    <td colSpan={7} className="bg-slate-50 px-4 py-3">
                      <AuditDetails details={log.details} />
                    </td>
                  </tr>
                )}
              </React.Fragment>
            ))}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {total > limit && (
        <div className="flex items-center justify-between text-sm text-slate-500">
          <span>Showing {offset + 1}–{Math.min(offset + limit, total)} of {total}</span>
          <div className="flex gap-2">
            <button disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - limit))}
              className="rounded border border-slate-200 px-3 py-1.5 hover:bg-slate-50 disabled:opacity-40">
              ← Previous
            </button>
            <button disabled={offset + limit >= total} onClick={() => setOffset(offset + limit)}
              className="rounded border border-slate-200 px-3 py-1.5 hover:bg-slate-50 disabled:opacity-40">
              Next →
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
