import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getPageById: vi.fn(),
  createPage: vi.fn(),
  updatePage: vi.fn(),
  navigate: vi.fn(),
  revalidatePath: vi.fn(),
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}));

vi.mock("@/services/pageService", () => ({
  getPageById: mocks.getPageById,
  createPage: mocks.createPage,
  updatePage: mocks.updatePage,
}));
vi.mock("@/lib/api/frontend", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "u1" } }) }));
vi.mock("react-router-dom", () => ({
  useParams: () => ({ id: "p1" }),
  useNavigate: () => mocks.navigate,
}));
vi.mock("sonner", () => ({ toast: mocks.toast }));
vi.mock("@/components/shared/RichEditor", () => ({
  RichEditor: ({ content, onChange }: { content: string; onChange: (value: string) => void }) => (
    <textarea aria-label="Page content" value={content} onChange={(event) => onChange(event.target.value)} />
  ),
}));

import { PageEditPage } from "./PageEditPage";
import { SaveConflictError } from "@/lib/editor/saveSafety";

const page = {
  id: "p1", slug: "about", title: "About", content: "<p>Server</p>",
  metaTitle: "", metaDescription: "", isSystem: true, status: "published" as const,
  orderIndex: 0, createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-11-27T10:00:00Z", updatedBy: "u1",
};

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  mocks.getPageById.mockResolvedValue(page);
  mocks.updatePage.mockResolvedValue(page);
  mocks.revalidatePath.mockResolvedValue({ success: true });
});

describe("PageEditPage save safety", () => {
  it("restores unsaved work after a refresh instead of silently discarding it", async () => {
    const first = render(<PageEditPage />);
    const title = await screen.findByDisplayValue("About");
    fireEvent.change(title, { target: { value: "About — unsaved" } });
    await waitFor(() => {
      const raw = localStorage.getItem("iei:cms:draft:page:p1");
      expect(raw).toContain("About — unsaved");
    });
    first.unmount();

    render(<PageEditPage />);
    expect(await screen.findByText(/Unsaved changes from/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Restore draft" }));
    expect(screen.getByDisplayValue("About — unsaved")).toBeInTheDocument();
  });

  it("passes the loaded timestamp and shows a conflict error id", async () => {
    mocks.updatePage.mockRejectedValue(new SaveConflictError("This page"));
    render(<PageEditPage />);
    fireEvent.change(await screen.findByDisplayValue("About"), { target: { value: "My newer title" } });
    fireEvent.click(screen.getAllByRole("button", { name: "Save & Sync" })[0]);
    expect(await screen.findByRole("alert")).toHaveTextContent(/Error id: PAGE-SAVE-/);
    expect(screen.getByRole("alert")).toHaveTextContent(/changed since you opened it/);
    expect(mocks.updatePage).toHaveBeenCalledWith(
      "p1",
      expect.objectContaining({ title: "My newer title" }),
      "u1",
      page.updatedAt,
    );
  });

  it("keeps a failed save in the browser and reports a network error id", async () => {
    mocks.updatePage.mockRejectedValue(new Error("network down"));
    render(<PageEditPage />);
    fireEvent.change(await screen.findByDisplayValue("About"), { target: { value: "Keep this" } });
    fireEvent.click(screen.getAllByRole("button", { name: "Save & Sync" })[0]);
    expect(await screen.findByRole("alert")).toHaveTextContent(/network down.*Error id: PAGE-SAVE-/);
    expect(localStorage.getItem("iei:cms:draft:page:p1")).toContain("Keep this");
  });

  it("clears the browser draft after a successful save", async () => {
    render(<PageEditPage />);
    fireEvent.change(await screen.findByDisplayValue("About"), { target: { value: "Saved title" } });
    await waitFor(() => expect(localStorage.getItem("iei:cms:draft:page:p1")).toContain("Saved title"));
    fireEvent.click(screen.getAllByRole("button", { name: "Save & Sync" })[0]);
    await waitFor(() => expect(mocks.updatePage).toHaveBeenCalled());
    await waitFor(() => expect(localStorage.getItem("iei:cms:draft:page:p1")).toBeNull());
  });
});
