import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(__dirname, "../../..");
const local = __dirname;
const shared = resolve(root, "src/lib/bulletin/radar");
const normalize = (value: string) => value.replace(/\r\n/g, "\n");

describe("bulletin radar Edge bundle", () => {
  it.each(["core.mjs", "collector.mjs", "types.ts", "core.d.mts", "collector.d.mts"])(
    "%s is a normalized byte-for-byte copy of the tested offline module",
    (name) => {
      expect(normalize(readFileSync(resolve(local, name), "utf8")))
        .toBe(normalize(readFileSync(resolve(shared, name), "utf8")));
    },
  );

  it("uses only same-directory runtime imports", () => {
    const source = readFileSync(resolve(local, "index.ts"), "utf8");
    const imports = [...source.matchAll(/from\s+"([^"]+)"/g)].map((match) => match[1]);
    expect(imports).toContain("https://esm.sh/@supabase/supabase-js@2");
    expect(imports).toContain("./collector.mjs");
    expect(imports).toContain("./core.mjs");
    expect(imports.some((spec) => spec.startsWith("../"))).toBe(false);
  });
});
