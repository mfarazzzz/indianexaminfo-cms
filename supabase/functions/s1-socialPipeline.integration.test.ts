// @vitest-environment node
/**
 * s1-socialPipeline.integration.test.ts — owner batch 12, S1.
 *
 * THE PROBLEM. `social_posts` is empty, so pressing "Run due queue" proves nothing: a worker
 * that returns `{ok:true, sent:0}` because there is nothing to do is indistinguishable from a
 * worker that is broken. The pipeline therefore has to be proven somewhere other than
 * production — and it has to be proven on the CODE THAT SHIPS, not on a re-implementation of it.
 *
 * HOW. vitest aliases the Edge Functions' `https://esm.sh/@supabase/supabase-js@2` import to an
 * in-memory double (`src/__tests__/mocks/supabaseJsEdge.ts`), a stubbed `Deno.serve` captures
 * each handler, and a stubbed `fetch` stands in for both the frontend's `/go/` resolver and
 * api.telegram.org. Everything below therefore runs the REAL
 * `supabase/functions/social-candidate/index.ts` and `social-publish/index.ts` — the same files
 * that are deployed — with no network, no key and no database.
 *
 * WHAT IS ASSERTED (the brief's list, one test each):
 *   • a verified, open vacancy becomes a draft candidate whose caption is EXACTLY the pure
 *     structured-field builder's output — never notice text;
 *   • the stored URL is the reader page, reached through the frontend's /go/{slug} resolver;
 *   • testContentRefusal passes real content and refuses zz-test-* in both senses;
 *   • the worker's claim/dry-run branch: log row `skipped` + `dry_run`, post back to
 *     `approved`, no Telegram call;
 *   • kill_switch=true blocks a send before anything is even claimed;
 *   • a missing last date is OMITTED, never invented;
 *   • the bot token appears in no log row, no response body and no console line.
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from "vitest";
import { installFakeState, makeFakeState, type FakeState } from "@/__tests__/mocks/supabaseJsEdge";
import { buildVacancyCaption, goResolverUrl, testContentRefusal } from "./_shared/social.ts";

const SITE = "https://www.indianexaminfo.com";
/** A SYNTHETIC token, in the real bot-token shape so redactError's own pattern is exercised. */
const SECRET = "123456789:AAFakeSecretTokenDoNotLeak0123456789";
const SERVICE_KEY = "synth-service-role-key-not-a-secret";

type Handler = (req: Request) => Promise<Response>;

const VACANCY_ID = "11111111-1111-4111-8111-111111111111";
const SLUG = "mp-electricity-lineman-2026";
/** Free text, standing in for a notice body. It must never reach a caption. */
const NOTICE_SENTINEL = "NOTICE-SENTINEL candidates must carry two photographs and a blue pen";

const STORED_VACANCY = {
  id: VACANCY_ID,
  slug: SLUG,
  title: "MP Electricity Lineman 2026",
  organization: "MPPKVVCL",
  state: "madhya-pradesh",
  vacancy_count: 5244,
  application_end_date: "2026-12-15",
  workflow_status: "published",
  verified_at: "2026-11-20T09:00:00.000Z",
  // Present on the row and deliberately never selected by the function.
  description: NOTICE_SENTINEL,
};

let state: FakeState;
let candidate: Handler;
let publish: Handler;
let fetchMock: ReturnType<typeof vi.fn>;
const realFetch = globalThis.fetch;

beforeAll(async () => {
  const env: Record<string, string> = {
    SUPABASE_URL: "https://synth.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY,
    SUPABASE_ANON_KEY: "synth-anon-key-not-a-secret",
    TG_BOT_TOKEN: SECRET,
    PUBLIC_SITE_URL: SITE,
    ALLOWED_ORIGINS: "https://admincms1.indianexaminfo.com",
  };
  const served: Handler[] = [];
  vi.stubGlobal("Deno", {
    env: { get: (name: string) => env[name] ?? "" },
    serve: (handler: Handler) => {
      served.push(handler);
    },
  });
  // Import order is the order Deno.serve is called in: candidate first, publish second.
  await import("./social-candidate/index.ts");
  await import("./social-publish/index.ts");
  expect(served, "each function must register exactly one handler").toHaveLength(2);
  [candidate, publish] = served;
});

afterAll(() => {
  vi.unstubAllGlobals();
});

beforeEach(() => {
  state = makeFakeState();
  installFakeState(state);
  state.rpc.current_user_has_permission = () => ({ data: true, error: null });
  fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("api.telegram.org")) {
      return { ok: true, status: 200, json: async () => ({ ok: true, result: { message_id: 4242 } }) } as unknown as Response;
    }
    if (url.includes("/go/")) {
      const slug = url.split("/go/")[1] ?? "";
      return { ok: true, status: 200, url: `${SITE}/sarkari-naukri/${slug}`, json: async () => ({}) } as unknown as Response;
    }
    throw new Error(`unexpected fetch in a unit test: ${url}`);
  });
  globalThis.fetch = fetchMock as unknown as typeof fetch;
});

afterEach(() => {
  globalThis.fetch = realFetch;
  vi.restoreAllMocks();
});

const post = (url: string, body: unknown, auth = "Bearer synth-user-jwt") =>
  new Request(url, {
    method: "POST",
    headers: { authorization: auth, "content-type": "application/json" },
    body: JSON.stringify(body),
  });

/** The whole candidate half: a stored vacancy row goes in, the CMS's call goes out. */
async function candidateFor(sourceId: string, sourceType = "sarkari_naukri") {
  const res = await candidate(post("https://synth.supabase.co/functions/v1/social-candidate", {
    source_type: sourceType, source_id: sourceId, event: "published", page_url: "",
  }));
  return { res, body: await res.json() as Record<string, any> };
}

/** Seed the two reads social-publish does before it claims anything. */
function seedConfig(cfg: { kill_switch: boolean; dry_run: boolean }) {
  state.db.social_config = [{ id: 1, ...cfg, telegram_daily_cap: 20 }];
  state.db.social_channels = [{ id: "chan-1", channel: "telegram", label: "Main", external_id: "@IndianExamInfo", is_active: true }];
  state.rpc.social_sent_today = () => ({ data: 0, error: null });
  state.rpc.social_queued_count = () => ({ data: 0, error: null });
}

/** Give the draft row the identity a real insert would get, and stand in for the Approve click. */
function approveOnlyPost(): Record<string, any> {
  const row = state.db.social_posts[0];
  row.id = "post-1";
  row.status = "approved";
  // The real claim_due_social_posts() sets status='queued' and returns the rows it locked.
  state.rpc.claim_due_social_posts = () => {
    row.status = "queued";
    return {
      data: [{
        id: row.id, caption: row.caption, landing_url: row.landing_url, channel_id: null,
        source_type: row.source_type, source_id: row.source_id,
      }],
      error: null,
    };
  };
  return row;
}

const runQueue = async (limit = 10) => {
  const res = await publish(post("https://synth.supabase.co/functions/v1/social-publish", { limit, channel: "telegram" }));
  return { res, body: await res.json() as Record<string, any> };
};

const telegramCalls = () => fetchMock.mock.calls.filter(([u]) => String(u).includes("api.telegram.org"));

describe("S1 — a verified, open vacancy becomes a draft candidate (real social-candidate)", () => {
  it("builds the caption from the COLUMNS and nothing else", async () => {
    state.db.sarkari_naukri = [STORED_VACANCY];
    state.db.regions = [{ slug: "madhya-pradesh", label: "Madhya Pradesh" }];

    const { res, body } = await candidateFor(VACANCY_ID);

    expect(res.status).toBe(200);
    expect(body.ok).toBe(true);
    expect(state.db.social_posts, "exactly one candidate row").toHaveLength(1);

    const row = state.db.social_posts[0];
    expect(row.status).toBe("draft"); // a human still has to approve it
    expect(row.source_type).toBe("sarkari_naukri");

    // The strongest form of "structured fields only": the stored caption is byte-identical to
    // the pure builder's output for the five columns the function reads.
    const expected = buildVacancyCaption({
      title: STORED_VACANCY.title,
      organization: STORED_VACANCY.organization,
      stateLabel: "Madhya Pradesh",
      vacancyCount: STORED_VACANCY.vacancy_count,
      applicationEndDate: STORED_VACANCY.application_end_date,
      pageUrl: `${SITE}/sarkari-naukri/${SLUG}`,
    });
    expect(row.caption).toBe(expected);

    expect(row.caption).toContain("<b>MP Electricity Lineman 2026</b>");
    expect(row.caption).toContain("MPPKVVCL");
    expect(row.caption).toContain("Madhya Pradesh");
    expect(row.caption).toContain("5,244 posts");
    expect(row.caption).toContain("Last date:");
    expect(row.caption).not.toContain(NOTICE_SENTINEL);
    expect(row.caption).not.toContain("photographs");
  });

  it("stores the reader page, reached through the frontend's /go/{slug} resolver", async () => {
    state.db.sarkari_naukri = [STORED_VACANCY];
    state.db.regions = [{ slug: "madhya-pradesh", label: "Madhya Pradesh" }];
    await candidateFor(VACANCY_ID);

    const resolver = goResolverUrl(SITE, SLUG);
    expect(resolver).toBe(`${SITE}/go/${SLUG}`);
    // The resolver was called once…
    expect(fetchMock.mock.calls.some(([u]) => String(u) === resolver)).toBe(true);
    // …and the STORED url is where it redirected to, not the /go/ hop.
    expect(state.db.social_posts[0].landing_url).toBe(`${SITE}/sarkari-naukri/${SLUG}`);
  });

  it("OMITS the last-date line when the column is empty, rather than inventing one", async () => {
    state.db.sarkari_naukri = [{ ...STORED_VACANCY, application_end_date: null }];
    state.db.regions = [{ slug: "madhya-pradesh", label: "Madhya Pradesh" }];
    await candidateFor(VACANCY_ID);

    const caption = state.db.social_posts[0].caption as string;
    expect(caption).not.toContain("Last date");
    expect(caption).toContain("<b>MP Electricity Lineman 2026</b>"); // the rest still posts
    expect(caption).not.toMatch(/null|undefined|Invalid Date/);
  });

  it("refuses an unverified or unpublished vacancy at the candidate gate", async () => {
    state.db.sarkari_naukri = [{ ...STORED_VACANCY, verified_at: null }];
    const unverified = await candidateFor(VACANCY_ID);
    expect(unverified.res.status).toBe(422);
    expect(unverified.body.error).toContain("not verified");

    state.db.sarkari_naukri = [{ ...STORED_VACANCY, workflow_status: "draft" }];
    const unpublished = await candidateFor(VACANCY_ID);
    expect(unpublished.res.status).toBe(422);
    expect(unpublished.body.error).toContain("not published");

    expect(state.db.social_posts ?? [], "nothing queued for either refusal").toHaveLength(0);
  });
});

describe("S1 — testContentRefusal: real content passes, zz-test-* never does", () => {
  it("passes the real vacancy in both senses", () => {
    expect(testContentRefusal({
      slug: SLUG,
      landingUrl: `${SITE}/sarkari-naukri/${SLUG}`,
      vacancySlugById: { [VACANCY_ID]: SLUG },
      sourceId: VACANCY_ID,
    })).toBeNull();
  });

  it("refuses a zz-test- slug, a zz-test- landing URL, and a zz-test- record by id", () => {
    expect(testContentRefusal({ slug: "zz-test-lineman" })).toBe("reference test exam");
    expect(testContentRefusal({ landingUrl: `${SITE}/sarkari-naukri/zz-test-lineman` }))
      .toBe("landing url points at reference test content");
    expect(testContentRefusal({ vacancySlugById: { [VACANCY_ID]: "zz-test-lineman" }, sourceId: VACANCY_ID }))
      .toBe("reference test exam");
  });

  it("the candidate handler refuses a zz-test vacancy with a 422 and writes no row", async () => {
    state.db.sarkari_naukri = [{ ...STORED_VACANCY, slug: "zz-test-lineman" }];
    const { res, body } = await candidateFor(VACANCY_ID);
    expect(res.status).toBe(422);
    expect(body.reason).toBe("reference test exam");
    expect(state.db.social_posts ?? []).toHaveLength(0);
  });
});

describe("S1 — the publish worker's dry-run branch (real social-publish)", () => {
  it("logs skipped/dry_run, returns the post to approved, and never calls Telegram", async () => {
    state.db.sarkari_naukri = [STORED_VACANCY];
    state.db.regions = [{ slug: "madhya-pradesh", label: "Madhya Pradesh" }];
    await candidateFor(VACANCY_ID);
    const row = approveOnlyPost();
    seedConfig({ kill_switch: false, dry_run: true });

    const { res, body } = await runQueue();

    expect(res.status).toBe(200);
    expect(body).toMatchObject({ ok: true, dry_run: true, results: [{ id: "post-1", status: "dry_run" }] });

    expect(state.db.social_publish_log).toHaveLength(1);
    expect(state.db.social_publish_log[0]).toMatchObject({
      post_id: "post-1", channel: "telegram", status: "skipped", provider_code: "dry_run", error_message: null,
    });

    // The post stays APPROVED — a dry run must not consume it, and must not mark it sent.
    expect(row.status).toBe("approved");
    expect(row.payload).toEqual({ chat_id: "@IndianExamInfo", text: row.caption, parse_mode: "HTML", disable_web_page_preview: false });
    expect(telegramCalls(), "a dry run may not touch Telegram").toHaveLength(0);
  });

  it("kill_switch=true returns before the claim: nothing claimed, nothing sent", async () => {
    state.db.sarkari_naukri = [STORED_VACANCY];
    state.db.regions = [{ slug: "madhya-pradesh", label: "Madhya Pradesh" }];
    await candidateFor(VACANCY_ID);
    const row = approveOnlyPost();
    // dry_run is FALSE on purpose: the switch alone must stop a real send.
    seedConfig({ kill_switch: true, dry_run: false });

    const { res, body } = await runQueue();

    expect(res.status).toBe(200);
    expect(body).toEqual({ ok: true, killed: true, sent: 0 });
    expect(state.rpcCalls.some((c) => c.name === "claim_due_social_posts"), "the queue is not even read")
      .toBe(false);
    expect(row.status).toBe("approved");
    expect(telegramCalls()).toHaveLength(0);
    expect(state.db.social_publish_log ?? []).toHaveLength(0);
  });

  it("with the switch off and dry_run off it DOES send — the empty production queue is not a broken worker", async () => {
    state.db.sarkari_naukri = [STORED_VACANCY];
    state.db.regions = [{ slug: "madhya-pradesh", label: "Madhya Pradesh" }];
    await candidateFor(VACANCY_ID);
    const row = approveOnlyPost();
    seedConfig({ kill_switch: false, dry_run: false });

    const { body } = await runQueue();

    expect(body.results).toEqual([{ id: "post-1", status: "sent" }]);
    const [call] = telegramCalls();
    expect(String(call[0])).toBe(`https://api.telegram.org/bot${SECRET}/sendMessage`);
    expect(row.status).toBe("sent");
    expect(row.external_id).toBe("4242");
    expect(state.db.social_publish_log[0]).toMatchObject({ post_id: "post-1", status: "success" });
  });
});

describe("Batch 14 — fail-closed publish safety", () => {
  async function ready() {
    state.db.sarkari_naukri = [STORED_VACANCY];
    await candidateFor(VACANCY_ID);
    const row = approveOnlyPost();
    seedConfig({ kill_switch: false, dry_run: false });
    return row;
  }

  it.each(["missing", "error", "invalid"])("refuses %s safety configuration before claiming", async (mode) => {
    await ready();
    if (mode === "missing") state.db.social_config = [];
    if (mode === "error") state.errors["social_config.select"] = { message: "unavailable" };
    if (mode === "invalid") state.db.social_config[0].dry_run = null;
    const { res, body } = await runQueue();
    expect(res.status).toBe(503);
    expect(body.sent).toBe(0);
    expect(state.rpcCalls.some((c) => c.name === "claim_due_social_posts")).toBe(false);
    expect(telegramCalls()).toHaveLength(0);
  });

  it.each(["social_sent_today", "social_queued_count"])("refuses failed %s counts before claiming", async (rpc) => {
    await ready();
    state.rpc[rpc] = () => ({ data: null, error: { message: "read failed" } });
    expect((await runQueue()).res.status).toBe(503);
    expect(state.rpcCalls.some((c) => c.name === "claim_due_social_posts")).toBe(false);
    expect(telegramCalls()).toHaveLength(0);
  });

  it("requires manage_social authorization even for a valid bearer", async () => {
    await ready();
    state.rpc.current_user_has_permission = () => ({ data: false, error: null });
    expect((await runQueue()).res.status).toBe(403);
    expect(state.rpcCalls.some((c) => c.name === "claim_due_social_posts")).toBe(false);
    expect(telegramCalls()).toHaveLength(0);
  });

  it("refuses ambiguous active channels", async () => {
    await ready();
    state.db.social_channels.push({ ...state.db.social_channels[0], id: "chan-2" });
    expect((await runQueue()).res.status).toBe(503);
    expect(telegramCalls()).toHaveLength(0);
  });

  it("refuses a failed source read after claiming", async () => {
    const row = await ready();
    state.errors["sarkari_naukri.select"] = { message: "read failed" };
    expect((await runQueue()).res.status).toBe(503);
    expect(row.status).toBe("approved");
    expect(telegramCalls()).toHaveLength(0);
  });

  it("never sends when the exact payload could not be saved", async () => {
    const row = await ready();
    Object.defineProperty(state.errors, "social_posts.update", {
      configurable: true,
      get() {
        delete state.errors["social_posts.update"];
        return { message: "write failed" };
      },
    });
    expect((await runQueue()).body.results).toEqual([{ id: "post-1", status: "payload_not_saved" }]);
    expect(row.status).toBe("approved");
    expect(telegramCalls()).toHaveLength(0);
  });

  it("dry-runs a published public bulletin without sending", async () => {
    state.db.content_posts = [{ id: "bulletin-1", slug: "bulletin-result-2026", section: "bulletin", status: "published" }];
    state.db.social_posts = [{
      id: "post-1", status: "approved", channel: "telegram", source_type: "bulletin", source_id: "bulletin-1",
      source_label: "Result declared", caption: "<b>Result declared</b>", landing_url: `${SITE}/bulletins`,
      idempotency_key: "telegram|bulletin|bulletin-1|published",
    }];
    seedConfig({ kill_switch: false, dry_run: true });
    const row = approveOnlyPost();
    expect((await runQueue()).body.results).toEqual([{ id: "post-1", status: "dry_run" }]);
    expect(row.status).toBe("approved");
    expect(telegramCalls()).toHaveLength(0);
  });

  it("returns the row to approved when the dry-run log cannot be written", async () => {
    const row = await ready();
    seedConfig({ kill_switch: false, dry_run: true });
    state.errors["social_publish_log.insert"] = { message: "log failed" };
    expect((await runQueue()).body.results).toEqual([{ id: "post-1", status: "dry_run_log_failed" }]);
    expect(row.status).toBe("approved");
    expect(telegramCalls()).toHaveLength(0);
  });

  it("expires stale queued rows before queued capacity can block the worker", async () => {
    const row = await ready();
    let reads = 0;
    state.rpc.social_queued_count = () => ({ data: reads++ === 0 ? 20 : 0, error: null });
    const { body } = await runQueue();
    expect(body.results).toEqual([{ id: "post-1", status: "sent" }]);
    expect(state.rpcCalls.some((c) => c.name === "claim_due_social_posts" && c.args?.p_limit === 0)).toBe(true);
    expect(row.status).toBe("sent");
  });

  it.each(["kill_switch", "dry_run"])("stops when %s turns on after the claim", async (flag) => {
    const row = await ready();
    const claim = state.rpc.claim_due_social_posts;
    state.rpc.claim_due_social_posts = (args) => {
      const result = claim(args);
      state.db.social_config[0][flag] = true;
      return result;
    };
    expect((await runQueue()).body.results).toEqual([{ id: "post-1", status: "safety_stop" }]);
    expect(row.status).toBe("approved");
    expect(telegramCalls()).toHaveLength(0);
  });

  it.each([{ channel: "facebook" }, { limit: "10" }, { limit: -1 }, null])("refuses invalid request %j", async (body) => {
    const response = await publish(post("https://synth.supabase.co/functions/v1/social-publish", body));
    expect(response.status).toBe(400);
    expect(telegramCalls()).toHaveLength(0);
  });

  it("refuses oversized bodies", async () => {
    const response = await publish(post("https://synth.supabase.co/functions/v1/social-publish", { padding: "x".repeat(4097) }));
    expect(response.status).toBe(413);
    expect(telegramCalls()).toHaveLength(0);
  });

  it.each([
    { source_type: "sarkari_naukri", source_id: VACANCY_ID, channel: "facebook" },
    { source_type: "blog", source_id: VACANCY_ID },
    { source_type: "sarkari_naukri", source_id: 42 },
    { source_type: "sarkari_naukri", source_id: VACANCY_ID, event: "" },
    null,
  ])("candidate refuses invalid request %j and drafts nothing", async (body) => {
    state.db.sarkari_naukri = [STORED_VACANCY];
    const response = await candidate(post("https://synth.supabase.co/functions/v1/social-candidate", body));
    expect(response.status).toBe(400);
    expect(state.db.social_posts ?? []).toHaveLength(0);
  });

  it("candidate refuses an oversized body", async () => {
    const response = await candidate(post("https://synth.supabase.co/functions/v1/social-candidate", { source_id: VACANCY_ID, padding: "x".repeat(4097) }));
    expect(response.status).toBe(413);
    expect(state.db.social_posts ?? []).toHaveLength(0);
  });

  it("candidate drafts nothing when the region label read fails", async () => {
    state.db.sarkari_naukri = [STORED_VACANCY];
    state.errors["regions.select"] = { message: "read failed" };
    const { res } = await candidateFor(VACANCY_ID);
    expect(res.status).toBe(503);
    expect(state.db.social_posts ?? []).toHaveLength(0);
  });
});

describe("S1 — the token never appears in a log, a body or a console line", () => {
  const leaks = (haystack: string) => haystack.includes(SECRET) || haystack.includes(SECRET.split(":")[1]);

  it("is absent from the dry-run response and its log row", async () => {
    const spy = vi.spyOn(console, "log").mockImplementation(() => {});
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    state.db.sarkari_naukri = [STORED_VACANCY];
    state.db.regions = [{ slug: "madhya-pradesh", label: "Madhya Pradesh" }];
    await candidateFor(VACANCY_ID);
    approveOnlyPost();
    seedConfig({ kill_switch: false, dry_run: true });

    const { body } = await runQueue();

    expect(leaks(JSON.stringify(body))).toBe(false);
    expect(leaks(JSON.stringify(state.db.social_publish_log))).toBe(false);
    expect(leaks(JSON.stringify(state.db.social_posts))).toBe(false);
    expect(leaks([...spy.mock.calls, ...warn.mock.calls].map((c) => c.join(" ")).join("\n"))).toBe(false);
  });

  it("is REDACTED out of a stored error when the send itself throws with the token in the URL", async () => {
    state.db.sarkari_naukri = [STORED_VACANCY];
    state.db.regions = [{ slug: "madhya-pradesh", label: "Madhya Pradesh" }];
    await candidateFor(VACANCY_ID);
    const row = approveOnlyPost();
    seedConfig({ kill_switch: false, dry_run: false });

    // The shape of a real failure: fetch's message quotes the request URL, which holds the token.
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("api.telegram.org")) throw new Error(`request to ${url} failed`);
      return { ok: true, status: 200, url, json: async () => ({}) } as unknown as Response;
    }) as unknown as typeof fetch;

    const { body } = await runQueue();

    expect(body.results).toEqual([{ id: "post-1", status: "error" }]);
    expect(row.status).toBe("failed");
    expect(row.error).toContain("[redacted]");
    expect(leaks(String(row.error))).toBe(false);
    expect(leaks(JSON.stringify(state.db.social_publish_log))).toBe(false);
    expect(leaks(JSON.stringify(body))).toBe(false);
  });
});
