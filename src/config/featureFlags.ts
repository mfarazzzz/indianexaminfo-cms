/**
 * featureFlags.ts — CMS feature flags (owner batch 2, Phase E).
 *
 * SOCIAL_QUEUE is ON as of owner batch 5 (P3). The two facts this flag existed to guard are
 * now both true and were verified before the flip:
 *   • the S7.1b schema is applied (migration 20261028171123_social_queue — 5 social tables,
 *     9 policies, kill_switch/dry_run both true, 0 posts);
 *   • social-candidate and social-publish are deployed with verify_jwt=true (v2 each, bundled
 *     with their ../_shared/social.ts sibling — see supabase/functions/bundleLayout.test.ts).
 * What the flag still does while ON: the /social route and its nav item exist, and the
 * publish/verify hooks fire a fire-and-forget candidate call that can never block or fail a
 * save. Nothing posts: social-publish returns before claiming anything while kill_switch is
 * on, and only writes to the log while dry_run is on.
 *
 * This is a SOURCE constant, not an environment variable — changing it requires a CMS rebuild
 * (Vite inlines it at build time). The owner's standing rule: no automated UI/deploy by me.
 */
export const FEATURE_FLAGS: Record<"SOCIAL_QUEUE" | "VERIFY_MODE" | "RADAR_LIVE", boolean> = {
  SOCIAL_QUEUE: true,
  /**
   * V1 (owner batch 12): slice B1 of docs/design/verify-mode.md — a Verify panel in
   * the exam editor showing the official source link, the five stored fact groups
   * with a tick each, and one "Mark verified" button that calls the EXISTING
   * setExamVerification path (assertPermission + trg_enforce_exam_verify unchanged).
   *
   * DEFAULT OFF, by the owner's instruction for this batch: the panel is mounted and
   * tested, but no editor sees it until the owner flips this to true and rebuilds.
   * It cannot verify anything by itself; the flag only decides whether the panel is
   * rendered (see EntranceExamEditorPage).
   */
  VERIFY_MODE: false,
  /**
   * Live radar tables and the collector are not approved/applied yet. OFF keeps the
   * Bulletin radar route on saved fixtures; no database or Edge call is made.
   */
  RADAR_LIVE: false,
};

/** Read a flag without letting a typo silently disable a feature. */
export function flagOn(name: keyof typeof FEATURE_FLAGS): boolean {
  return FEATURE_FLAGS[name] === true;
}
