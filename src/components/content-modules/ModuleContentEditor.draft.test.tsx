import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ pending: false, scheduleAutosave: vi.fn(), updateBaseVersion: vi.fn() }));
vi.mock("@/hooks/useModuleAutosave", () => ({
  useModuleAutosave: () => ({ scheduleAutosave: mocks.scheduleAutosave, status: "idle", pending: mocks.pending, updateBaseVersion: mocks.updateBaseVersion }),
}));
vi.mock("@/components/entity-editor/modules/FieldRenderer", () => ({
  FieldRenderer: ({ field, value, onChange }: { field: { key: string }; value: unknown; onChange: (value: unknown) => void }) => (
    <input aria-label={field.key} value={String(value ?? "")} onChange={(event) => onChange(event.target.value)} />
  ),
}));

import { ModuleContentEditor } from "./ModuleContentEditor";

const fields = [{ key: "summary", label: "Summary", type: "text" }] as any;
const key = "iei:cms:draft:module:ed1:overview";

function seed(content: string, baseMetaUpdatedAt: string | null) {
  localStorage.setItem(key, JSON.stringify({
    version: 1,
    savedAt: "2026-11-27T10:00:00Z",
    data: { content: { summary: content }, baseMetaUpdatedAt },
  }));
}

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  mocks.pending = false;
});

describe("module autosave browser recovery", () => {
  it("offers a draft and restores it through the existing autosave path", async () => {
    seed("Unsaved module text", "2026-11-27T09:00:00Z");
    render(<ModuleContentEditor editionId="ed1" moduleSlug="overview" fields={fields} initialContent={{ summary: "Server", _meta: { updatedAt: "2026-11-27T09:00:00Z" } } as any} />);
    expect(await screen.findByText("Unsaved module changes from this browser are available.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Restore draft" }));
    expect(screen.getByLabelText("summary")).toHaveValue("Unsaved module text");
    expect(mocks.scheduleAutosave).toHaveBeenCalledWith({ summary: "Unsaved module text" });
  });

  it("warns when the stored module changed after the draft", async () => {
    seed("Old draft", "2026-11-27T09:00:00Z");
    render(<ModuleContentEditor editionId="ed1" moduleSlug="overview" fields={fields} initialContent={{ summary: "Newer server", _meta: { updatedAt: "2026-11-27T10:00:00Z" } } as any} />);
    expect(await screen.findByText(/This module changed after the browser draft/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Restore anyway" })).toBeInTheDocument();
  });

  it("persists a pending autosave before the debounce writes to the database", async () => {
    const view = render(<ModuleContentEditor editionId="ed1" moduleSlug="overview" fields={fields} initialContent={{ summary: "Server" } as any} />);
    fireEvent.change(screen.getByLabelText("summary"), { target: { value: "Typed module text" } });
    mocks.pending = true;
    view.rerender(<ModuleContentEditor editionId="ed1" moduleSlug="overview" fields={fields} initialContent={{ summary: "Server" } as any} />);
    await waitFor(() => {
      const raw = localStorage.getItem(key);
      expect(raw).toContain("Typed module text");
    });
  });
});
