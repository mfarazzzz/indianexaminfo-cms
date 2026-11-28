import { describe, expect, it } from "vitest";
import { validatePublicBulletin, type PublicBulletinInput } from "./publicBulletinModel";

const base: PublicBulletinInput = {
  title: "Result declared", excerpt: "The official result is available.", kind: "result",
  date: "2026-11-27", link: { type: "official", value: "https://official.example/result" }, status: "draft",
};

describe("public bulletin validation", () => {
  it("accepts a dated item with exactly one official source", () => {
    expect(validatePublicBulletin(base, "2026-11-27")).toEqual([]);
  });
  it("rejects future, impossible and missing dates", () => {
    expect(validatePublicBulletin({ ...base, date: "2026-11-28" }, "2026-11-27")).not.toEqual([]);
    expect(validatePublicBulletin({ ...base, date: "2026-02-30" }, "2026-11-27")).not.toEqual([]);
    expect(validatePublicBulletin({ ...base, date: "" }, "2026-11-27")).not.toEqual([]);
  });
  it("rejects unsafe official URLs and malformed related slugs", () => {
    expect(validatePublicBulletin({ ...base, link: { type: "official", value: "javascript:alert(1)" } }, "2026-11-27")).not.toEqual([]);
    expect(validatePublicBulletin({ ...base, link: { type: "exam", value: "../admin" } }, "2026-11-27")).not.toEqual([]);
  });
});
