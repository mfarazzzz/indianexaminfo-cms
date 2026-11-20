/**
 * @vitest-environment jsdom
 * VerifyModePanel.test.tsx — V1 (owner batch 12): the panel's shape and the ONE
 * hard rule of this slice, that it cannot verify anything by itself.
 *
 * The wiring assertions at the bottom read the editor source (the same
 * source-scan pattern needsVerification.wiring.test.ts uses) because the promise
 * being made is about WHERE the button's callback comes from: the editor's
 * existing handleVerifyToggle -> setExamVerification, behind a flag that is off
 * by default. A component test alone cannot see that.
 */
import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render, screen, fireEvent } from "@testing-library/react";
import { VerifyModePanel } from "./VerifyModePanel";
import { buildVerifyFacts, VERIFY_QUEUE_HREF } from "@/lib/exams/verifyMode";

const FACTS = buildVerifyFacts({
  dates: [{ date: "2027-01-10" }],
  vacancy: "400",
  fee: { general: 100 },
  eligibility: { qualification: "12th" },
  selectionAnswered: true,
});

const base = {
  facts: FACTS,
  officialWebsite: "https://upsc.gov.in",
  reasons: [] as string[],
  verifiedAt: null as string | null,
  busy: false,
  onVerify: () => {},
  nextHref: VERIFY_QUEUE_HREF,
};

const tickAll = () => {
  for (const f of FACTS) fireEvent.click(screen.getByTestId(`verify-mode-tick-${f.key}`));
};

describe("VerifyModePanel", () => {
  it("shows the source as a safe new-tab link", () => {
    render(<VerifyModePanel {...base} />);
    const a = screen.getByTestId("verify-mode-source");
    expect(a.getAttribute("href")).toBe("https://upsc.gov.in/");
    expect(a.getAttribute("target")).toBe("_blank");
    expect(a.getAttribute("rel")).toContain("noopener");
  });

  it("renders a stored non-URL as TEXT, never as a link", () => {
    render(<VerifyModePanel {...base} officialWebsite="javascript:alert(1)" />);
    expect(screen.queryByTestId("verify-mode-source")).toBeNull();
    expect(screen.getByTestId("verify-mode-source-missing")).toHaveTextContent("not a usable link");
    expect(screen.queryByRole("link", { name: /official source/i })).toBeNull();
  });

  it("says what is missing instead of claiming a source when the field is empty", () => {
    render(<VerifyModePanel {...base} officialWebsite="" />);
    expect(screen.getByTestId("verify-mode-source-missing")).toHaveTextContent("No official website");
  });

  it("paints all five fact groups with their stored summary", () => {
    render(<VerifyModePanel {...base} />);
    expect(screen.getByTestId("verify-mode-facts").querySelectorAll("li")).toHaveLength(5);
    expect(screen.getByTestId("verify-mode-fact-vacancy")).toHaveTextContent("400 posts");
  });

  it("a group with nothing stored gets no checkbox and cannot block the button", () => {
    const facts = buildVerifyFacts({ dates: [{ date: "2027-01-10" }], vacancy: "", fee: null, eligibility: null, selectionAnswered: false });
    render(<VerifyModePanel {...base} facts={facts} />);
    expect(screen.queryByTestId("verify-mode-tick-vacancy")).toBeNull();
    expect(screen.getByTestId("verify-mode-empty-vacancy")).toHaveTextContent("Nothing stored");
    expect(screen.getByTestId("verify-mode-progress")).toHaveTextContent("0 of 1 fact groups checked");
  });

  it("is disabled until every stored group is ticked, then calls onVerify ONCE on click", () => {
    const onVerify = vi.fn();
    render(<VerifyModePanel {...base} onVerify={onVerify} />);
    const button = screen.getByTestId("verify-mode-submit") as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(screen.getByTestId("verify-mode-blocker")).toHaveTextContent("Tick 5 more fact groups");
    expect(onVerify).not.toHaveBeenCalled(); // nothing fires by itself

    tickAll();
    expect((screen.getByTestId("verify-mode-submit") as HTMLButtonElement).disabled).toBe(false);
    expect(screen.queryByTestId("verify-mode-blocker")).toBeNull();
    expect(onVerify).not.toHaveBeenCalled(); // ticking is not verifying

    fireEvent.click(screen.getByTestId("verify-mode-submit"));
    expect(onVerify).toHaveBeenCalledTimes(1);
  });

  it("never fires onVerify on mount, flag or not", () => {
    const onVerify = vi.fn();
    render(<VerifyModePanel {...base} onVerify={onVerify} />);
    render(<VerifyModePanel {...base} facts={[]} onVerify={onVerify} />);
    expect(onVerify).not.toHaveBeenCalled();
  });

  it("an existing verify rule keeps the button shut even with every tick", () => {
    const onVerify = vi.fn();
    render(<VerifyModePanel {...base} onVerify={onVerify} reasons={["Requires the Publish Exam permission"]} />);
    tickAll();
    expect((screen.getByTestId("verify-mode-submit") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByTestId("verify-mode-blocker")).toHaveTextContent("Requires the Publish Exam permission");
    expect(onVerify).not.toHaveBeenCalled();
  });

  it("a verified record shows its stamp and offers no second verification", () => {
    render(<VerifyModePanel {...base} verifiedAt="2026-11-01T10:00:00Z" />);
    expect(screen.getByTestId("verify-mode-stamp")).toHaveTextContent("Verified");
    expect((screen.getByTestId("verify-mode-submit") as HTMLButtonElement).disabled).toBe(true);
  });

  it("stays disabled while a write is already in flight", () => {
    render(<VerifyModePanel {...base} busy />);
    tickAll();
    expect((screen.getByTestId("verify-mode-submit") as HTMLButtonElement).disabled).toBe(true);
  });

  it("sends the editor to the existing triage list for the next record", () => {
    render(<VerifyModePanel {...base} />);
    expect(screen.getByTestId("verify-mode-next").getAttribute("href")).toBe("/needs-verification");
  });

  it("states on screen that ticking saves nothing", () => {
    render(<VerifyModePanel {...base} />);
    expect(screen.getByTestId("verify-mode-panel")).toHaveTextContent("it saves nothing");
  });
});

describe("wiring (source scan)", () => {
  // Same reader the S3.2 wiring test uses: jsdom's import.meta.url is not a file URL.
  const read = (rel: string) => readFileSync(resolve(__dirname, rel), "utf8");
  const editor = read("../../pages/entrance-exams/EntranceExamEditorPage.tsx");
  const flags = read("../../config/featureFlags.ts");

  it("is behind VERIFY_MODE and that flag is OFF by default", () => {
    expect(editor).toContain('flagOn("VERIFY_MODE")');
    expect(flags).toMatch(/VERIFY_MODE:\s*false/);
  });

  it("gets its verify callback from the editor's existing verification path", () => {
    // The panel's onVerify must be the SAME handler the header control uses.
    expect(editor).toContain("onVerify={() => void handleVerifyToggle(true)}");
    expect(editor).toContain("const handleVerifyToggle = async (wantVerify: boolean) =>");
    expect(editor).toContain("await setExamVerification(exam.id, wantVerify, user?.id ?? null)");
  });

  it("adds no second write path and never touches the trigger", () => {
    // Exactly ONE call site in the editor (the header control and this panel share it).
    expect(editor.match(/setExamVerification\(/g) ?? []).toHaveLength(1);
    const panel = read("./VerifyModePanel.tsx");
    // The panel NAMES the service in its header comment (it explains what it does not do);
    // what it must not contain is an import or a call site of it.
    expect(panel).not.toMatch(/setExamVerification\s*\(/);
    expect(panel).not.toContain("@/services/examService");
    expect(panel).not.toContain("supabase");
    expect(panel).not.toContain("useEffect");
  });

  it("does not render for a new, unsaved record", () => {
    expect(editor).toContain('flagOn("VERIFY_MODE") && exam && (');
  });
});
