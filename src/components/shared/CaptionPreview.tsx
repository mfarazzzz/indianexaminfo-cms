/**
 * CaptionPreview.tsx — owner batch 12, S2. The read-only "Telegram preview" card.
 *
 * It renders exactly what the social queue would send for the CURRENT form values, plus the
 * reasons a candidate would be refused and the JobPosting items still missing. Every string
 * comes from `previewVacancyCaption`, which calls the Edge Functions' own pure caption
 * builder — this component formats, it never decides.
 *
 * It writes nothing: no service import, no client, no button that saves. Both call sites are
 * forms that have not been saved yet, and the point of the card is to be safe to open at any
 * moment — a half-filled draft shows an honest half-built caption instead of an error.
 */
import { AlertTriangle, Ban, MessageSquare, Eye } from "lucide-react";
import { previewVacancyCaption, previewManualSocialCopy, type VacancyCaptionForm } from "@/lib/social/captionPreview";

export function CaptionPreview({ form, savedForm }: { form: VacancyCaptionForm; savedForm?: VacancyCaptionForm }) {
  const preview = previewVacancyCaption(form);
  const manualCopy = savedForm ? previewManualSocialCopy(savedForm) : [];

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-5" data-testid="caption-preview-card">
      <div className="mb-1 flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <MessageSquare size={14} /> Telegram preview (read-only)
        </h2>
        <span className="text-[11px] text-slate-400">
          {preview.length} / {preview.limit} characters
        </span>
      </div>
      <p className="mb-3 text-xs text-slate-500">
        The exact text the queue would post for these values. Nothing is written: this card
        renders, it does not save or queue anything.
      </p>

      <pre
        data-testid="caption-preview-text"
        className="whitespace-pre-wrap break-words rounded border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-800"
      >
        {preview.caption || "(nothing yet — the caption needs at least a title)"}
      </pre>

      <p className="mt-2 text-[11px] text-slate-500">
        Link in the post:{" "}
        {preview.landingUrl ? (
          <a
            href={preview.landingUrl}
            target="_blank"
            rel="noreferrer"
            data-testid="caption-preview-url"
            className="font-mono text-blue-700 underline"
          >
            {preview.landingUrl}
          </a>
        ) : (
          <span data-testid="caption-preview-url" className="font-mono text-slate-400">—</span>
        )}
        <span className="ml-1">
          (the public site answers this with a redirect to the reader page)
        </span>
      </p>

      {preview.omitted.length > 0 && (
        <p className="mt-2 text-[11px] text-slate-500" data-testid="caption-preview-omitted">
          <Eye size={11} className="mr-1 inline" />
          Left out because the field is empty: {preview.omitted.join(", ")}. Nothing is invented.
        </p>
      )}

      {preview.gaps.length > 0 && (
        <div className="mt-3 rounded border border-amber-200 bg-amber-50 p-3" data-testid="caption-preview-gaps">
          <p className="text-[11px] font-semibold text-amber-900">
            JobPosting checklist — still empty on this row
          </p>
          <ul className="mt-1 list-disc pl-5 text-[11px] text-amber-800">
            {preview.gaps.map((gap) => <li key={gap}>{gap}</li>)}
          </ul>
        </div>
      )}

      <section className="mt-4 border-t border-slate-200 pt-3" data-testid="manual-social-copy">
        <h3 className="text-sm font-semibold">Manual social copy — no automatic posting</h3>
        <p className="mt-1 text-xs text-slate-500">Only saved, published, verified fields are used. Editing clears this copy; save, verify and reload to review the saved version.</p>
        {manualCopy.length === 0 ? <p className="mt-2 text-xs text-amber-800">No copy-ready post yet: save and verify a published vacancy with its official notice link.</p> : manualCopy.map((post) => (
          <details key={post.platform} className="mt-2 text-xs">
            <summary>{post.platform} — select and copy</summary>
            <textarea aria-label={`${post.platform} copy`} readOnly value={post.text} rows={7} className="mt-2 w-full rounded border border-slate-200 p-2" />
            <p className="mt-1 text-slate-500">{post.imageGuidance}</p>
          </details>
        ))}
      </section>

      {preview.refusals.length > 0 ? (
        <div className="mt-3 rounded border border-red-200 bg-red-50 p-3" data-testid="caption-preview-refusals">
          <p className="flex items-center gap-1 text-[11px] font-semibold text-red-900">
            <Ban size={11} /> A candidate would NOT be created yet
          </p>
          <ul className="mt-1 list-disc pl-5 text-[11px] text-red-800">
            {preview.refusals.map((reason) => <li key={reason}>{reason}</li>)}
          </ul>
        </div>
      ) : (
        <p className="mt-3 flex items-center gap-1 text-[11px] text-green-700" data-testid="caption-preview-ready">
          <AlertTriangle size={11} className="text-green-600" />
          Nothing is blocking a candidate: publishing or verifying this row would queue this post
          as a draft for a human to approve.
        </p>
      )}
    </div>
  );
}
