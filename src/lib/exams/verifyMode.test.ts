/**
 * verifyMode.test.ts — V1 (owner batch 12). The pure half of slice B1.
 *
 * What these tests pin: a fact group with nothing stored never demands a tick,
 * the source link refuses every scheme but http(s), and the gate only opens when
 * the EXISTING verify rules (passed in as `reasons`) AND every tick are satisfied.
 */
import { describe, it, expect } from "vitest";
import {
  buildVerifyFacts,
  officialSourceHref,
  requiredTicks,
  verifyGateState,
  VERIFY_QUEUE_HREF,
  type VerifyFact,
} from "./verifyMode";

const FULL = {
  dates: [{ date: "2027-01-10", label: "Notification" }, { date: "2027-02-20", label: "Exam" }],
  vacancy: "400",
  fee: { general: 100, obc: 50 },
  eligibility: { ageMin: 16, qualification: "12th pass" },
  selectionAnswered: true,
};

describe("buildVerifyFacts", () => {
  it("reports the five reader-visible groups in decision order", () => {
    expect(buildVerifyFacts(FULL).map((f) => f.key)).toEqual([
      "dates",
      "vacancy",
      "fee",
      "eligibility",
      "selection",
    ]);
  });

  it("summarises what is stored instead of dumping raw jsonb", () => {
    const [dates, vacancy, fee, elig, selection] = buildVerifyFacts(FULL);
    expect(dates.summary).toContain("2 dates recorded");
    expect(vacancy.summary).toBe("400 posts");
    expect(fee.summary).toBe("2 fee groups recorded");
    expect(elig.summary).toBe("2 eligibility fields recorded");
    expect(selection.summary).toContain("answered");
  });

  it("counts only VALID ISO dates — an invalid row is not a fact to confirm", () => {
    const facts = buildVerifyFacts({ ...FULL, dates: [{ date: "2027-02-30" }, { date: "" }, { date: "2027-03-01" }] });
    expect(facts[0].summary).toContain("1 date recorded");
    expect(facts[0].filled).toBe(true);
  });

  it("a group with nothing stored is not filled and carries the tab to fix it in", () => {
    const facts = buildVerifyFacts({ dates: [], vacancy: "", fee: null, eligibility: null, selectionAnswered: false });
    expect(facts.every((f) => f.filled === false)).toBe(true);
    expect(facts.every((f) => f.summary === null)).toBe(true);
    expect(facts.find((f) => f.key === "selection")!.where).toBe("Identity tab");
    expect(facts.find((f) => f.key === "vacancy")!.where).toBe("Dates & Status tab");
  });

  it("treats zero/negative/blank vacancy and blank fee values as nothing stored", () => {
    const facts = buildVerifyFacts({ ...FULL, vacancy: "0", fee: { general: "", obc: null } });
    expect(facts.find((f) => f.key === "vacancy")!.filled).toBe(false);
    expect(facts.find((f) => f.key === "fee")!.filled).toBe(false);
  });
});

describe("officialSourceHref", () => {
  it("keeps a real https source and prefixes a bare domain", () => {
    expect(officialSourceHref("https://upsc.gov.in/notices")).toBe("https://upsc.gov.in/notices");
    expect(officialSourceHref("upsc.gov.in")).toBe("https://upsc.gov.in/");
  });

  it("refuses every non-http(s) scheme, so a bad field cannot become a live target", () => {
    expect(officialSourceHref("javascript:alert(document.cookie)")).toBeNull();
    expect(officialSourceHref("data:text/html,<script>x</script>")).toBeNull();
    expect(officialSourceHref("mailto:someone@example.com")).toBeNull();
    expect(officialSourceHref("file:///C:/Windows")).toBeNull();
  });

  it("refuses empty values and hosts that cannot be official sources", () => {
    expect(officialSourceHref("")).toBeNull();
    expect(officialSourceHref(null)).toBeNull();
    expect(officialSourceHref("   ")).toBeNull();
    expect(officialSourceHref("localhost")).toBeNull();
    expect(officialSourceHref("https://localhost:3000")).toBeNull();
  });
});

describe("verifyGateState", () => {
  const facts = buildVerifyFacts(FULL);

  it("blocks while any stored group is unticked, and says how many", () => {
    const gate = verifyGateState({ facts, ticked: {}, reasons: [], alreadyVerified: false });
    expect(gate.canVerify).toBe(false);
    expect(gate.blockers[0]).toBe("Tick 5 more fact groups you checked against the notice");
    expect(gate).toMatchObject({ ticksNeeded: 5, ticksDone: 0 });
  });

  it("opens only when every stored group is ticked AND the existing verify rules pass", () => {
    const ticked = Object.fromEntries(facts.map((f) => [f.key, true]));
    expect(verifyGateState({ facts, ticked, reasons: [], alreadyVerified: false }).canVerify).toBe(true);
    const blocked = verifyGateState({ facts, ticked, reasons: ["Official website is missing"], alreadyVerified: false });
    expect(blocked.canVerify).toBe(false);
    expect(blocked.blockers[0]).toBe("Official website is missing");
  });

  it("never asks for a tick on a group that stores nothing", () => {
    const partial = buildVerifyFacts({ ...FULL, vacancy: "", eligibility: null });
    expect(requiredTicks(partial)).toEqual(["dates", "fee", "selection"]);
    const ticked = { dates: true, fee: true, selection: true };
    expect(verifyGateState({ facts: partial, ticked, reasons: [], alreadyVerified: false }).canVerify).toBe(true);
  });

  it("a record with nothing stored at all cannot be verified from this panel", () => {
    const empty = buildVerifyFacts({ dates: [], vacancy: "", fee: null, eligibility: null, selectionAnswered: false });
    const gate = verifyGateState({ facts: empty, ticked: {}, reasons: [], alreadyVerified: false });
    expect(gate.canVerify).toBe(false);
    expect(gate.blockers).toEqual(["Nothing is stored to compare against the notice yet"]);
  });

  it("an already-verified record offers no second verification", () => {
    const ticked = Object.fromEntries(facts.map((f) => [f.key, true]));
    const gate = verifyGateState({ facts, ticked, reasons: [], alreadyVerified: true });
    expect(gate.canVerify).toBe(false);
    expect(gate.blockers[0]).toContain("Already verified");
  });

  it("puts the data/permission reasons BEFORE the tick reason (the human order)", () => {
    const gate = verifyGateState({
      facts,
      ticked: {},
      reasons: ["Requires the Publish Exam permission", "Add at least one valid important date"],
      alreadyVerified: false,
    });
    expect(gate.blockers.slice(0, 2)).toEqual([
      "Requires the Publish Exam permission",
      "Add at least one valid important date",
    ]);
  });
});

describe("the panel's queue link is the route that already exists", () => {
  it("is /needs-verification, never a new route", () => {
    expect(VERIFY_QUEUE_HREF).toBe("/needs-verification");
  });
});

describe("nothing here can write", () => {
  it("every export is a pure function or a constant string", () => {
    const facts: VerifyFact[] = buildVerifyFacts(FULL);
    expect(typeof buildVerifyFacts).toBe("function");
    expect(typeof VERIFY_QUEUE_HREF).toBe("string");
    // Building twice from the same input gives the same answer — no hidden state.
    expect(buildVerifyFacts(FULL)).toEqual(facts);
  });
});
