import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AIAutoFillDialog } from "./AIAutoFillDialog";
import { AISuggestion } from "./AISuggestion";
import { AI_DRAFT_LABEL, withAiDraftMeta } from "@/lib/ai/sourcePolicy";

vi.mock("@/hooks/useSettings", () => ({ useSettings: () => ({ getSetting: () => true }) }));
vi.mock("@/lib/ai/aiFillClient", () => ({ generateText: vi.fn().mockResolvedValue("Reviewable AI text") }));

describe("Batch 16 AI draft acceptance gates", () => {
  it("does not apply legacy auto-fill output until the reviewed draft is accepted", async () => {
    const onResult = vi.fn();
    const draft = withAiDraftMeta({ title: "Draft title", vacancy: 42 }, "Vacancy: 42 posts.");
    render(<AIAutoFillDialog open onClose={vi.fn()} onResult={onResult} extractFn={vi.fn().mockResolvedValue(draft)} />);

    fireEvent.change(screen.getByPlaceholderText(/Paste the raw exam notification/), { target: { value: "Vacancy: 42 posts." } });
    fireEvent.click(screen.getByRole("button", { name: "Extract for review" }));

    expect(await screen.findByText(AI_DRAFT_LABEL)).toBeInTheDocument();
    expect(onResult).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Accept reviewed draft" }));
    expect(onResult).toHaveBeenCalledWith(draft);
  });

  it("does not apply a shared AI suggestion until the reviewed draft is accepted", async () => {
    const onResult = vi.fn();
    render(<AISuggestion promptKey="fullContent" vars={{ examName: "Example exam" }} onResult={onResult} label="Generate" />);

    fireEvent.click(screen.getByRole("button", { name: "Generate" }));
    expect(await screen.findByText(AI_DRAFT_LABEL)).toBeInTheDocument();
    expect(onResult).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Accept reviewed draft" }));
    await waitFor(() => expect(onResult).toHaveBeenCalledWith("Reviewable AI text"));
  });
});
