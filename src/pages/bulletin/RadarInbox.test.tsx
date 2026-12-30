// @vitest-environment jsdom
import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { RadarInbox } from "./RadarInbox";
import { BulletinRadarPage } from "./BulletinRadarPage";
import { buildFixtureInbox } from "@/lib/bulletin/radar/fixtures";

function Location() {
  const location = useLocation();
  return <span data-testid="location">{location.pathname}{location.search}</span>;
}

function renderInbox(data = buildFixtureInbox(), onAddLead = vi.fn()) {
  const onDismiss = vi.fn();
  return render(
    <MemoryRouter initialEntries={["/bulletin/radar"]}>
      <Routes>
        <Route path="/bulletin/radar" element={<RadarInbox data={data} onDismiss={onDismiss} onAddLead={onAddLead} />} />
        <Route path="/exams/new" element={<Location />} />
        <Route path="/vacancies/quick-add" element={<Location />} />
        <Route path="/exams/:id" element={<Location />} />
        <Route path="/vacancies/:id" element={<Location />} />
        <Route path="/vacancies" element={<Location />} />
        <Route path="/settings" element={<Location />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("radar inbox", () => {
  it("shows the daily summary, source failures and offline trust labels", () => {
    renderInbox();
    expect(screen.getByRole("heading", { name: "Web radar" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /New since last visit/ })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("New since last visit")).toBeInTheDocument();
    expect(screen.getByText("Collector health")).toBeInTheDocument();
    expect(screen.getByText(/errors 8/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: /Baseline \(already there\)/ }));
    fireEvent.click(screen.getByRole("button", { name: "Show more" }));
    expect(screen.getAllByText(/unconfirmed - find the official notice/i).length).toBeGreaterThan(0);
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("filters by type, body, pillar and official-only", () => {
    const data = buildFixtureInbox();
    const target = data.items.find((item) => item.status === "new" && item.official && item.firstSeenAt > data.lastVisitAt)!;
    renderInbox(data);
    fireEvent.click(screen.getByLabelText("Official only"));
    fireEvent.change(screen.getByLabelText("Type"), { target: { value: target.type } });
    fireEvent.change(screen.getByLabelText("State / body"), { target: { value: target.sources[0].sourceBody } });
    fireEvent.change(screen.getByLabelText("Pillar"), { target: { value: target.pillar } });
    const cards = document.querySelectorAll("[data-radar-item]");
    expect(cards.length).toBeGreaterThan(0);
    expect(screen.queryByText(/unconfirmed - find the official notice/i)).not.toBeInTheDocument();
  });

  it("caps the daily list and offers show more", () => {
    renderInbox();
    fireEvent.click(screen.getByRole("tab", { name: /Baseline \(already there\)/ }));
    const initial = document.querySelectorAll("[data-radar-item]").length;
    expect(initial).toBe(25);
    fireEvent.click(screen.getByRole("button", { name: "Show more" }));
    expect(document.querySelectorAll("[data-radar-item]").length).toBeGreaterThan(25);
  });

  it("keeps baseline items separate from new and handled items", () => {
    renderInbox();
    expect(screen.getByRole("tab", { name: /Already handled \(0\)/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: /Baseline \(already there\)/ }));
    expect(document.querySelectorAll("[data-radar-item]").length).toBe(25);
    expect(screen.getAllByText("Baseline (already there)").length).toBeGreaterThan(0);
  });

  it("adds a manual lead through the same inbox action", async () => {
    const onAddLead = vi.fn();
    renderInbox(buildFixtureInbox(), onAddLead);
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "UPSC Manual Notice 2026" } });
    fireEvent.change(screen.getByLabelText("Notice link"), { target: { value: "https://upsc.gov.in/manual-notice.pdf" } });
    fireEvent.change(screen.getByLabelText("Notice title/text"), { target: { value: "UPSC Manual Notice 2026\nDiscarded body prose." } });
    fireEvent.click(screen.getByLabelText("I verified this lead comes from the selected official body"));
    fireEvent.click(screen.getByRole("button", { name: "Add to inbox" }));
    expect(onAddLead).toHaveBeenCalledWith(expect.objectContaining({
      sourceId: "upsc",
      title: "UPSC Manual Notice 2026",
      url: "https://upsc.gov.in/manual-notice.pdf",
      officialConfirmed: true,
    }));
    expect(await screen.findByRole("status")).toHaveTextContent(/official source present/i);
  });

  it("counts a fresh owner lead and merges an exact duplicate without double-counting", async () => {
    render(
      <MemoryRouter initialEntries={["/bulletin/radar"]}>
        <Routes>
          <Route path="/bulletin/radar" element={<BulletinRadarPage />} />
          <Route path="*" element={<div>editor</div>} />
        </Routes>
      </MemoryRouter>,
    );
    const badge = () => Number(screen.getByTestId("leads-today").textContent?.match(/\d+/)?.[0] ?? -1);
    const before = badge();
    fireEvent.change(screen.getByLabelText("Notice link"), { target: { value: "https://upsc.gov.in/batch21-owner-notice.pdf" } });
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "UPSC Batch Twenty One Notice 2026" } });
    fireEvent.click(screen.getByLabelText("I verified this lead comes from the selected official body"));
    fireEvent.click(screen.getByRole("button", { name: "Add to inbox" }));
    expect(await screen.findByRole("status")).toHaveTextContent(/official source present/i);
    expect(badge()).toBe(before + 1);
    // Same link and title again: the inbox merges, the counter must not move.
    fireEvent.change(screen.getByLabelText("Notice link"), { target: { value: "https://upsc.gov.in/batch21-owner-notice.pdf" } });
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "UPSC Batch Twenty One Notice 2026" } });
    fireEvent.click(screen.getByRole("button", { name: "Add to inbox" }));
    expect(await screen.findByRole("status")).toHaveTextContent(/merged into the existing inbox item/i);
    expect(badge()).toBe(before + 1);
  });

  it("shows exam eligibility and per-vacancy missing-link reasons", () => {
    renderInbox();
    const status = screen.getByRole("region", { name: "Page watch status" });
    expect(status).toHaveTextContent("3 published exams have official links");
    expect(status).toHaveTextContent("1 published vacancy needs an official link");
    expect(status).toHaveTextContent("UP Health Department 108 Ambulance Driver 2026 — needs an official link");
    fireEvent.click(within(status).getByRole("button", { name: "Open bulk-fill screen" }));
    expect(screen.getByTestId("location").textContent).toBe("/vacancies");
  });

  it("opens the existing draft flow with source facts and never writes", () => {
    renderInbox();
    const firstCard = document.querySelector("[data-radar-item]") as HTMLElement;
    fireEvent.click(within(firstCard).getByRole("button", { name: "Create draft" }));
    const location = screen.getByTestId("location").textContent ?? "";
    expect(location).toContain("/exams/new?");
    expect(decodeURIComponent(location)).toContain("sourceUrl=");
    expect(decodeURIComponent(location)).toContain("title=");
    expect(decodeURIComponent(location)).toContain("pillar=");
    expect(location).not.toContain("status=published");
  });

  it("opens a matched affected page without changing it", () => {
    const data = buildFixtureInbox();
    const target = data.items.find((item) => item.status === "new" && item.firstSeenAt > data.lastVisitAt)!;
    target.match = { pageId: "exam-ssc-cgl", pageKind: "exam", confidence: 0.98, reasons: ["official URL matches stored page URL"] };
    renderInbox(data);
    const heading = screen.getByRole("heading", { name: target.title });
    const card = heading.closest("article") as HTMLElement;
    fireEvent.click(within(card).getByRole("button", { name: "Open affected page" }));
    expect(screen.getByTestId("location").textContent).toBe("/exams/exam-ssc-cgl");
  });

  it("tells the editor when collection is paused by budget", () => {
    const data = buildFixtureInbox();
    data.runs[0] = { ...data.runs[0], status: "budget_exhausted", budgetExhausted: true };
    renderInbox(data);
    expect(screen.getByRole("alert")).toHaveTextContent(/Collection is paused/);
    expect(screen.getByRole("alert")).toHaveTextContent(/human review/);
  });

  it("shows a field-level proposed change for human review", () => {
    renderInbox();
    fireEvent.click(screen.getByRole("tab", { name: /Updates to existing/ }));
    fireEvent.click(screen.getByRole("button", { name: "Review change" }));
    expect(screen.getByRole("heading", { name: /Proposed change/ })).toBeInTheDocument();
    expect(screen.getByText(/field admit_card_url/)).toBeInTheDocument();
    expect(screen.getByText(/The radar does not change the page/)).toBeInTheDocument();
  });

  it("keeps dismiss and review actions local in the offline page", () => {
    render(
      <MemoryRouter initialEntries={["/bulletin/radar"]}>
        <Routes>
          <Route path="/bulletin/radar" element={<BulletinRadarPage />} />
          <Route path="*" element={<div>editor</div>} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByText(/Offline fixture mode/)).toBeInTheDocument();
    const firstCard = document.querySelector("[data-radar-item]") as HTMLElement;
    const title = within(firstCard).getByRole("heading").textContent;
    fireEvent.click(within(firstCard).getByRole("button", { name: "Dismiss" }));
    fireEvent.click(screen.getByRole("tab", { name: /Updates to existing/ }));
    fireEvent.click(screen.getByRole("button", { name: "Review change" }));
    fireEvent.click(screen.getByRole("button", { name: "Mark reviewed" }));
    fireEvent.click(screen.getByRole("tab", { name: /Already handled/ }));
    expect(within(screen.getByRole("region", { name: "Radar items" })).getByRole("heading", { name: title ?? "" })).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Handled change history" })).getByText(/IBPS RRB 2026: Admit card · reviewed/)).toBeInTheDocument();
  });
});
