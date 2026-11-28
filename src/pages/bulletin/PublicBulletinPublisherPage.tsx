import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { P } from "@/config/permissions";
import {
  createPublicBulletinTelegramDraft,
  listPublicBulletins,
  publicBulletinManualCopy,
  savePublicBulletin,
  setPublicBulletinStatus,
} from "@/services/bulletin/publicBulletinService";
import {
  PUBLIC_BULLETIN_KINDS,
  type PublicBulletinInput,
  type PublicBulletinKind,
  type PublicBulletinLink,
  type PublicBulletinRecord,
  type PublicBulletinStatus,
} from "@/lib/bulletin/publicBulletinModel";
import { editorDraftKey } from "@/lib/editor/draftStorage";
import { useLocalDraft } from "@/hooks/useLocalDraft";
import { formatSaveFailure } from "@/lib/editor/saveSafety";
import { EditorDraftRecovery } from "@/components/shared/EditorDraftRecovery";

const blank = (): PublicBulletinInput => ({
  title: "", excerpt: "", kind: "alert",
  date: new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }),
  link: { type: "official", value: "" }, status: "draft",
});

interface BulletinDraft {
  selected: string | null;
  form: PublicBulletinInput;
  baseUpdatedAt: string | null;
}

export function PublicBulletinPublisherPage() {
  const { permissions } = useAuth();
  const canEdit = permissions.includes(P.EDIT_ANY_POST) || permissions.includes(P.EDIT_OWN_POST);
  const canPublish = permissions.includes(P.PUBLISH_POST);
  const canSocial = permissions.includes(P.MANAGE_SOCIAL);
  const [rows, setRows] = useState<PublicBulletinRecord[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [form, setForm] = useState<PublicBulletinInput>(blank);
  const [baseForm, setBaseForm] = useState<PublicBulletinInput>(blank);
  const [baseUpdatedAt, setBaseUpdatedAt] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    try { setRows(await listPublicBulletins()); setError(null); }
    catch (e) { setError(formatSaveFailure(e, "BULLETIN-LOAD", "Failed to load bulletins").message); }
  };
  useEffect(() => { void load(); }, []);

  const dirty = JSON.stringify(form) !== JSON.stringify(baseForm);
  const localDraft = useLocalDraft<BulletinDraft>({
    key: editorDraftKey("bulletin", "draft"),
    enabled: true,
    dirty,
    value: { selected, form, baseUpdatedAt },
  });
  const restoreDraft = () => {
    const recovered = localDraft.acceptRecovery();
    if (!recovered) return;
    setSelected(recovered.data.selected);
    setForm(recovered.data.form);
    setBaseUpdatedAt(recovered.data.baseUpdatedAt);
  };

  const choose = (row: PublicBulletinRecord | null) => {
    if (dirty && !window.confirm("Discard the unsaved bulletin draft and choose another item?")) return;
    localDraft.clearDraft();
    setSelected(row?.id ?? null);
    const next = row ? {
      title: row.title, excerpt: row.excerpt, kind: row.kind, date: row.date,
      link: { ...row.link }, status: row.status,
    } : blank();
    setForm(next);
    setBaseForm(next);
    setBaseUpdatedAt(row?.updatedAt ?? null);
    setError(null);
  };

  const save = async (status: PublicBulletinStatus) => {
    if (!canEdit || busy) return;
    if (status === "published" && !window.confirm("Publish this bulletin to the public Latest updates page and home block?")) return;
    setBusy(true); setError(null);
    try {
      const saved = await savePublicBulletin(selected, { ...form, status }, baseUpdatedAt ?? undefined);
      setSelected(saved.id);
      const next = { title: saved.title, excerpt: saved.excerpt, kind: saved.kind, date: saved.date, link: { ...saved.link }, status: saved.status };
      setForm(next);
      setBaseForm(next);
      setBaseUpdatedAt(saved.updatedAt);
      localDraft.clearDraft();
      await load();
      toast.success(status === "published" ? "Bulletin published." : "Bulletin saved.");
    } catch (e) {
      const failure = formatSaveFailure(e, "BULLETIN-SAVE");
      setError(failure.message); toast.error(failure.message);
    }
    finally { setBusy(false); }
  };

  const changeStatus = async (status: "review" | "published" | "unpublished") => {
    if (!selected || !canPublish || busy) return;
    if (status === "published" && !window.confirm("Publish this bulletin now?")) return;
    setBusy(true); setError(null);
    try {
      const saved = await setPublicBulletinStatus(selected, status, baseUpdatedAt ?? undefined);
      setForm((f) => ({ ...f, status: saved.status }));
      setBaseForm((f) => ({ ...f, status: saved.status }));
      setBaseUpdatedAt(saved.updatedAt);
      localDraft.clearDraft();
      await load(); toast.success("Bulletin status changed.");
    } catch (e) {
      const failure = formatSaveFailure(e, "BULLETIN-STATUS");
      setError(failure.message); toast.error(failure.message);
    }
    finally { setBusy(false); }
  };

  const telegramDraft = async () => {
    if (!selected || !canSocial || busy || dirty) return;
    setBusy(true); setError(null);
    try { await createPublicBulletinTelegramDraft(selected); toast.success("Telegram draft created. Nothing was sent."); }
    catch (e) {
      const failure = formatSaveFailure(e, "BULLETIN-SOCIAL-DRAFT");
      setError(failure.message); toast.error(failure.message);
    }
    finally { setBusy(false); }
  };

  const current = rows.find((r) => r.id === selected) ?? null;
  const manual = current?.status === "published" ? publicBulletinManualCopy(current) : [];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">Public bulletins</h1>
        <p className="text-sm text-slate-600">Short dated alerts, results, admit cards and corrections. Publishing is deliberate; no social post is sent automatically.</p>
      </div>
      {error && <p role="alert" className="rounded border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {localDraft.recovered && (
        <EditorDraftRecovery
          draft={localDraft.recovered}
          stale={!!localDraft.recovered.data.selected && localDraft.recovered.data.baseUpdatedAt !== rows.find((r) => r.id === localDraft.recovered?.data.selected)?.updatedAt}
          onRestore={restoreDraft}
          onDiscard={localDraft.discardRecovery}
        />
      )}
      <div className="grid gap-5 lg:grid-cols-[320px_1fr]">
        <aside className="rounded-lg border border-slate-200 bg-white p-3">
          <button className="mb-3 w-full rounded bg-blue-600 px-3 py-2 text-sm font-medium text-white disabled:opacity-50" disabled={!canEdit || busy} onClick={() => choose(null)}>New bulletin</button>
          <ul className="space-y-2">
            {rows.map((row) => (
              <li key={row.id}>
                <button className={`w-full rounded border p-2 text-left ${selected === row.id ? "border-blue-500 bg-blue-50" : "border-slate-200"}`} onClick={() => choose(row)}>
                  <span className="block text-sm font-medium text-slate-900">{row.title}</span>
                  <span className="block text-xs text-slate-500">{row.date} · {row.status}</span>
                </button>
              </li>
            ))}
          </ul>
          {rows.length === 0 && <p className="text-sm text-slate-500">No bulletin items yet.</p>}
        </aside>

        <section className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm sm:col-span-2">Title
              <input className="mt-1 w-full rounded border border-slate-300 px-3 py-2" value={form.title} disabled={!canEdit || busy} onChange={(e) => setForm({ ...form, title: e.target.value })} />
            </label>
            <label className="text-sm">Type
              <select className="mt-1 w-full rounded border border-slate-300 px-3 py-2" value={form.kind} disabled={!canEdit || busy} onChange={(e) => setForm({ ...form, kind: e.target.value as PublicBulletinKind })}>
                {PUBLIC_BULLETIN_KINDS.map((kind) => <option key={kind} value={kind}>{kind}</option>)}
              </select>
            </label>
            <label className="text-sm">Date
              <input type="date" className="mt-1 w-full rounded border border-slate-300 px-3 py-2" value={form.date} disabled={!canEdit || busy} onChange={(e) => setForm({ ...form, date: e.target.value })} />
            </label>
            <label className="text-sm sm:col-span-2">Short summary
              <textarea className="mt-1 w-full rounded border border-slate-300 px-3 py-2" rows={4} value={form.excerpt} disabled={!canEdit || busy} onChange={(e) => setForm({ ...form, excerpt: e.target.value })} />
            </label>
            <label className="text-sm">Link type
              <select className="mt-1 w-full rounded border border-slate-300 px-3 py-2" value={form.link.type} disabled={!canEdit || busy} onChange={(e) => setForm({ ...form, link: { type: e.target.value as PublicBulletinLink["type"], value: "" } })}>
                <option value="official">Official source URL</option>
                <option value="exam">Related exam slug</option>
                <option value="vacancy">Related vacancy slug</option>
              </select>
            </label>
            <label className="text-sm">{form.link.type === "official" ? "Official URL" : "Related slug"}
              <input className="mt-1 w-full rounded border border-slate-300 px-3 py-2" value={form.link.value} disabled={!canEdit || busy} onChange={(e) => setForm({ ...form, link: { ...form.link, value: e.target.value } })} placeholder={form.link.type === "official" ? "https://official.example/notice" : "related-page-slug"} />
            </label>
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            <button className="rounded bg-slate-700 px-3 py-2 text-sm text-white disabled:opacity-50" disabled={!canEdit || busy} onClick={() => void save("draft")}>Save draft</button>
            <button className="rounded bg-amber-600 px-3 py-2 text-sm text-white disabled:opacity-50" disabled={!canEdit || busy} onClick={() => void save("review")}>Send to review</button>
            {selected && canPublish && form.status !== "published" && <button className="rounded bg-green-700 px-3 py-2 text-sm text-white disabled:opacity-50" disabled={!canPublish || busy || dirty} onClick={() => void changeStatus("published")}>Publish</button>}
            {selected && canPublish && form.status === "published" && <button className="rounded bg-slate-600 px-3 py-2 text-sm text-white disabled:opacity-50" disabled={!canPublish || busy || dirty} onClick={() => void changeStatus("unpublished")}>Unpublish</button>}
            {selected && canSocial && form.status === "published" && <button className="rounded bg-blue-700 px-3 py-2 text-sm text-white disabled:opacity-50" disabled={!canSocial || busy || dirty} onClick={() => void telegramDraft()}>Create Telegram draft</button>}
          </div>

          {manual.length > 0 && (
            <div className="mt-5 border-t border-slate-200 pt-3">
              <h2 className="text-sm font-semibold">Manual social copy — nothing sent</h2>
              {manual.map((post) => (
                <details key={post.platform} className="mt-2 text-sm">
                  <summary>{post.platform}</summary>
                  <textarea readOnly className="mt-2 w-full rounded border border-slate-300 p-2" rows={4} value={post.text} />
                  <p className="text-xs text-slate-500">{post.imageGuidance}</p>
                </details>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

export default PublicBulletinPublisherPage;
