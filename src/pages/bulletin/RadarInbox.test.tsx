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

function renderInbox(data = buildFixtureInbox()) {
  const onDismiss = vi.fn();
  return render(
    <MemoryRouter initialEntries={["/bulletin/radar"]}>
      <Routes>
        <Route path="/bulletin/radar" element={<RadarInbox data={data} onDismiss={onDismiss} />} />
        <Route path="/exams/new" element={<Location />} />
        <Route path="/vacancies/quick-add" element={<Location />} />
        <Route path="/exams/:id" element={<Location />} />
        <Route path="/vacancies/:id" element={<Location />} />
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
    const initial = document.querySelectorAll("[data-radar-item]").length;
    expect(initial).toBe(25);
    fireEvent.click(screen.getByRole("button", { name: "Show more" }));
    expect(document.querySelectorAll("[data-radar-item]").length).toBeGreaterThan(25);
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
