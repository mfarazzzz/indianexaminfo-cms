// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { validateFeaturedImageFile } from "./utils";

const close = vi.fn();
afterEach(() => vi.unstubAllGlobals());

describe("featured image validation", () => {
  it("accepts a wide 1200×630 raster", async () => {
    vi.stubGlobal("createImageBitmap", vi.fn(async () => ({ width: 1200, height: 630, close })));
    const file = new File(["image"], "featured.png", { type: "image/png" });
    await expect(validateFeaturedImageFile(file)).resolves.toBeNull();
    expect(close).toHaveBeenCalled();
  });

  it("rejects small, narrow and non-raster featured images", async () => {
    vi.stubGlobal("createImageBitmap", vi.fn(async () => ({ width: 800, height: 800, close })));
    const small = new File(["image"], "small.png", { type: "image/png" });
    expect(await validateFeaturedImageFile(small)).toContain("at least 1200×630px");

    const svg = new File(["<svg/>"], "featured.svg", { type: "image/svg+xml" });
    expect(await validateFeaturedImageFile(svg)).toContain("JPG, PNG or WebP");
  });

  it("exposes a published-post worklist and requires alt text", () => {
    const root = resolve(__dirname, "../..");
    const service = readFileSync(resolve(root, "src/services/blogService.ts"), "utf8");
    const list = readFileSync(resolve(root, "src/pages/blog/BlogListPage.tsx"), "utf8");
    const editor = readFileSync(resolve(root, "src/pages/blog/BlogEditPage.tsx"), "utf8");
    expect(service).toContain("missingFeaturedImage");
    expect(list).toContain("Featured-image worklist");
    expect(list).toContain("1200×630px");
    expect(editor).toContain("Add at least 10 characters of alt text");
  });
});
