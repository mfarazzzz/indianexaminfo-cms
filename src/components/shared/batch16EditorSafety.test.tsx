import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { EditorDraftRecovery } from "./EditorDraftRecovery";

const root = resolve(__dirname, "../..");
const read = (path: string) => readFileSync(resolve(root, path), "utf8");

describe("Batch 16 editor safety wiring", () => {
  it("offers an explicit restore/discard choice for a stale browser draft", () => {
    const onRestore = vi.fn();
    const onDiscard = vi.fn();
    render(<EditorDraftRecovery draft={{ version: 1, savedAt: "2026-11-27T10:00:00Z", data: {} }} stale onRestore={onRestore} onDiscard={onDiscard} />);
    expect(screen.getByText(/changed after the browser draft was made/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Restore anyway" }));
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(onRestore).toHaveBeenCalledOnce();
    expect(onDiscard).toHaveBeenCalledOnce();
  });

  it("passes loaded timestamps and keeps browser recovery in all four editors", () => {
    expect(read("pages/sarkari-naukri/SarkariNaukriEditPage.tsx")).toContain("updateSarkariNaukri(id!, item, baseUpdatedAt ?? undefined)");
    expect(read("components/entrance-exams/ResourcesTab.tsx")).toContain("updateResource(editingId, form, baseUpdatedAt ?? current?.updatedAt)");
    expect(read("components/entrance-exams/SyllabusTab.tsx")).toContain("updateSubject(id, { subject: value }, rowBaseUpdatedAt[id])");
    expect(read("pages/bulletin/PublicBulletinPublisherPage.tsx")).toContain("savePublicBulletin(selected, { ...form, status }, baseUpdatedAt ?? undefined)");
    for (const file of [
      "pages/sarkari-naukri/SarkariNaukriEditPage.tsx",
      "components/entrance-exams/ResourcesTab.tsx",
      "components/entrance-exams/SyllabusTab.tsx",
      "pages/bulletin/PublicBulletinPublisherPage.tsx",
    ]) {
      expect(read(file)).toContain("useLocalDraft");
      expect(read(file)).toContain("EditorDraftRecovery");
      expect(read(file)).toContain("formatSaveFailure");
    }
  });
});
