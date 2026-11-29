// @vitest-environment jsdom
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ permissions: ["manage_settings"] }) }));
vi.mock("@/services/pageTrafficService", () => ({
  importPageTraffic: vi.fn(async () => ({ upserted: 315, periodStart: "2026-09-01", periodEnd: "2026-09-27" })),
  getLatestTrafficPeriod: vi.fn(async () => null),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { GscTrafficImportCard } from "./GscTrafficImportCard";
import { importPageTraffic } from "@/services/pageTrafficService";
import { GSC_MAX_BYTES } from "@/lib/gscCsv";
import { toast } from "sonner";

const csv = readFileSync(resolve(process.cwd(), "docs/seo/gsc-pages-2026-09-27.csv"), "utf8");

beforeEach(() => vi.clearAllMocks());

describe("Search Console traffic import", () => {
  it("previews the real saved export and writes only after confirmation", async () => {
    render(<GscTrafficImportCard />);
    fireEvent.change(screen.getByLabelText("CSV or XLSX file"), { target: { files: [new File([csv], "gsc.csv", { type: "text/csv" })] } });
    fireEvent.change(screen.getByLabelText("Period start"), { target: { value: "2026-09-01" } });
    fireEvent.change(screen.getByLabelText("Period end"), { target: { value: "2026-09-27" } });
    fireEvent.click(screen.getByRole("button", { name: "Preview import" }));

    const preview = await screen.findByRole("region", { name: "Traffic import preview" });
    expect(preview).toHaveTextContent("315 valid rows");
    expect(preview).toHaveTextContent("Nothing has been written");
    expect(importPageTraffic).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /Confirm and import 315 rows/ }));
    await waitFor(() => expect(importPageTraffic).toHaveBeenCalledTimes(1));
    expect(importPageTraffic).toHaveBeenCalledWith(
      expect.arrayContaining([expect.objectContaining({ clicks: 186, impressions: 2786 })]),
      "2026-09-01",
      "2026-09-27",
      { confirmed: true },
    );
  });

  it("refuses a file over 5 MiB before reading or writing", async () => {
    const bigFile = { name: "big.csv", size: GSC_MAX_BYTES + 1, text: vi.fn(), arrayBuffer: vi.fn() } as unknown as File;
    render(<GscTrafficImportCard />);
    fireEvent.change(screen.getByLabelText("CSV or XLSX file"), { target: { files: [bigFile] } });
    fireEvent.change(screen.getByLabelText("Period start"), { target: { value: "2026-09-01" } });
    fireEvent.change(screen.getByLabelText("Period end"), { target: { value: "2026-09-27" } });
    fireEvent.click(screen.getByRole("button", { name: "Preview import" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("5 MB")));
    expect(bigFile.arrayBuffer).not.toHaveBeenCalled();
    expect(bigFile.text).not.toHaveBeenCalled();
    expect(importPageTraffic).not.toHaveBeenCalled();
  });
});
