import { getErrorMessage } from "@/lib/utils";
import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { ArrowLeft, Loader2, Save, Lock } from "lucide-react";
import { getPageById, createPage, updatePage } from "@/services/pageService";
import { RichEditor } from "@/components/shared/RichEditor";
import { revalidatePath } from "@/lib/api/frontend";
import { useAuth } from "@/hooks/useAuth";
import type { Page } from "@/types/page";
import { hindiCoverage } from "@/lib/content/hindiCoverage";
import { editorDraftKey } from "@/lib/editor/draftStorage";
import { useLocalDraft } from "@/hooks/useLocalDraft";
import { formatSaveFailure, formatSaveValidation } from "@/lib/editor/saveSafety";

type FormData = {
  title: string;
  slug: string;
  metaTitle: string;
  metaDescription: string;
  status: "draft" | "published";
  content: string;
};

type PageDraft = {
  values: FormData;
  content: string;
  baseValues: FormData;
  baseUpdatedAt: string | null;
};

const EMPTY_PAGE: FormData = {
  title: "", slug: "", metaTitle: "", metaDescription: "", status: "published", content: "",
};

export function PageEditPage() {
  const { id } = useParams<{ id: string }>();
  const isNew = !id || id === "new";
  const navigate = useNavigate();
  const { user } = useAuth();
  const [loading, setLoading] = useState(!isNew);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [content, setContent] = useState("");
  const [isSystem, setIsSystem] = useState(false);
  const [baseValues, setBaseValues] = useState<FormData>(EMPTY_PAGE);
  const [baseUpdatedAt, setBaseUpdatedAt] = useState<string | null>(null);
  const [draftEnabled, setDraftEnabled] = useState(isNew);

  const { register, handleSubmit, reset, watch, formState } = useForm<FormData>({
    defaultValues: EMPTY_PAGE,
  });
  const values = watch();
  const hindi = hindiCoverage(values.slug ?? "", content);
  const draftKey = editorDraftKey("page", id ?? "new");
  const draft = useLocalDraft<PageDraft>({
    key: draftKey,
    enabled: draftEnabled && !loading,
    dirty: formState.isDirty || content !== baseValues.content,
    value: { values, content, baseValues, baseUpdatedAt },
  });

  useEffect(() => {
    if (!id || isNew) return;
    setLoading(true);
    getPageById(id)
      .then((page) => {
        if (!page) { navigate("/pages"); return; }
        const loaded: FormData = {
          title: page.title,
          slug: page.slug,
          metaTitle: page.metaTitle ?? "",
          metaDescription: page.metaDescription ?? "",
          status: page.status,
          content: page.content ?? "",
        };
        setIsSystem(page.isSystem);
        setBaseValues(loaded);
        setBaseUpdatedAt(page.updatedAt);
        setContent(loaded.content);
        reset(loaded);
        setDraftEnabled(true);
      })
      .catch((err) => {
        const failure = formatSaveFailure(err, "PAGE-LOAD", "Failed to load page");
        toast.error(failure.message);
        navigate("/pages");
      })
      .finally(() => setLoading(false));
  }, [id, isNew, navigate, reset]);

  useEffect(() => {
    if (!(formState.isDirty || content !== baseValues.content)) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [content, baseValues.content, formState.isDirty]);

  const restoreDraft = () => {
    const recovered = draft.acceptRecovery();
    if (!recovered) return;
    const saved = recovered.data;
    setBaseValues(saved.baseValues);
    setBaseUpdatedAt(saved.baseUpdatedAt);
    reset(saved.baseValues);
    reset(saved.values, { keepDefaultValues: true });
    setContent(saved.content);
    setSaveError(null);
    toast.success("Unsaved page changes restored. Review them before saving.");
  };

  const onSubmit = async (data: FormData) => {
    setSaving(true);
    setSaveError(null);
    try {
      const payload = { ...data, content };
      if (isNew) {
        const page = await createPage(payload as Partial<Page>);
        draft.clearDraft();
        setBaseValues(payload);
        setBaseUpdatedAt(page.updatedAt);
        reset(payload);
        toast.success("Page created.");
        navigate(`/pages/${page.id}`, { replace: true });
      } else {
        const page = await updatePage(id!, payload as Partial<Page>, user?.id, baseUpdatedAt ?? undefined);
        draft.clearDraft();
        setBaseValues(payload);
        setBaseUpdatedAt(page.updatedAt);
        reset(payload);
        toast.success("Page saved.");

        // Refresh goes through the Edge Function - no token in the browser.
        try {
          await revalidatePath(`/${data.slug}`);
        } catch (err) {
          const failure = formatSaveFailure(err, "PAGE-REVALIDATE", "Page saved, but the live site refresh failed");
          toast.warning(failure.message);
        }
      }
    } catch (err) {
      const failure = formatSaveFailure(err, "PAGE-SAVE");
      setSaveError(failure.message);
      toast.error(failure.message, failure.conflict
        ? { action: { label: "Reload latest", onClick: () => window.location.reload() } }
        : undefined);
    } finally {
      setSaving(false);
    }
  };

  const onInvalid = () => {
    const message = formatSaveValidation("Title is required. Check the page fields and try again.", "PAGE-SAVE");
    setSaveError(message);
    toast.error(message);
  };

  if (loading) return <div className="flex h-64 items-center justify-center"><Loader2 className="animate-spin text-blue-600" size={24} /></div>;

  return (
    <form onSubmit={handleSubmit(onSubmit, onInvalid)}>
      <div className="mb-6 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button type="button" onClick={() => navigate("/pages")} className="text-slate-400 hover:text-slate-700"><ArrowLeft size={20} /></button>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-semibold text-slate-900">{isNew ? "New Page" : "Edit Page"}</h1>
            {isSystem && (
              <span title="System page">
                <Lock size={14} className="text-slate-400" />
              </span>
            )}
          </div>
        </div>
        <button type="submit" disabled={saving} className="inline-flex items-center gap-2 rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">
          {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
          Save &amp; Sync
        </button>
      </div>

      {draft.recovered && (
        <div role="status" className="mb-5 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <p className="font-medium">Unsaved changes from {new Date(draft.recovered.savedAt).toLocaleString()} are stored in this browser.</p>
          <div className="mt-2 flex gap-2">
            <button type="button" onClick={restoreDraft} className="rounded bg-amber-900 px-3 py-1.5 text-white">Restore draft</button>
            <button type="button" onClick={draft.discardRecovery} className="rounded border border-amber-300 px-3 py-1.5">Discard draft</button>
          </div>
        </div>
      )}

      {saveError && (
        <div role="alert" className="mb-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {saveError}
        </div>
      )}

      <div className="grid grid-cols-3 gap-6">
        <div className="col-span-2 space-y-5">
          <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
            <div>
              <label className="form-label">Title *</label>
              <input {...register("title", { required: true })} className="w-full rounded border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-blue-500" />
            </div>
            {!isSystem && (
              <div>
                <label className="form-label">Slug</label>
                <input {...register("slug")} className="w-full rounded border border-slate-200 px-3 py-2 text-sm font-mono focus:outline-none focus:border-blue-500" />
              </div>
            )}
          </div>

          <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
            <div className="border-b border-slate-100 px-5 py-3">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-sm font-semibold text-slate-900">Content</h2>
                <span className={`rounded px-2 py-0.5 text-xs ${hindi === "missing" ? "bg-amber-100 text-amber-900" : "bg-green-100 text-green-900"}`}>
                  Hindi: {hindi === "present" ? "block present" : hindi === "fallback" ? "bilingual fallback" : "block missing"}
                </span>
              </div>
              {hindi === "missing" && <p className="pt-2 text-xs text-amber-800">Add a Hindi block using lang=&quot;hi&quot; before publishing this page.</p>}
            </div>
            <RichEditor content={content} onChange={setContent} placeholder="Page content…" />
          </div>
        </div>

        <div className="space-y-4">
          <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-3">
            <h3 className="text-sm font-semibold">Settings</h3>
            <div>
              <label className="form-label text-xs">Status</label>
              <select {...register("status")} className="w-full rounded border border-slate-200 px-3 py-2 text-sm focus:outline-none">
                <option value="draft">Draft</option>
                <option value="published">Published</option>
              </select>
            </div>
            <button type="submit" disabled={saving} className="w-full rounded bg-blue-600 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">
              Save &amp; Sync
            </button>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-3">
            <h3 className="text-sm font-semibold">SEO</h3>
            <div>
              <label className="form-label text-xs">Meta Title</label>
              <input {...register("metaTitle")} className="w-full rounded border border-slate-200 px-3 py-2 text-sm focus:outline-none" />
            </div>
            <div>
              <label className="form-label text-xs">Meta Description</label>
              <textarea {...register("metaDescription")} rows={3} className="w-full resize-none rounded border border-slate-200 px-3 py-2 text-sm focus:outline-none" />
            </div>
          </div>
        </div>
      </div>
    </form>
  );
}
