import React, { useEffect, useState, useRef } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useForm, useFieldArray, Controller } from "react-hook-form";
import { toast } from "sonner";
import {
  ArrowLeft, Loader2, Plus, Trash2, Save, Sparkles,
} from "lucide-react";
import {
  getUnifiedContentById,
  createUnifiedContent,
  updateUnifiedContent,
  EXAM_CONTENT_TYPES,
  type UnifiedContentType,
} from "@/services/unifiedContentService";
import { searchExams } from "@/services/examService";
import { getAuthors } from "@/services/blogService";
import { RichEditor } from "@/components/shared/RichEditor";
import { autoFillContentPost } from "@/lib/ai/autofill";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { SlugInput } from "@/components/shared/SlugInput";
import { FaqAnswerWarning } from "@/components/shared/FaqAnswerWarning";
import { UnsavedChangesDialog } from "@/components/shared/UnsavedChangesDialog";
import { EditorDraftRecovery } from "@/components/shared/EditorDraftRecovery";
import { useLocalDraft } from "@/hooks/useLocalDraft";
import { editorDraftKey } from "@/lib/editor/draftStorage";
import { formatSaveFailure, isSaveConflict } from "@/lib/editor/saveSafety";
import { contentGateIssues, type ContentGateIssue } from "@/lib/editor/contentRules";
import { EditorModeProvider, useEditorModeState } from "@/components/editor/mode/EditorModeContext";
import { ModeSwitch } from "@/components/editor/mode/ModeSwitch";
import { cn, getErrorMessage } from "@/lib/utils";
import { BLOG_SECTIONS, POST_TYPES } from "@/config/site";
import { AI_DRAFT_LABEL } from "@/lib/ai/sourcePolicy";
import { CONTENT_DEFAULT_VALUES, buildContentPostPayload, type ContentFormData } from "./contentPayload";

// ── Types ──────────────────────────────────────────────────────────────────

/**
 * The form state and its payload builder live in ./contentPayload (Phase 2 step 0, design rule
 * M-3). One builder means a mode can change which inputs are RENDERED without ever changing what
 * a save WRITES — a field a mode hides is still in the state, so it is still in the payload.
 */
type FormData = ContentFormData;

/**
 * What the browser remembers between visits (step 1b, draft recovery): the form state plus the
 * `updated_at` the row had when this copy was taken. The second half is what lets the restore
 * prompt say "the record moved after this draft was made" instead of offering to overwrite it.
 */
interface ContentDraft {
  values: FormData;
  baseUpdatedAt: string | null;
}

const ALL_CONTENT_TYPES: { value: UnifiedContentType; label: string }[] = [
  { value: "notification", label: "Notification" },
  { value: "application", label: "Application" },
  { value: "admit-card", label: "Admit Card" },
  { value: "date-sheet", label: "Date Sheet" },
  { value: "syllabus", label: "Syllabus" },
  { value: "answer-key", label: "Answer Key" },
  { value: "result", label: "Result" },
  { value: "cutoff", label: "Cutoff" },
  { value: "previous-papers", label: "Previous Papers" },
  { value: "mock-test", label: "Mock Test" },
  { value: "study-material", label: "Study Material" },
  { value: "books", label: "Books" },
  { value: "article", label: "Article" },
  { value: "news", label: "News" },
  { value: "guide", label: "Guide" },
  { value: "opinion", label: "Opinion" },
  { value: "blog", label: "Blog" },
];

type EditorTab = "content" | "seo" | "settings";

export function UnifiedContentEditorPage() {
  const { id } = useParams<{ id: string }>();
  const isNew = !id || id === "new";
  const navigate = useNavigate();

  const [loading, setLoading] = useState(!isNew);
  const [saving, setSaving] = useState(false);
  const [activeTab, setActiveTab] = useState<EditorTab>("content");
  const [examSearch, setExamSearch] = useState("");
  const [examResults, setExamResults] = useState<{ id: string; name: string; slug: string; pillar: string }[]>([]);
  const [authors, setAuthors] = useState<{ id: string; name: string }[]>([]);
  const [aiLoading, setAiLoading] = useState(false);
  const autoSaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [hasSavedOnce, setHasSavedOnce] = useState(false);

  // ── Step 1b, the three safety affordances ────────────────────────────────────
  /** The `updated_at` this screen last saw. Sent as `expectedUpdatedAt` on every update, and
   *  replaced by the server's value after each successful write (the house stale-write guard). */
  const [baseUpdatedAt, setBaseUpdatedAt] = useState<string | null>(null);
  /** A refused or failed write, kept on screen rather than only in a toast. */
  const [saveError, setSaveError] = useState<string | null>(null);
  /** Why the required-field gate refused the last attempt (empty = nothing pending). */
  const [gateIssues, setGateIssues] = useState<ContentGateIssue[]>([]);
  /** Once the row has moved under us, autosave must stop retrying the same losing write. */
  const [paused, setPaused] = useState(false);
  /** A mode switch held by the unsaved-changes blocker, waiting for the dialog's answer. */
  const [pendingMode, setPendingMode] = useState<{ apply: () => void } | null>(null);
  /** True while the dialog's "Save & continue" write is in flight (disables its buttons). */
  const [guardSaving, setGuardSaving] = useState(false);

  const form = useForm<FormData>({ defaultValues: CONTENT_DEFAULT_VALUES });
  const { register, control, watch, setValue, handleSubmit, reset, getValues, formState: { isDirty } } = form;

  const { fields: qlFields, append: addQL, remove: removeQL } = useFieldArray({ control, name: "quickLinks" });
  const { fields: dateFields, append: addDate, remove: removeDate } = useFieldArray({ control, name: "importantDates" });
  const { fields: faqFields, append: addFaq, remove: removeFaq } = useFieldArray({ control, name: "faqs" });

  const watchedTitle = watch("title");
  const watchedContentType = watch("contentType");
  const watchedStatus = watch("status");

  const isExamContent = EXAM_CONTENT_TYPES.includes(watchedContentType);

  /* ── Editor mode (step 0 shell) ─────────────────────────────────────────────────
   * Presentation only. The switch is guarded by the same unsaved-changes blocker the exam
   * editor uses for a tab switch (owner's instruction, 2027-01-01): if the form is dirty the
   * request waits for UnsavedChangesDialog instead of happening silently.
   * `available` is ["detailed"] until step 1 builds Guided, so nothing renders yet — see
   * ModeSwitch, which shows no control when there is only one mode to pick.               */
  const editorMode = useEditorModeState({
    editorId: "content",
    guardSwitch: (_next, apply) => {
      if (!isDirty) { apply(); return; }
      setPendingMode({ apply });
    },
  });

  /* ── Draft recovery (step 1b) ───────────────────────────────────────────────────
   * The shared per-editor hook, same shape as the vacancy editor: while the form is dirty the
   * current values are mirrored into localStorage under `iei:cms:draft:content:<id>`, and on the
   * next visit the author is OFFERED the copy — never silently given it. It writes nothing to the
   * database and a blocked storage API costs only the safety net, never the editor.           */
  const localDraft = useLocalDraft<ContentDraft>({
    key: editorDraftKey("content", id ?? "new"),
    enabled: !loading,
    dirty: isDirty,
    value: { values: getValues(), baseUpdatedAt },
  });
  const restoreDraft = () => {
    const recovered = localDraft.acceptRecovery();
    if (!recovered) return;
    reset(recovered.data.values);
    setBaseUpdatedAt(recovered.data.baseUpdatedAt);
    setPaused(false);
    setSaveError(null);
  };

  // Load authors on mount
  useEffect(() => {
    getAuthors()
      .then((list) => setAuthors(list.map((a) => ({ id: a.id, name: a.name }))))
      .catch(() => setAuthors([]));
  }, []);

  // Load existing content for edit mode
  useEffect(() => {
    if (isNew) return;
    setLoading(true);
    getUnifiedContentById(id!).then((post) => {
      if (!post) { navigate("/content"); return; }
      reset({
        slug: post.slug,
        title: post.title,
        excerpt: post.excerpt,
        content: post.content,
        contentType: post.contentType,
        section: post.section,
        postType: post.postType,
        pillar: post.pillar,
        status: post.status,
        examId: post.examId,
        examEntityName: post.examEntityName,
        authorId: post.authorId,
        authorName: post.authorName,
        tags: (post.tags ?? []).join(", "),
        seoTitle: post.seoTitle,
        seoDescription: post.seoDescription,
        isFeatured: post.isFeatured,
        isBreaking: post.isBreaking,
        isPinned: post.isPinned,
        publishedAt: post.publishedAt?.slice(0, 16) ?? "",
        source: post.source,
        sourceLink: post.sourceLink,
        titleHindi: post.titleHindi,
        contentHindi: post.contentHindi,
        quickLinks: post.quickLinks ?? [],
        importantDates: post.importantDates ?? [],
        faqs: post.faqs ?? [],
      });
      // The stale guard needs the row's own timestamp, and only the server has it.
      setBaseUpdatedAt(post.updatedAt || null);
      setPaused(false);
      setHasSavedOnce(true);
    }).finally(() => setLoading(false));
  }, [id, isNew, navigate, reset]);

  // Exam search
  useEffect(() => {
    if (!examSearch || examSearch.length < 2) { setExamResults([]); return; }
    const t = setTimeout(() => {
      searchExams(examSearch).then((items) =>
        setExamResults(items.map((e) => ({ id: e.id, name: e.name, slug: e.slug, pillar: e.pillar ?? "" })))
      );
    }, 300);
    return () => clearTimeout(t);
  }, [examSearch]);

  // Auto-save draft (debounced). Paused after a conflict: re-sending the same stale row is how
  // the other editor's work is lost, so the screen waits for a reload instead of retrying.
  useEffect(() => {
    if (!hasSavedOnce || !isDirty || watchedStatus !== "draft" || paused) return;
    if (autoSaveTimer.current) clearTimeout(autoSaveTimer.current);
    autoSaveTimer.current = setTimeout(() => {
      handleSubmit(onSubmit)();
    }, 5000);
    return () => { if (autoSaveTimer.current) clearTimeout(autoSaveTimer.current); };
  }, [watchedTitle, isDirty, hasSavedOnce, watchedStatus, paused]);

  const selectExam = (exam: { id: string; name: string; slug: string; pillar: string }) => {
    setValue("examId", exam.id, { shouldDirty: true });
    setValue("examEntityName", exam.name, { shouldDirty: true });
    setValue("pillar", exam.pillar, { shouldDirty: true });
    setExamSearch("");
    setExamResults([]);
  };

  const handleAiFill = async () => {
    const title = watch("title");
    if (!title) { toast.error("Enter a title first for AI Fill."); return; }
    setAiLoading(true);
    try {
      const result = await autoFillContentPost(title);
      const accepted = window.confirm(`${AI_DRAFT_LABEL}. No source text was supplied, so factual fields were dropped. Review this draft before accepting it.\n\n${JSON.stringify(result, null, 2).slice(0, 1600)}`);
      if (!accepted) return;
      if (result.excerpt) setValue("excerpt", result.excerpt as string, { shouldDirty: true });
      if (result.seoTitle) setValue("seoTitle", result.seoTitle as string, { shouldDirty: true });
      if (result.seoDescription) setValue("seoDescription", result.seoDescription as string, { shouldDirty: true });
      if (result.tags) setValue("tags", (result.tags as string[]).join(", "), { shouldDirty: true });
      toast.success("AI filled fields!");
    } catch (err) {
      toast.error("AI Fill failed: " + getErrorMessage(err));
    } finally {
      setAiLoading(false);
    }
  };

  /**
   * The save path (step 1b). Three things happen before anything is written, in this order:
   *
   *  1. the required-field gate (`lib/editor/contentRules.ts`) — the refusals the service and the
   *     constraints would raise anyway, said before the click instead of after the failed write;
   *  2. the payload comes from `buildContentPostPayload`, the one builder (design rule M-3), so no
   *     editor mode can ever produce a different row;
   *  3. `expectedUpdatedAt` goes to the service (rule M-6), so a row that moved while this screen
   *     was open is refused rather than quietly overwritten.
   *
   * A refusal leaves the form exactly as it was — the gate never trims, clears or "fixes" a field.
   * It reports success as a boolean so the unsaved-changes dialog can decide whether to release the
   * held action; the submit path itself goes through `onSubmit`, which ignores it.
   */
  const persist = async (data: FormData): Promise<boolean> => {
    const issues = contentGateIssues(data);
    if (issues.length) {
      setGateIssues(issues);
      setActiveTab(issues[0].tab);
      const message = issues[0].message;
      setSaveError(message);
      toast.error(message);
      return false;
    }
    setGateIssues([]);

    setSaving(true);
    setSaveError(null);
    try {
      const payload = buildContentPostPayload(data);

      if (isNew) {
        const post = await createUnifiedContent(payload);
        toast.success("Content created!");
        setHasSavedOnce(true);
        setBaseUpdatedAt(post.updatedAt || null);
        localDraft.clearDraft();
        navigate(`/content/${post.id}`, { replace: true });
      } else {
        const saved = await updateUnifiedContent(id!, payload, baseUpdatedAt ?? undefined);
        toast.success("Content saved!");
        setHasSavedOnce(true);
        setBaseUpdatedAt(saved.updatedAt || null);
        localDraft.clearDraft();
      }
      return true;
    } catch (err) {
      // Same formatter as the vacancy/exam/pages editors, so one SQLSTATE reads the same words
      // everywhere (lib/utils rule). A conflict also pauses the autosave loop — see `paused`.
      const failure = formatSaveFailure(err, "CONTENT-SAVE");
      if (isSaveConflict(err)) setPaused(true);
      setSaveError(failure.message);
      toast.error(failure.message);
      return false;
    } finally {
      setSaving(false);
    }
  };

  const onSubmit = (data: FormData) => {
    void persist(data);
  };

  /**
   * The mode switch asks the same question the exam editor asks before a tab switch, using the same
   * dialog (owner's instruction, 2027-01-01). "Save & continue" writes and releases the held switch
   * only if the write survived; "Discard changes" releases it without writing; "Cancel" drops it.
   * No answer loses a value — rule M-2 (no `shouldUnregister` anywhere) means a field a mode stops
   * rendering keeps its state — so what a switch can cost is an unsaved edit, which is exactly what
   * this dialog is for. Dormant in step 0: with one available mode `requestMode` never reaches the
   * guard, so nothing here is reachable until step 1 adds a second mode to render.
   */
  const resolveModeGuard = async (answer: "save" | "discard") => {
    const held = pendingMode;
    setPendingMode(null);
    if (!held) return;
    if (answer === "discard") { held.apply(); return; }
    setGuardSaving(true);
    try {
      if (await persist(getValues())) held.apply();
    } finally {
      setGuardSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-blue-600" />
      </div>
    );
  }

  const seoTitleLen = (watch("seoTitle") ?? "").length;
  const seoDescLen = (watch("seoDescription") ?? "").length;

  return (
    /* The provider publishes the page's mode state to nested panels; it holds no state of its own. */
    <EditorModeProvider value={editorMode}>
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button type="button" onClick={() => navigate("/content")} className="text-slate-400 hover:text-slate-700">
            <ArrowLeft size={20} />
          </button>
          <div>
            <h1 className="text-xl font-semibold text-slate-900">
              {isNew ? "New Content" : "Edit Content"}
            </h1>
            <p className="text-xs text-slate-500 capitalize">
              {watchedContentType.replace(/-/g, " ")}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          {/* Step 0 shell: renders nothing while this editor has one mode (see ModeSwitch). */}
          <ModeSwitch state={editorMode} />
          <StatusBadge status={watchedStatus} />
          <button
            type="button"
            onClick={handleAiFill}
            disabled={aiLoading}
            className="inline-flex items-center gap-1.5 rounded border border-purple-200 bg-purple-50 px-3 py-1.5 text-xs font-medium text-purple-700 hover:bg-purple-100 disabled:opacity-50"
          >
            {aiLoading ? <Loader2 size={12} className="animate-spin" /> : <Sparkles size={12} />}
            AI Fill
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
            {isNew ? "Create" : "Save"}
          </button>
        </div>
      </div>

      {/* ── Step 1b: the three safety affordances, on screen ───────────────────────
          A refused write and a refused save are shown here, not only in a toast that expires.
          The draft banner is the browser copy from an earlier visit, offered never applied. */}
      {saveError && (
        <p role="alert" data-testid="content-save-error"
          className="rounded border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {saveError}
        </p>
      )}
      {gateIssues.length > 0 && (
        <div data-testid="content-gate-issues"
          className="rounded border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          <p className="font-medium">
            {gateIssues.length === 1 ? "One thing to fix before this can be saved:" : `${gateIssues.length} things to fix before this can be saved:`}
          </p>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            {gateIssues.map((issue) => (
              <li key={`${issue.tab}:${issue.field}`}>
                <button type="button" className="text-left underline decoration-amber-400 underline-offset-2 hover:decoration-amber-700"
                  onClick={() => setActiveTab(issue.tab)}>
                  {issue.message}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {localDraft.recovered && (
        <div data-testid="content-draft-recovery">
          <EditorDraftRecovery
            draft={localDraft.recovered}
            stale={localDraft.recovered.data.baseUpdatedAt !== baseUpdatedAt}
            onRestore={restoreDraft}
            onDiscard={localDraft.discardRecovery}
          />
        </div>
      )}

      {/* Tabs */}
      <div className="flex gap-1 border-b border-slate-200">
        {(["content", "seo", "settings"] as EditorTab[]).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setActiveTab(t)}
            className={`px-4 py-2 text-sm font-medium border-b-2 capitalize transition-colors ${
              activeTab === t
                ? "border-blue-600 text-blue-600"
                : "border-transparent text-slate-500 hover:text-slate-700"
            }`}
          >
            {t === "seo" ? "SEO & Tags" : t}
          </button>
        ))}
      </div>

      {/* ═══ Content Tab ═══ */}
      {activeTab === "content" && (
        <div className="grid grid-cols-3 gap-6">
          <div className="col-span-2 space-y-5">
            {/* Title */}
            <section className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Title *</label>
                <input
                  {...register("title")}
                  className="w-full rounded border border-slate-200 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                  placeholder="Content title..."
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Slug *</label>
                <Controller
                  name="slug"
                  control={control}
                  render={({ field }) => (
                    <SlugInput value={field.value} onChange={field.onChange} sourceValue={watchedTitle} />
                  )}
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Excerpt</label>
                <textarea
                  {...register("excerpt")}
                  rows={3}
                  className="w-full resize-none rounded border border-slate-200 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                  placeholder="Brief description..."
                />
              </div>
            </section>

            {/* Rich Content */}
            <section className="rounded-lg border border-slate-200 bg-white p-5">
              <label className="block text-sm font-medium text-slate-700 mb-2">Content</label>
              <Controller
                name="content"
                control={control}
                render={({ field }) => (
                  <RichEditor content={field.value} onChange={field.onChange} placeholder="Write your content..." />
                )}
              />
            </section>

            {/* Quick Links (exam content) */}
            {isExamContent && (
              <section className="rounded-lg border border-slate-200 bg-white p-5">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-slate-900">Quick Links</h2>
                  <button type="button" onClick={() => addQL({ label: "", url: "", isPDF: false, isOfficial: true })}
                    className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-1 text-xs text-slate-600 hover:bg-slate-200">
                    <Plus size={12} /> Add Link
                  </button>
                </div>
                <div className="space-y-2">
                  {qlFields.map((field, i) => (
                    <div key={field.id} className="flex gap-2 items-center">
                      <input {...register(`quickLinks.${i}.label`)} placeholder="Label"
                        className="flex-1 rounded border border-slate-200 px-2 py-1.5 text-sm focus:outline-none focus:border-blue-500" />
                      <input {...register(`quickLinks.${i}.url`)} placeholder="URL" type="url"
                        className="flex-1 rounded border border-slate-200 px-2 py-1.5 text-sm focus:outline-none focus:border-blue-500" />
                      <label className="flex items-center gap-1 text-xs whitespace-nowrap">
                        <input type="checkbox" {...register(`quickLinks.${i}.isPDF`)} /> PDF
                      </label>
                      <button type="button" onClick={() => removeQL(i)} className="text-slate-400 hover:text-red-500">
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                  {qlFields.length === 0 && <p className="text-xs text-slate-400">No quick links.</p>}
                </div>
              </section>
            )}

            {/* Important Dates (exam content) */}
            {isExamContent && (
              <section className="rounded-lg border border-slate-200 bg-white p-5">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-slate-900">Important Dates</h2>
                  <button type="button" onClick={() => addDate({ label: "", date: "", isUrgent: false })}
                    className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-1 text-xs text-slate-600 hover:bg-slate-200">
                    <Plus size={12} /> Add Date
                  </button>
                </div>
                <div className="space-y-2">
                  {dateFields.map((field, i) => (
                    <div key={field.id} className="flex gap-2 items-center">
                      <input {...register(`importantDates.${i}.label`)} placeholder="e.g. Exam Date"
                        className="flex-1 rounded border border-slate-200 px-2 py-1.5 text-sm focus:outline-none focus:border-blue-500" />
                      <input {...register(`importantDates.${i}.date`)} type="date"
                        className="rounded border border-slate-200 px-2 py-1.5 text-sm focus:outline-none" />
                      <label className="flex items-center gap-1 text-xs whitespace-nowrap">
                        <input type="checkbox" {...register(`importantDates.${i}.isUrgent`)} /> Urgent
                      </label>
                      <button type="button" onClick={() => removeDate(i)} className="text-slate-400 hover:text-red-500">
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                  {dateFields.length === 0 && <p className="text-xs text-slate-400">No dates added.</p>}
                </div>
              </section>
            )}
          </div>

          {/* Sidebar */}
          <div className="space-y-5">
            {/* Content Type Selector.
                Item 2 (Group 3): these three are DISTINCT axes, not duplicates —
                verified against code + data. Each gets a one-line role note so the
                editor isn't guessing what they do. No field removed, no values or
                defaults changed, no URL/schema impact.
                  • Content Type = route/content family (News vs Article) — decides
                    which public route family the post lives under.
                  • Section = topic/category AND part of the public URL
                    (/news/<section>/… , /blog/<section>/…).
                  • Post Type = editorial format/display label only (shown as a badge). */}
            <section className="rounded-lg border border-slate-200 bg-white p-4 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900">Type & Classification</h3>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Content Type *</label>
                <select {...register("contentType")}
                  className="w-full rounded border border-slate-200 px-2 py-1.5 text-sm focus:border-blue-500 focus:outline-none">
                  {ALL_CONTENT_TYPES.map((t) => (
                    <option key={t.value} value={t.value}>{t.label}</option>
                  ))}
                </select>
                <p className="text-[11px] text-slate-400 mt-0.5">Content family — sets which route the post lives under (News vs Article).</p>
              </div>

              {/* Section (articles/news) */}
              {!isExamContent && (
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Section</label>
                  <select {...register("section")}
                    className="w-full rounded border border-slate-200 px-2 py-1.5 text-sm focus:border-blue-500 focus:outline-none">
                    <option value="">None</option>
                    {BLOG_SECTIONS.map((s) => (
                      <option key={s.value} value={s.value}>{s.label}</option>
                    ))}
                  </select>
                  <p className="text-[11px] text-slate-400 mt-0.5">Topic category — appears in the public URL (e.g. /news/&lt;section&gt;/…). Changing it later changes the post's URL.</p>
                </div>
              )}

              {/* Post Type (articles/news) */}
              {!isExamContent && (
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Post Type</label>
                  <select {...register("postType")}
                    className="w-full rounded border border-slate-200 px-2 py-1.5 text-sm focus:border-blue-500 focus:outline-none">
                    <option value="">None</option>
                    {POST_TYPES.map((p) => (
                      <option key={p.value} value={p.value}>{p.label}</option>
                    ))}
                  </select>
                  <p className="text-[11px] text-slate-400 mt-0.5">Format label shown as a badge on cards. Display only — does not affect the URL or routing.</p>
                </div>
              )}
            </section>

            {/* Exam Linking */}
            <section className="rounded-lg border border-slate-200 bg-white p-4 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900">
                Linked Exam {isExamContent && <span className="text-red-500">*</span>}
              </h3>
              <div className="relative">
                <input
                  value={watch("examEntityName") || examSearch}
                  onChange={(e) => {
                    setExamSearch(e.target.value);
                    if (!e.target.value) {
                      setValue("examId", "", { shouldDirty: true });
                      setValue("examEntityName", "", { shouldDirty: true });
                    }
                  }}
                  placeholder="Search exam name…"
                  className="w-full rounded border border-slate-200 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                />
                {examResults.length > 0 && (
                  <div className="absolute left-0 right-0 top-full z-10 mt-1 max-h-48 overflow-y-auto rounded border border-slate-200 bg-white shadow-md">
                    {examResults.map((e) => (
                      <button key={e.id} type="button" onClick={() => selectExam(e)}
                        className="flex w-full items-center gap-2 px-3 py-2 text-sm hover:bg-slate-50 text-left">
                        <span className="font-medium text-slate-900">{e.name}</span>
                        <span className="text-xs text-slate-400 capitalize">{e.pillar.replace(/-/g, " ")}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              {watch("examId") && (
                <p className="text-xs text-green-600">✓ Linked to exam</p>
              )}
            </section>

            {/* Author (for articles/news) */}
            {!isExamContent && (
              <section className="rounded-lg border border-slate-200 bg-white p-4 space-y-3">
                <h3 className="text-sm font-semibold text-slate-900">Author</h3>
                <select {...register("authorId")}
                  onChange={(e) => {
                    const selected = authors.find((a) => a.id === e.target.value);
                    setValue("authorId", e.target.value, { shouldDirty: true });
                    setValue("authorName", selected?.name ?? "", { shouldDirty: true });
                  }}
                  className="w-full rounded border border-slate-200 px-2 py-1.5 text-sm focus:border-blue-500 focus:outline-none">
                  <option value="">Select Author</option>
                  {authors.map((a) => (
                    <option key={a.id} value={a.id}>{a.name}</option>
                  ))}
                </select>
              </section>
            )}

            {/* Source (for news) */}
            {!isExamContent && (
              <section className="rounded-lg border border-slate-200 bg-white p-4 space-y-3">
                <h3 className="text-sm font-semibold text-slate-900">Source</h3>
                <input {...register("source")} placeholder="Source name"
                  className="w-full rounded border border-slate-200 px-2 py-1.5 text-sm focus:outline-none focus:border-blue-500" />
                <input {...register("sourceLink")} placeholder="Source URL" type="url"
                  className="w-full rounded border border-slate-200 px-2 py-1.5 text-sm focus:outline-none focus:border-blue-500" />
              </section>
            )}
          </div>
        </div>
      )}

      {/* ═══ SEO & Tags Tab ═══ */}
      {activeTab === "seo" && (
        <div className="max-w-3xl space-y-5">
          <section className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900">SEO</h2>
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-sm font-medium text-slate-700">SEO Title</label>
                <span className={cn("text-xs", seoTitleLen > 60 ? "text-red-500" : "text-slate-400")}>
                  {seoTitleLen}/60
                </span>
              </div>
              <input {...register("seoTitle")} placeholder="SEO-optimized title"
                className="w-full rounded border border-slate-200 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none" />
            </div>
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-sm font-medium text-slate-700">SEO Description</label>
                <span className={cn("text-xs", seoDescLen > 160 ? "text-red-500" : "text-slate-400")}>
                  {seoDescLen}/160
                </span>
              </div>
              <textarea {...register("seoDescription")} rows={3} placeholder="Meta description for search engines"
                className="w-full resize-none rounded border border-slate-200 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none" />
            </div>
          </section>

          <section className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900">Tags</h2>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Tags (comma-separated)</label>
              <input {...register("tags")} placeholder="exam, result, 2025, upsc"
                className="w-full rounded border border-slate-200 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none" />
            </div>
          </section>

          <section className="rounded-lg border border-slate-200 bg-white p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">FAQs</h2>
              <button type="button" onClick={() => addFaq({ question: "", answer: "" })}
                className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-1 text-xs text-slate-600 hover:bg-slate-200">
                <Plus size={12} /> Add FAQ
              </button>
            </div>
            <div className="space-y-3">
              {faqFields.map((field, i) => (
                <div key={field.id} className="rounded border border-slate-100 bg-slate-50 p-3 space-y-2">
                  <div className="flex gap-2 items-start">
                    <input {...register(`faqs.${i}.question`)} placeholder="Question"
                      className="flex-1 rounded border border-slate-200 px-2 py-1.5 text-sm focus:outline-none focus:border-blue-500" />
                    <button type="button" onClick={() => removeFaq(i)} className="text-slate-400 hover:text-red-500 mt-1">
                      <Trash2 size={14} />
                    </button>
                  </div>
                  <textarea {...register(`faqs.${i}.answer`)} placeholder="Answer" rows={2}
                    className="w-full resize-none rounded border border-slate-200 px-2 py-1.5 text-sm focus:outline-none focus:border-blue-500" />
                  <FaqAnswerWarning control={control} name={`faqs.${i}.answer`} />
                </div>
              ))}
              {faqFields.length === 0 && <p className="text-xs text-slate-400">No FAQs added.</p>}
            </div>
          </section>
        </div>
      )}

      {/* ═══ Settings Tab ═══ */}
      {activeTab === "settings" && (
        <div className="max-w-3xl space-y-5">
          <section className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900">Publishing</h2>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Status</label>
                <select {...register("status")}
                  className="w-full rounded border border-slate-200 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none">
                  <option value="draft">Draft</option>
                  <option value="review">Review</option>
                  <option value="published">Published</option>
                  <option value="unpublished">Unpublished</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Published At</label>
                <input {...register("publishedAt")} type="datetime-local"
                  className="w-full rounded border border-slate-200 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none" />
              </div>
            </div>
          </section>

          <section className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900">Flags</h2>
            <div className="flex flex-wrap gap-6">
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" {...register("isFeatured")} className="h-4 w-4 rounded border-slate-300 text-blue-600" />
                <span className="text-sm text-slate-700">Featured</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" {...register("isBreaking")} className="h-4 w-4 rounded border-slate-300 text-red-600" />
                <span className="text-sm text-slate-700">Breaking</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" {...register("isPinned")} className="h-4 w-4 rounded border-slate-300 text-amber-600" />
                <span className="text-sm text-slate-700">Pinned</span>
              </label>
            </div>
          </section>

          <section className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900">Hindi Translation</h2>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Title (Hindi)</label>
              <input {...register("titleHindi")} placeholder="हिंदी शीर्षक"
                className="w-full rounded border border-slate-200 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Content (Hindi)</label>
              <textarea {...register("contentHindi")} rows={4} placeholder="हिंदी सामग्री..."
                className="w-full resize-none rounded border border-slate-200 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none" />
            </div>
          </section>
        </div>
      )}
      {pendingMode && (
        <UnsavedChangesDialog
          where="this article"
          saving={guardSaving}
          onSaveAndContinue={() => void resolveModeGuard("save")}
          onDiscard={() => void resolveModeGuard("discard")}
          onCancel={() => setPendingMode(null)}
        />
      )}
    </form>
    </EditorModeProvider>
  );
}
