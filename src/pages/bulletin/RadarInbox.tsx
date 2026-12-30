import React, { useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { officialLabel, rankWatchPages, sortRadarItems } from "@/lib/bulletin/radar/core.mjs";
import { manualLeadCandidate, type ManualLeadInput } from "@/lib/bulletin/radar/manualLead";
import { bumpLeadsToday, isDuplicateLead, readLeadsToday } from "@/lib/bulletin/radar/leadIntake.mjs";
import type { ExistingPage, RadarChange, RadarChangeType, RadarInboxData, RadarItem, RadarItemType, RadarSource } from "@/lib/bulletin/radar/types";

const TYPE_LABELS: Record<RadarItemType, string> = {
  new_vacancy: "New vacancy",
  exam_notification: "Exam notification",
  admit_card: "Admit card",
  answer_key: "Answer key",
  result: "Result",
  date_change: "Date change",
  corrigendum: "Corrigendum",
  notice_withdrawn: "Notice withdrawn",
  other: "Other",
};

const CHANGE_TYPE_LABELS: Record<RadarChangeType, string> = {
  ...TYPE_LABELS,
  link_dead: "Link dead",
};

export interface RadarInboxProps {
  data: RadarInboxData;
  onDismiss: (item: RadarItem) => void;
  onReviewChange?: (change: RadarChange) => void;
  onAddLead: (input: ManualLeadInput) => void | Promise<"added" | "merged" | void>;
}

function draftHref(item: RadarItem) {
  const params = new URLSearchParams({
    sourceUrl: item.link,
    title: item.title,
    radarType: item.type,
    pillar: item.pillar,
  });
  return item.type === "new_vacancy"
    ? `/vacancies/quick-add?${params.toString()}`
    : `/exams/new?${params.toString()}`;
}

function SourceHealth({ data }: { data: RadarInboxData }) {
  const run = data.runs[0];
  if (!run) return <p className="text-sm text-slate-500">No collector run has been recorded.</p>;
  const errors = run.sources.filter((source) => source.errorCode);
  return (
    <section aria-label="Collector health" className="rounded-lg border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold text-slate-900">Collector health</h2>
        <p className="text-xs text-slate-500">
          Last run {new Date(run.finishedAt ?? run.startedAt).toLocaleString("en-IN")} · {run.status} · dry-run={String(run.dryRun)}
        </p>
      </div>
      <p className="mt-1 text-xs text-slate-500">
        Requests {run.requestCount} · new items {run.itemCount} · baseline items {run.baselineItemCount} · errors {run.errorCount} · kill switch {run.killSwitch ? "ON" : "OFF"} · budget exhausted {run.budgetExhausted ? "yes" : "no"}
      </p>
      {errors.length > 0 ? (
        <ul className="mt-3 space-y-1 text-xs text-slate-600">
          {errors.slice(0, 8).map((source) => (
            <li key={source.sourceId}>
              <span className="font-medium">{source.sourceId}</span>: {source.errorCode} — {source.errorMessage}
            </li>
          ))}
        </ul>
      ) : <p className="mt-2 text-xs text-slate-500">No source errors in the last run.</p>}
    </section>
  );
}

function ManualLeadForm({ sources, items, onAddLead }: { sources: RadarSource[]; items: RadarItem[]; onAddLead: RadarInboxProps["onAddLead"] }) {
  const [sourceId, setSourceId] = useState(() => sources.find((source) => source.kind === "official")?.id ?? sources[0]?.id ?? "");
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");
  const [text, setText] = useState("");
  const [officialConfirmed, setOfficialConfirmed] = useState(false);
  const [message, setMessage] = useState("");
  const [leadsToday, setLeadsToday] = useState(() => readLeadsToday());
  const urlRef = useRef<HTMLInputElement>(null);
  const selected = sources.find((source) => source.id === sourceId);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    try {
      // Duplicate check runs on the facts the lead would store, mirroring addManualLead's merge rule.
      const candidate = manualLeadCandidate({ sourceId, title, url, text, officialConfirmed }, sources);
      const duplicate = isDuplicateLead(items, candidate, { matchByLink: Boolean(url.trim()) });
      const result = await onAddLead({ sourceId, title, url, text, officialConfirmed });
      setTitle("");
      setUrl("");
      setText("");
      setOfficialConfirmed(false);
      urlRef.current?.focus();
      const merged = result ? result === "merged" : duplicate;
      if (merged) {
        setMessage("Duplicate — merged into the existing inbox item. No second row was created and the leads-today count did not change.");
        return;
      }
      setLeadsToday(bumpLeadsToday());
      setMessage(selected?.kind === "official" && officialConfirmed
        ? "Lead added to the inbox with an official source present. Human verification is still required."
        : "Lead added as unconfirmed. Find and verify the official notice before publishing.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Lead could not be added.");
    }
  };

  return (
    <section aria-label="Add a lead" className="rounded-lg border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold text-slate-900">Add a lead</h2>
        <p data-testid="leads-today" className="rounded bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-700 tabular-nums" title="New inbox rows created from manual intake on this browser today. Duplicates merge and are not counted.">
          Leads added today: {leadsToday}
        </p>
      </div>
      <p className="mt-1 text-xs text-slate-500">Fast path: paste the notice link, add a title, pick the body, tick the box. Only the first pasted text line becomes a title; prose is never stored.</p>
      <form onSubmit={submit} className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="text-xs text-slate-600 sm:col-span-2">Notice link
          <input ref={urlRef} autoFocus value={url} onChange={(event) => setUrl(event.target.value)} placeholder="https://" className="mt-1 block w-full rounded border border-slate-200 px-2 py-2 text-sm" />
        </label>
        <label className="text-xs text-slate-600">Title
          <input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={240} className="mt-1 block w-full rounded border border-slate-200 px-2 py-2 text-sm" />
        </label>
        <label className="text-xs text-slate-600">Lead source
          <select value={sourceId} onChange={(event) => setSourceId(event.target.value)} className="mt-1 block w-full rounded border border-slate-200 px-2 py-2 text-sm">
            {sources.map((source) => <option key={source.id} value={source.id}>{source.name} — {source.kind}</option>)}
          </select>
        </label>
        <details className="text-xs text-slate-600 sm:col-span-2">
          <summary className="cursor-pointer font-semibold">Paste notice text instead of a title (optional)</summary>
          <label className="mt-2 block text-xs text-slate-600">Notice title/text
            <textarea value={text} onChange={(event) => setText(event.target.value)} rows={3} className="mt-1 block w-full rounded border border-slate-200 px-2 py-2 text-sm" />
          </label>
        </details>
        <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 sm:col-span-2">
          <input type="checkbox" checked={officialConfirmed} onChange={(event) => setOfficialConfirmed(event.target.checked)} disabled={selected?.kind !== "official"} />
          I verified this lead comes from the selected official body
        </label>
        <div className="sm:col-span-2">
          <button type="submit" disabled={!sourceId || (!title.trim() && !text.trim() && !url.trim())} className="rounded bg-primary px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
            Add to inbox
          </button>
          {message && <p role="status" className="mt-2 text-xs text-slate-600">{message}</p>}
        </div>
      </form>
    </section>
  );
}

function WatchStatus({ pages, trafficAvailable }: { pages: ExistingPage[]; trafficAvailable: boolean }) {
  const navigate = useNavigate();
  const [visibleVacancies, setVisibleVacancies] = useState(25);
  const examPages = pages.filter((page) => page.kind === "exam" && page.published && page.officialUrl);
  const examPriority = rankWatchPages(examPages, 5);
  const vacanciesNeedingLink = pages.filter((page) => page.kind === "vacancy" && page.published && !page.officialUrl);
  return (
    <section aria-label="Page watch status" className="rounded-lg border border-slate-200 bg-white p-4">
      <h2 className="text-sm font-semibold text-slate-900">Exam watching first</h2>
      <p className="mt-1 text-xs text-slate-600">{examPages.length} published exams have official links and are eligible for baseline/page watching.</p>
      {examPriority.length > 0 && <p className="mt-1 text-xs text-slate-500">Priority: {examPriority.map((page) => page.name).join(" · ")}</p>}
      <p className="mt-2 text-xs text-slate-600">Vacancy watching is quiet because {vacanciesNeedingLink.length} published {vacanciesNeedingLink.length === 1 ? "vacancy needs" : "vacancies need"} an official link.</p>
      {vacanciesNeedingLink.length > 0 && (
        <ul className="mt-2 divide-y divide-slate-100">
          {vacanciesNeedingLink.slice(0, visibleVacancies).map((page) => (
            <li key={`${page.kind}:${page.id}`} className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs">
              <span className="min-w-0 break-words text-slate-700">{page.name} — <strong>needs an official link</strong></span>
              <button type="button" onClick={() => navigate("/vacancies")} className="font-semibold text-primary">Open bulk-fill screen</button>
            </li>
          ))}
        </ul>
      )}
      {vacanciesNeedingLink.length > visibleVacancies && (
        <button type="button" onClick={() => setVisibleVacancies((count) => count + 25)} className="mt-2 rounded border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700">Show more vacancy rows</button>
      )}
      <p className="mt-3 text-xs text-slate-500">
        {trafficAvailable
          ? "Search Console traffic is available for top-pages-first ranking."
          : "Traffic ranking is unavailable because page_traffic is empty. Import the Search Console Pages export in Settings → SEO."}
      </p>
      {!trafficAvailable && <button type="button" onClick={() => navigate("/settings")} className="mt-2 text-xs font-semibold text-primary">Open traffic import</button>}
    </section>
  );
}

function ItemCard({
  item,
  change,
  onDismiss,
  onReviewChange,
}: {
  item: RadarItem;
  change?: RadarChange;
  onDismiss: (item: RadarItem) => void;
  onReviewChange?: (change: RadarChange) => void;
}) {
  const navigate = useNavigate();
  const officialSource = item.sources.find((source) => source.isOfficial);
  const sourceHref = officialSource?.link ?? item.link;
  const affectedHref = item.match
    ? item.match.pageKind === "vacancy"
      ? `/vacancies/${item.match.pageId}`
      : `/exams/${item.match.pageId}`
    : null;
  return (
    <article className="rounded-lg border border-slate-200 bg-white p-4" data-radar-item={item.fingerprint}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-slate-900 break-words">{item.title}</h3>
          <p className="mt-0.5 text-xs text-slate-500">
            {TYPE_LABELS[item.type]} · {item.pillar} · {item.sources.map((source) => source.sourceRegion).filter((value, index, all) => all.indexOf(value) === index).join(", ")}
          </p>
          {item.status === "seen" && <p className="mt-0.5 text-[11px] font-semibold text-slate-500">Baseline (already there)</p>}
        </div>
        <span className={`rounded px-2 py-1 text-[11px] font-semibold ${item.official ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800"}`}>
          {officialLabel(item)}
        </span>
      </div>

      <p className="mt-2 text-xs text-slate-600 break-words">
        Sources: {item.sources.map((source) => source.sourceName).join(" · ")}
      </p>
      {item.deadline && (
        <p className="mt-1 text-xs font-semibold text-slate-700">
          Deadline {new Date(item.deadline).toLocaleDateString("en-IN")}
        </p>
      )}
      {item.match && (
        <p className="mt-1 text-xs text-slate-600">
          Matches an existing {item.match.pageKind} page at {Math.round(item.match.confidence * 100)}% confidence: {item.match.reasons.join("; ")}.
        </p>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        <a href={sourceHref} target="_blank" rel="noopener noreferrer" className="rounded border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
          Open source
        </a>
        <button type="button" onClick={() => navigate(draftHref(item))} className="rounded border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
          Create draft
        </button>
        {change && onReviewChange && (
          <button type="button" onClick={() => onReviewChange(change)} className="rounded border border-primary px-3 py-2 text-xs font-semibold text-primary">
            Review proposed change
          </button>
        )}
        {!change && affectedHref && (
          <button type="button" onClick={() => navigate(affectedHref)} className="rounded border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
            Open affected page
          </button>
        )}
        <button type="button" onClick={() => onDismiss(item)} className="rounded border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-500 hover:bg-slate-50">
          Dismiss
        </button>
      </div>
      {!item.official && (
        <p className="mt-2 text-[11px] text-amber-800">Unconfirmed: find and verify the official notice before publishing any fact.</p>
      )}
    </article>
  );
}

function ChangeReview({ change, onClose, onReview }: { change: RadarChange; onClose: () => void; onReview?: (change: RadarChange) => void }) {
  const navigate = useNavigate();
  const href = change.pageKind === "vacancy" ? `/vacancies/${change.pageId}` : `/exams/${change.pageId}`;
  return (
    <section aria-label="Proposed change review" className="rounded-lg border border-primary/30 bg-blue-50/40 p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold text-slate-900">Proposed change — {change.pageName}</h2>
        <button type="button" onClick={onClose} className="text-xs font-semibold text-slate-600">Close review</button>
      </div>
      <p className="mt-1 text-xs text-slate-600">{CHANGE_TYPE_LABELS[change.type]} · field {change.fieldName} · {change.official ? "official source" : "unconfirmed source"}</p>
      <dl className="mt-3 grid gap-2 text-xs sm:grid-cols-2">
        <div><dt className="font-semibold text-slate-500">Before</dt><dd className="break-words text-slate-700">{change.previousValue ?? "—"}</dd></div>
        <div><dt className="font-semibold text-slate-500">Proposed</dt><dd className="break-words text-slate-700">{change.nextValue ?? "—"}</dd></div>
      </dl>
      <div className="mt-3 flex flex-wrap gap-2">
        <a href={change.evidenceUrl} target="_blank" rel="noopener noreferrer" className="rounded border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700">Open evidence</a>
        <button type="button" onClick={() => navigate(href)} className="rounded border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700">Open affected page</button>
        {onReview && <button type="button" onClick={() => onReview(change)} className="rounded bg-primary px-3 py-2 text-xs font-semibold text-white">Mark reviewed</button>}
      </div>
      <p className="mt-2 text-[11px] text-slate-500">Review only. The radar does not change the page.</p>
    </section>
  );
}

export function RadarInbox({ data, onDismiss, onReviewChange, onAddLead }: RadarInboxProps) {
  const [tab, setTab] = useState<"new" | "not-on-portal" | "updates" | "baseline" | "handled">("new");
  const [type, setType] = useState("");
  const [body, setBody] = useState("");
  const [pillar, setPillar] = useState("");
  const [officialOnly, setOfficialOnly] = useState(false);
  const [visibleCount, setVisibleCount] = useState(25);
  const [selectedChange, setSelectedChange] = useState<RadarChange | null>(null);

  const newSinceVisit = data.items.filter((item) => item.status === "new" && item.firstSeenAt > data.lastVisitAt);
  const notOnPortal = data.items.filter((item) => item.status === "new" && !item.match);
  const updates = data.items.filter((item) => item.status === "new" && item.match);
  const baseline = data.items.filter((item) => item.status === "seen");
  const handled = data.items.filter((item) => item.status === "handled" || item.status === "dismissed");
  const bodies = [...new Set(data.sources.map((source) => source.body))].sort();

  const filtered = useMemo(() => {
    const base = tab === "new"
      ? data.items.filter((item) => item.status === "new" && item.firstSeenAt > data.lastVisitAt)
      : tab === "not-on-portal"
        ? data.items.filter((item) => item.status === "new" && !item.match)
        : tab === "updates"
          ? data.items.filter((item) => item.status === "new" && item.match)
          : tab === "baseline"
            ? data.items.filter((item) => item.status === "seen")
            : data.items.filter((item) => item.status === "handled" || item.status === "dismissed");
    return sortRadarItems(base.filter((item) =>
      (!type || item.type === type)
      && (!body || item.sources.some((source) => source.sourceBody === body))
      && (!pillar || item.pillar === pillar)
      && (!officialOnly || item.official),
    ));
  }, [data.items, data.lastVisitAt, tab, type, body, pillar, officialOnly]);

  const changeFor = (item: RadarItem) => data.changes.find((change) =>
    change.pageId === item.match?.pageId && change.pageKind === item.match?.pageKind && change.status === "new",
  );

  return (
    <div className="space-y-4 pb-10">
      <header>
        <h1 className="text-lg font-semibold text-slate-900">Web radar</h1>
        <p className="mt-0.5 text-xs text-slate-500">New and changed notices from across the web. Facts and links only; every action is human.</p>
      </header>

      <section aria-label="Daily summary" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {[
          ["New since last visit", newSinceVisit.length],
          ["Official-source items", data.items.filter((item) => item.official && item.status === "new").length],
          ["Unconfirmed items", data.items.filter((item) => !item.official && item.status === "new").length],
          ["Baseline (already there)", baseline.length],
          ["Published pages affected", new Set(data.changes.filter((change) => change.status === "new").map((change) => `${change.pageKind}:${change.pageId}`)).size],
        ].map(([label, value]) => (
          <div key={String(label)} className="rounded-lg border border-slate-200 bg-white p-3">
            <p className="text-xs text-slate-500">{label}</p>
            <p className="mt-1 text-xl font-semibold text-slate-900 tabular-nums">{value}</p>
          </div>
        ))}
      </section>

      <SourceHealth data={data} />
      <WatchStatus pages={data.existingPages} trafficAvailable={data.trafficAvailable} />
      <ManualLeadForm sources={data.sources} items={data.items} onAddLead={onAddLead} />

      {!data.baselineComplete && (
        <section role="status" className="rounded-lg border border-blue-200 bg-blue-50 p-4 text-xs text-blue-900">
          Baseline not complete. The first successful collection will be recorded as “seen” only; nothing will be auto-dismissed or shown as new.
        </section>
      )}

      {data.runs[0] && (data.runs[0].killSwitch || ["budget_exhausted", "quota_exhausted"].includes(data.runs[0].status)) && (
        <section role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
          {data.runs[0].killSwitch
            ? "Collection is stopped by the kill switch. Existing items remain available for human review."
            : "Collection is paused because the request or free-tier budget is exhausted. Existing items remain available for human review; no source will be retried until the budget resets or the owner raises it."}
        </section>
      )}

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Radar lists">
        {[
          ["new", `New since last visit (${newSinceVisit.length})`],
          ["not-on-portal", `Not on our portal (${notOnPortal.length})`],
          ["updates", `Updates to existing (${updates.length})`],
          ["baseline", `Baseline (already there) (${baseline.length})`],
          ["handled", `Already handled (${handled.length})`],
        ].map(([value, label]) => (
          <button key={String(value)} type="button" role="tab" aria-selected={tab === value} onClick={() => { setTab(value as typeof tab); setVisibleCount(25); }} className={`rounded border px-3 py-2 text-xs font-semibold ${tab === value ? "border-primary bg-primary text-white" : "border-slate-200 bg-white text-slate-700"}`}>
            {label}
          </button>
        ))}
      </div>

      <section aria-label="Radar filters" className="grid gap-3 rounded-lg border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-4">
        <label className="text-xs text-slate-600">Type
          <select value={type} onChange={(event) => { setType(event.target.value); setVisibleCount(25); }} className="mt-1 block w-full rounded border border-slate-200 px-2 py-2 text-sm">
            <option value="">All types</option>
            {Object.entries(TYPE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label className="text-xs text-slate-600">State / body
          <select value={body} onChange={(event) => { setBody(event.target.value); setVisibleCount(25); }} className="mt-1 block w-full rounded border border-slate-200 px-2 py-2 text-sm">
            <option value="">All bodies</option>
            {bodies.map((value) => <option key={value} value={value}>{value}</option>)}
          </select>
        </label>
        <label className="text-xs text-slate-600">Pillar
          <select value={pillar} onChange={(event) => { setPillar(event.target.value); setVisibleCount(25); }} className="mt-1 block w-full rounded border border-slate-200 px-2 py-2 text-sm">
            <option value="">All pillars</option>
            {["government-exam", "entrance-exam", "board-exam", "university-exam"].map((value) => <option key={value} value={value}>{value}</option>)}
          </select>
        </label>
        <label className="flex items-end gap-2 pb-2 text-xs font-semibold text-slate-700">
          <input type="checkbox" checked={officialOnly} onChange={(event) => { setOfficialOnly(event.target.checked); setVisibleCount(25); }} />
          Official only
        </label>
      </section>

      {selectedChange && <ChangeReview change={selectedChange} onClose={() => setSelectedChange(null)} onReview={(change) => { onReviewChange?.(change); setSelectedChange(null); }} />}

      {tab === "handled" && data.changes.some((change) => change.status !== "new") && (
        <section aria-label="Handled change history" className="space-y-2">
          <h2 className="text-sm font-semibold text-slate-900">Handled change history</h2>
          {data.changes.filter((change) => change.status !== "new").map((change) => (
            <div key={change.id} className="rounded-lg border border-slate-200 bg-white p-3 text-xs text-slate-700">
              <p className="font-semibold">{change.pageName}: {CHANGE_TYPE_LABELS[change.type]} · {change.status}</p>
              <p className="mt-1">Field {change.fieldName}: {change.previousValue ?? "—"} → {change.nextValue ?? "—"}</p>
              <a href={change.evidenceUrl} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block font-semibold text-primary">Open evidence</a>
            </div>
          ))}
        </section>
      )}

      {tab === "updates" && data.changes.some((change) => change.status === "new") && (
        <section aria-label="New change flags" className="space-y-2">
          <h2 className="text-sm font-semibold text-slate-900">New change flags</h2>
          {data.changes.filter((change) => change.status === "new").map((change) => (
            <div key={change.id} className="rounded-lg border border-slate-200 bg-white p-3 text-xs text-slate-700">
              <p className="font-semibold">{change.pageName}: {CHANGE_TYPE_LABELS[change.type]}</p>
              <p className="mt-1">{change.fieldName}: {change.previousValue ?? "—"} → {change.nextValue ?? "—"}</p>
              <button type="button" onClick={() => setSelectedChange(change)} className="mt-2 font-semibold text-primary">Review change</button>
            </div>
          ))}
        </section>
      )}

      <section aria-label="Radar items" className="space-y-3">
        <div className="flex items-baseline justify-between">
          <h2 className="text-sm font-semibold text-slate-900">{filtered.length} items</h2>
          <p className="text-xs text-slate-500">Daily cap 25 · showing {Math.min(visibleCount, filtered.length)}</p>
        </div>
        {filtered.length === 0 ? <p className="rounded-lg border border-slate-200 bg-white p-4 text-sm text-slate-500">No items match these filters.</p> : (
          <div className="space-y-3">
            {filtered.slice(0, visibleCount).map((item) => (
              <ItemCard key={item.fingerprint} item={item} change={changeFor(item)} onDismiss={onDismiss} onReviewChange={(change) => setSelectedChange(change)} />
            ))}
          </div>
        )}
        {filtered.length > visibleCount && (
          <button type="button" onClick={() => setVisibleCount((count) => count + 25)} className="rounded border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700">
            Show more
          </button>
        )}
      </section>
    </div>
  );
}
