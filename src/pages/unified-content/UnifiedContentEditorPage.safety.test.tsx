/**
 * UnifiedContentEditorPage.safety.test.tsx — Phase 2, step 1b on the real screen.
 *
 * The three affordances the owner asked for, each proven the way the vacancy and pages editors
 * prove them (`PageEditPage.saveSafety.test.tsx` is the template):
 *  1. STALE-WRITE GUARD — the loaded `updated_at` goes to the service, a conflict is said in words
 *     with an error id, and the 5-second autosave stops retrying a write that has already lost.
 *  2. REQUIRED-FIELD GATE — the service is not called at all when the gate refuses, and the refusal
 *     stays on the screen.
 *  3. DRAFT RECOVERY — the browser copy from an earlier visit is offered, never applied on its own,
 *     says so when the record has moved since, restores without writing, and is dropped by a save.
 *
 * The last group is step 0's promise: with Detailed as the only built mode, the screen renders no
 * toggle and behaves exactly as it did before the shell existed.
 */
// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { UnifiedContentEditorPage } from "@/pages/unified-content/UnifiedContentEditorPage";
import { SaveConflictError } from "@/lib/editor/saveSafety";
import { editorDraftKey } from "@/lib/editor/draftStorage";

const mocks = vi.hoisted(() => ({
  getUnifiedContentById: vi.fn(),
  createUnifiedContent: vi.fn(),
  updateUnifiedContent: vi.fn(),
  navigate: vi.fn(),
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}));

// The service keeps EXAM_CONTENT_TYPES (the gate imports it) while its calls are replaced.
vi.mock("@/services/unifiedContentService", async () => {
  const actual = await vi.importActual("@/services/unifiedContentService");
  return { ...actual, ...mocks };
});
vi.mock("@/services/examService", () => ({ searchExams: vi.fn(async () => []) }));
vi.mock("@/services/blogService", () => ({ getAuthors: vi.fn(async () => []) }));
vi.mock("@/lib/ai/autofill", () => ({ autoFillContentPost: vi.fn() }));
vi.mock("sonner", () => ({ toast: mocks.toast }));
vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({
    user: { id: "u1", email: "e@x.in", profile: { name: "Owner", roleSlug: "admin", permissions: [] } },
    permissions: [], isLoading: false, signIn: vi.fn(), signOut: vi.fn(), refreshUser: vi.fn(),
  }),
}));
vi.mock("@/components/shared/RichEditor", () => ({
  RichEditor: ({ content, onChange }: { content: string; onChange: (value: string) => void }) => (
    <textarea aria-label="Article content" value={content} onChange={(event) => onChange(event.target.value)} />
  ),
}));

const ID = "11111111-1111-4111-8111-111111111111";
const LOADED_AT = "2026-11-27T10:00:00Z";

function post(over: Record<string, unknown> = {}) {
  return {
    id: ID, slug: "up-police-constable-result-2026", title: "UP Police Constable Result 2026",
    excerpt: "Declared today.", content: "<p>The result is out.</p>",
    contentType: "result", section: "", postType: "", pillar: "government-exams",
    status: "draft", examId: "e1", examEntityName: "UP Police Constable",
    authorId: "", authorName: "", tags: ["up police", "result"],
    faqs: [{ question: "Where can I check it?", answer: "On the official site." }],
    seoTitle: "", seoDescription: "", isFeatured: false, isBreaking: false, isPinned: false,
    views: 0, publishedAt: null, titleHindi: "", contentHindi: "", source: "", sourceLink: "",
    quickLinks: [], importantDates: [], contentTypeData: {}, attachmentUrls: {},
    createdAt: "2026-11-01T00:00:00Z", updatedAt: LOADED_AT, ...over,
  };
}

function mount() {
  return render(
    <MemoryRouter initialEntries={[`/content/${ID}`]}>
      <Routes>
        <Route path="/content/:id" element={<UnifiedContentEditorPage />} />
        <Route path="/content" element={<div>list</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

const saveButton = async () => screen.findByRole("button", { name: "Save" });

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  mocks.getUnifiedContentById.mockResolvedValue(post() as never);
  mocks.updateUnifiedContent.mockResolvedValue(post() as never);
});

describe("stale-write guard", () => {
  it("sends the timestamp the screen loaded, not a guess", async () => {
    mount();
    fireEvent.change(await screen.findByDisplayValue("UP Police Constable Result 2026"), {
      target: { value: "UP Police Constable Result 2026 (edited)" },
    });
    fireEvent.click(await saveButton());

    await waitFor(() => expect(mocks.updateUnifiedContent).toHaveBeenCalled());
    expect(mocks.updateUnifiedContent).toHaveBeenCalledWith(
      ID,
      expect.objectContaining({ title: "UP Police Constable Result 2026 (edited)" }),
      LOADED_AT,
    );
  });

  it("adopts the server's newer timestamp after a successful save", async () => {
    const moved = "2026-11-27T11:00:00Z";
    mocks.updateUnifiedContent.mockResolvedValue(post({ updatedAt: moved }) as never);
    mount();

    const title = await screen.findByDisplayValue("UP Police Constable Result 2026");
    fireEvent.change(title, { target: { value: "First edit" } });
    fireEvent.click(await saveButton());
    await waitFor(() => expect(mocks.updateUnifiedContent).toHaveBeenCalledTimes(1));

    fireEvent.change(title, { target: { value: "Second edit" } });
    fireEvent.click(await saveButton());
    await waitFor(() => expect(mocks.updateUnifiedContent).toHaveBeenCalledTimes(2));
    // The second write must compare against the row the server returned, not the one first loaded.
    expect(mocks.updateUnifiedContent.mock.calls[1][2]).toBe(moved);
  });

  it("says a conflict in words and keeps it on the screen with an error id", async () => {
    mocks.updateUnifiedContent.mockRejectedValue(new SaveConflictError("This content"));
    mount();

    fireEvent.change(await screen.findByDisplayValue("UP Police Constable Result 2026"), {
      target: { value: "My older edit" },
    });
    fireEvent.click(await saveButton());

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/changed since you opened it/);
    expect(alert).toHaveTextContent(/Reload the latest version/);
    expect(alert.textContent).toMatch(/Error id: CONTENT-SAVE-[A-Z0-9-]+/);
  });

  /**
   * The autosave is the reason this matters here: unlike the other editors, /content/:id writes on
   * a timer, so an unresolved conflict would otherwise re-send the same losing row every 5 seconds
   * — a toast storm and, before the guard, a silent overwrite of the other author's work.
   */
  it("pauses the autosave after a conflict instead of retrying the losing write", async () => {
    mocks.updateUnifiedContent.mockRejectedValue(new SaveConflictError("This content"));
    mount();

    const title = await screen.findByDisplayValue("UP Police Constable Result 2026");
    fireEvent.change(title, { target: { value: "Edit one" } });
    fireEvent.click(await saveButton());
    await waitFor(() => expect(mocks.updateUnifiedContent).toHaveBeenCalledTimes(1));
    await screen.findByRole("alert");

    // A further keystroke re-arms the debounce; the pause is what must stop it from firing.
    fireEvent.change(title, { target: { value: "Edit two" } });
    await new Promise((resolve) => setTimeout(resolve, 5600));
    expect(mocks.updateUnifiedContent).toHaveBeenCalledTimes(1);
  }, 20000);

  it("still autosaves an untouched draft while nothing has conflicted (the pause is not a disable)", async () => {
    mount();
    const title = await screen.findByDisplayValue("UP Police Constable Result 2026");
    fireEvent.change(title, { target: { value: "Working on it" } });
    await waitFor(() => expect(mocks.updateUnifiedContent).toHaveBeenCalled(), { timeout: 9000 });
    expect(mocks.updateUnifiedContent).toHaveBeenCalledWith(ID, expect.objectContaining({ title: "Working on it" }), LOADED_AT);
  }, 20000);
});

describe("required-field gate", () => {
  it("does not reach the database when the title is empty", async () => {
    mount();
    const title = await screen.findByDisplayValue("UP Police Constable Result 2026");
    fireEvent.change(title, { target: { value: "" } });
    fireEvent.click(await saveButton());

    await waitFor(() => expect(mocks.toast.error).toHaveBeenCalled());
    expect(mocks.updateUnifiedContent).not.toHaveBeenCalled();
    expect(await screen.findByTestId("content-gate-issues")).toHaveTextContent(/title is required/i);
  });

  it("refuses a publish whose FAQ answer is a placeholder the site hides", async () => {
    mocks.getUnifiedContentById.mockResolvedValue(post({
      status: "published",
      faqs: [{ question: "What is the fee?", answer: "Not specified" }],
    }) as never);
    mount();

    fireEvent.click(await saveButton());

    await waitFor(() => expect(mocks.toast.error).toHaveBeenCalled());
    expect(mocks.updateUnifiedContent).not.toHaveBeenCalled();
    expect(await screen.findByTestId("content-gate-issues")).toHaveTextContent(/FAQ answer has no fact in it/);
    // The refusal also routes the author to the tab the FAQ lives on, so the fix is on screen.
    expect(await screen.findByDisplayValue("What is the fee?")).toBeTruthy();
  });

  it("refuses an image with no alt text, naming how many", async () => {
    mocks.getUnifiedContentById.mockResolvedValue(post({
      status: "published",
      content: '<p>See below.</p><img src="https://x.test/a.png"><img src="https://x.test/b.png" alt="">',
    }) as never);
    mount();

    fireEvent.click(await saveButton());

    expect(await screen.findByTestId("content-gate-issues")).toHaveTextContent(/2 images in the body have no alt text/);
    expect(mocks.updateUnifiedContent).not.toHaveBeenCalled();
  });

  it("leaves a draft with the same gaps saveable — half-written work is legitimate", async () => {
    mocks.getUnifiedContentById.mockResolvedValue(post({
      status: "draft",
      content: '<p>See below.</p><img src="https://x.test/a.png">',
      faqs: [{ question: "What is the fee?", answer: "TBD" }],
    }) as never);
    mount();

    fireEvent.click(await saveButton());
    await waitFor(() => expect(mocks.updateUnifiedContent).toHaveBeenCalled());
    expect(screen.queryByTestId("content-gate-issues")).toBeNull();
  });

  it("refuses a slug it cannot generate, and says to type one", async () => {
    mocks.getUnifiedContentById.mockResolvedValue(post({ title: "उत्तर प्रदेश पुलिस", slug: "" }) as never);
    mount();

    fireEvent.click(await screen.findByRole("button", { name: "Save" }));
    expect(await screen.findByTestId("content-gate-issues")).toHaveTextContent(/type one using letters, numbers and dashes/);
    expect(mocks.updateUnifiedContent).not.toHaveBeenCalled();
  });
});

describe("draft recovery", () => {
  it("mirrors unsaved work into this browser and offers it back after a reload", async () => {
    const first = mount();
    fireEvent.change(await screen.findByDisplayValue("UP Police Constable Result 2026"), {
      target: { value: "Half-written sentence" },
    });
    await waitFor(() => {
      expect(localStorage.getItem(editorDraftKey("content", ID))).toContain("Half-written sentence");
    });
    first.unmount();

    mount();
    expect(await screen.findByTestId("content-draft-recovery")).toHaveTextContent(/Unsaved changes from this browser/);
    fireEvent.click(screen.getByRole("button", { name: "Restore draft" }));
    expect(screen.getByDisplayValue("Half-written sentence")).toBeTruthy();
    // Restoring is a local act: it must not have written anything.
    expect(mocks.updateUnifiedContent).not.toHaveBeenCalled();
  });

  it("warns before restoring a draft whose record has moved", async () => {
    localStorage.setItem(editorDraftKey("content", ID), JSON.stringify({
      version: 1,
      savedAt: "2026-11-27T09:00:00.000Z",
      data: {
        values: { ...post(), title: "My browser copy", baseUpdatedAt: undefined },
        baseUpdatedAt: "2026-11-26T09:00:00Z",
      },
    }));
    mount();

    const banner = await screen.findByTestId("content-draft-recovery");
    expect(banner).toHaveTextContent(/This record changed after the browser draft was made/);
    expect(screen.getByRole("button", { name: "Restore anyway" })).toBeTruthy();
  });

  it("drops the stored copy once the record is saved", async () => {
    mount();
    const title = await screen.findByDisplayValue("UP Police Constable Result 2026");
    fireEvent.change(title, { target: { value: "Now saved" } });
    await waitFor(() => expect(localStorage.getItem(editorDraftKey("content", ID))).toContain("Now saved"));

    fireEvent.click(await saveButton());
    await waitFor(() => expect(mocks.updateUnifiedContent).toHaveBeenCalled());
    await waitFor(() => expect(localStorage.getItem(editorDraftKey("content", ID))).toBeNull());
  });

  it("lets the author discard the copy without touching the record", async () => {
    localStorage.setItem(editorDraftKey("content", ID), JSON.stringify({
      version: 1, savedAt: "2026-11-27T09:00:00.000Z",
      data: { values: { title: "Old browser copy" }, baseUpdatedAt: LOADED_AT },
    }));
    mount();

    fireEvent.click(await screen.findByRole("button", { name: "Discard" }));
    await waitFor(() => expect(screen.queryByTestId("content-draft-recovery")).toBeNull());
    expect(localStorage.getItem(editorDraftKey("content", ID))).toBeNull();
    expect(screen.getByDisplayValue("UP Police Constable Result 2026")).toBeTruthy();
  });
});

describe("step 0 promise: the toggle shell changes nothing on screen", () => {
  it("renders no mode control while Detailed is the only built mode", async () => {
    mount();
    await screen.findByDisplayValue("UP Police Constable Result 2026");
    expect(screen.queryByRole("radiogroup", { name: "Editor mode" })).toBeNull();
  });

  it("writes no mode preference while the editor is simply open", async () => {
    mount();
    await screen.findByDisplayValue("UP Police Constable Result 2026");
    expect(localStorage.getItem("iei:cms:mode:u1:content")).toBeNull();
    expect(localStorage.getItem("iei:cms:mode:u1")).toBeNull();
  });
});
