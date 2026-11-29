// @vitest-environment jsdom
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const flag = vi.fn((name: string) => Boolean(name));
vi.mock("@/config/featureFlags", () => ({ flagOn: (name: string) => flag(name) }));
vi.mock("@/services/radarService", () => ({
  loadRadarInboxData: vi.fn(),
  markRadarVisited: vi.fn(),
  setRadarKillSwitch: vi.fn(async () => undefined),
  setRadarCollectionEnabled: vi.fn(async () => undefined),
  setRadarDryRun: vi.fn(async () => undefined),
  setRadarSourceEnabled: vi.fn(async () => undefined),
  dismissRadarItem: vi.fn(async () => undefined),
  reviewRadarChange: vi.fn(async () => undefined),
  addRadarManualLead: vi.fn(async () => "item-1"),
  dryRunRadarNow: vi.fn(),
  RadarTablesAbsentError: class RadarTablesAbsentError extends Error {},
}));

import { BulletinRadarPage } from "./BulletinRadarPage";
import { buildFixtureInbox } from "@/lib/bulletin/radar/fixtures";
import { dryRunRadarNow, loadRadarInboxData, setRadarKillSwitch } from "@/services/radarService";

beforeEach(() => {
  vi.clearAllMocks();
  flag.mockReturnValue(true);
});

function renderPage() {
  return render(<MemoryRouter><BulletinRadarPage /></MemoryRouter>);
}

describe("Bulletin radar live wiring", () => {
  it("makes no live call while RADAR_LIVE is off and keeps controls local", async () => {
    flag.mockReturnValue(false);
    renderPage();
    expect(screen.getByText(/RADAR_LIVE is OFF/)).toBeInTheDocument();
    expect(loadRadarInboxData).not.toHaveBeenCalled();
    fireEvent.click(screen.getByLabelText(/Kill switch/));
    await waitFor(() => expect(screen.getByLabelText(/Kill switch/)).toBeChecked());
    expect(setRadarKillSwitch).not.toHaveBeenCalled();
  });

  it("falls back to fixtures with a clear banner when radar tables are absent", async () => {
    const { RadarTablesAbsentError } = await import("@/services/radarService");
    vi.mocked(loadRadarInboxData).mockRejectedValue(new RadarTablesAbsentError());
    renderPage();
    expect(await screen.findByText(/Live radar tables are absent/)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Web radar" })).toBeInTheDocument();
    expect(setRadarKillSwitch).not.toHaveBeenCalled();
  });

  it("loads live data and routes control changes through the permission-checked RPC", async () => {
    const initial = buildFixtureInbox();
    const changed = buildFixtureInbox();
    changed.settings.killSwitch = true;
    vi.mocked(loadRadarInboxData).mockResolvedValueOnce(initial).mockResolvedValueOnce(changed);
    renderPage();
    expect(await screen.findByText(/Live radar tables connected/)).toBeInTheDocument();
    expect(screen.getByText("Per-source results from the last run")).toBeInTheDocument();
    expect(setRadarKillSwitch).not.toHaveBeenCalled();
    fireEvent.click(screen.getByLabelText(/Kill switch/));
    await waitFor(() => expect(setRadarKillSwitch).toHaveBeenCalledWith(true));
    await waitFor(() => expect(loadRadarInboxData).toHaveBeenCalledTimes(2));
  });

  it("runs one dry-run request and shows returned titles/links without writing", async () => {
    vi.mocked(loadRadarInboxData).mockResolvedValue(buildFixtureInbox());
    vi.mocked(dryRunRadarNow).mockResolvedValue({
      ok: true, wrote: false, requestCount: 1, itemCount: 1,
      items: [{ title: "NTA notice", link: "https://nta.ac.in/notice.pdf", type: "exam_notification", official: true, trust: "official source present", status: "new" }],
      sources: [{ sourceId: "nta", status: "ok", httpStatus: 200, requestCount: 1, itemCount: 1, errorCode: null, errorMessage: null, durationMs: 10 }],
    });
    renderPage();
    await screen.findByText(/Live radar tables connected/);
    fireEvent.click(screen.getByRole("button", { name: "Run dry-run" }));
    expect(await screen.findByRole("link", { name: "NTA notice" })).toHaveAttribute("href", "https://nta.ac.in/notice.pdf");
    expect(dryRunRadarNow).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/Nothing was written/)).toBeInTheDocument();
  });
});
