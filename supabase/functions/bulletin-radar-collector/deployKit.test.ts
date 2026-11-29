import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const kitPath = resolve(__dirname, "../../../docs/design/bulletin-radar-deploy-kit.md");
const kit = readFileSync(kitPath, "utf8");
const rows = [...kit.matchAll(/^\| `([^`]+)` \| (\d+) \| `([a-f0-9]{64})` \|$/gm)].map((match) => ({
  name: match[1],
  bytes: Number(match[2]),
  sha256: match[3],
}));

describe("bulletin radar owner-run deploy kit", () => {
  it("pins the exact SHA-256 and size of every collector file", () => {
    const files = readdirSync(__dirname).filter((name) => name.endsWith(".ts") || name.endsWith(".mjs") || name.endsWith(".mts")).sort();
    expect(rows.map((row) => row.name)).toEqual(files);
    for (const row of rows) {
      const bytes = readFileSync(resolve(__dirname, row.name));
      expect(row.bytes).toBe(bytes.length);
      expect(row.sha256).toBe(createHash("sha256").update(bytes).digest("hex"));
    }
  });

  it("documents the owner-run deploy, read-back, probes, and rollback without weakening JWT verification", () => {
    expect(kit).toContain("supabase functions deploy bulletin-radar-collector --remote=cwbhhcqsrbuoybeaondk --use-api");
    expect(kit).toContain("supabase functions download bulletin-radar-collector --remote=cwbhhcqsrbuoybeaondk --use-api");
    expect(kit).toContain("supabase functions delete bulletin-radar-collector --remote=cwbhhcqsrbuoybeaondk");
    expect(kit).toContain("https://admincms1.indianexaminfo.com");
    expect(kit).toContain("verify_jwt=true");
    expect(kit).not.toContain("--no-verify-jwt");
    expect(kit).not.toContain("--prune");
  });
});
