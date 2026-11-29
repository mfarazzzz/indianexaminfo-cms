// @vitest-environment node
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(__dirname, "../..");
const sql = readFileSync(resolve(root, "supabase/proposed/20261129_bulletin_radar_PROPOSAL.sql"), "utf8");
const audit = JSON.parse(readFileSync(resolve(root, "qa/bulletin-radar/source-audit.json"), "utf8")) as {
  sources: Array<{ id: string; url: string; usable: boolean }>;
};

describe("Bulletin radar proposal", () => {
  it("is guarded, transactional and starts with collection disabled", () => {
    expect(sql).toContain("SAFE PREFLIGHT PROBE");
    expect(sql).toContain("BEGIN;");
    expect(sql).toContain("COMMIT;");
    expect(sql).toContain("current_setting('bulletin_radar.owner_approved', true) IS DISTINCT FROM 'on'");
    expect(sql).not.toContain("SET LOCAL bulletin_radar.owner_approved = 'off'");
    expect(sql).toContain("collection_enabled     boolean NOT NULL DEFAULT false");
    expect(sql).toContain("dry_run                boolean NOT NULL DEFAULT true");
    expect(sql).toContain("kill_switch            boolean NOT NULL DEFAULT false");
    expect(sql).toContain("baseline_completed_at timestamptz");
    expect(sql).toContain("status IN ('new', 'seen', 'handled', 'dismissed')");
    expect(sql).toContain("baseline_item_count integer NOT NULL DEFAULT 0");
    expect(sql).toContain("id               text PRIMARY KEY DEFAULT gen_random_uuid()::text");
    expect(sql).toContain("deadline         timestamptz");
    expect(sql).toContain("pillar           text NOT NULL");
  });

  it("creates the radar tables without a copied-prose field", () => {
    for (const table of [
      "radar_settings", "radar_sources", "radar_items", "radar_item_sources",
      "radar_dismissals", "radar_matches", "radar_changes",
      "radar_page_snapshots", "radar_runs", "radar_run_sources",
    ]) {
      expect(sql).toContain(`CREATE TABLE public.${table}`);
    }
    expect(sql).toContain("CREATE TABLE public.radar_items");
    const itemsTable = sql.slice(sql.indexOf("CREATE TABLE public.radar_items"), sql.indexOf("CREATE TABLE public.radar_item_sources"));
    expect(itemsTable).not.toMatch(/\b(body|content|html|markdown|article_text)\s+text\b/i);
  });

  it("seeds every audited source and enables none", () => {
    expect(audit.sources).toHaveLength(20);
    for (const source of audit.sources) {
      expect(sql).toContain(`('${source.id}'`);
    }
    const seed = sql.slice(sql.indexOf("INSERT INTO public.radar_sources"));
    expect(seed).not.toMatch(/, true, '(?:usable|conditional|intermittent|unusable)'/);
  });

  it("contains no schedule, extension, secret, AI, social or PET operation", () => {
    for (const forbidden of [
      "cron.schedule", "CREATE EXTENSION", "net.http_post", "vault.create_secret",
      "INSERT INTO public.ai_providers", "UPDATE public.ai_providers",
      "INSERT INTO public.social_config", "UPDATE public.social_config",
      "INSERT INTO public.social_posts", "UPDATE public.entity", "DELETE FROM public.entity",
    ]) {
      expect(sql.toLowerCase()).not.toContain(forbidden.toLowerCase());
    }
  });

  it("uses controlled human RPCs and editor-only reads", () => {
    expect(sql).toContain("CREATE FUNCTION public.radar_dismiss_item");
    expect(sql).toContain("CREATE FUNCTION public.radar_review_change");
    expect(sql).toContain("CREATE FUNCTION public.radar_set_source_enabled");
    expect(sql).toContain("CREATE FUNCTION public.radar_set_kill_switch");
    expect(sql).toContain("CREATE FUNCTION public.radar_set_collection_enabled");
    expect(sql).toContain("CREATE FUNCTION public.radar_set_dry_run");
    expect(sql).toContain("CREATE FUNCTION public.radar_add_manual_lead");
    expect(sql).toContain("Unusable sources cannot be enabled");
    expect(sql).toContain("CREATE POLICY radar_editor_read");
    expect(sql).toContain("REVOKE ALL ON public.%I FROM authenticated, anon");
  });
});
