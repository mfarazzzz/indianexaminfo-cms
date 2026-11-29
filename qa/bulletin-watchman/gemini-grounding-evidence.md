# Gemini grounding — official documentation evidence

Evaluation date: 2026-11-29. All quotes below were fetched from the official pages listed, not recalled from memory.

## 1. Free-tier availability and quotas

[Gemini Developer API pricing](https://ai.google.dev/gemini-api/docs/pricing), Gemini 3 Flash Preview and Gemini 3.5 Flash-Lite tables:

> “Grounding with Google Search … Free Tier: Not available.”

> “5,000 free search requests per month (shared across all Gemini 3 and newer models), then $14 per 1,000 requests (subject to a daily cap of 1,500 requests per day).”

[Using tools with Gemini API](https://ai.google.dev/gemini-api/docs/tools#pricing):

> “Google Search … Free Tier: 500 RPD free (limit shared for Flash and Flash-Lite). Not available for Pro.”

The same table distinguishes the legacy 2.5 path from Gemini 3+:

> “Gemini 2.5 models: 1,500 RPD free (limit shared for Flash and Flash-Lite). Then $35 / 1,000 grounded prompts.”

> “Gemini 3 and newer models: 5,000 free search requests per month … then $14 per 1,000 requests.”

[Gemini 2.5 Flash-Lite model page](https://ai.google.dev/gemini-api/docs/models/gemini-2.5-flash-lite):

> “To ensure reliable performance for everyone, we are limiting access to the 2.5 models to users who have actively used them in the past.”

> “For any new projects, use our latest models: 3.5 Flash-Lite or 3.8 Flash.”

[Gemini 2.5 Flash pricing section](https://ai.google.dev/gemini-api/docs/pricing#gemini-2.5-flash):

> “Grounding with Google Search … Free of charge, up to 500 RPD (limit shared with Flash-Lite RPD).”

[Rate limits](https://ai.google.dev/gemini-api/docs/rate-limits):

> “Rate limits are applied per project, not per API key. Requests per day (RPD) quotas reset at midnight Pacific time.”

> “Rate limits depend on a variety of factors (such as your usage tier) and can be viewed in Google AI Studio.”

Conclusion: the 500 RPD free Search-grounding allowance belongs to the legacy Gemini 2.5 Flash/Flash-Lite path, with access now limited to existing users. Gemini 3+ Search grounding is not available on the Free Tier; the 5,000/month figure is a paid-tier allowance before per-query charges. The current model-only Free Tier is not a free Search-grounding tier.

## 2. Terms on storing, displaying, and automated collection

[Gemini API Additional Terms of Service](https://ai.google.dev/gemini-api/terms), effective March 23, 2026:

> “You will only use Grounding with Google Search in an application that is owned and operated by you and will only display the Grounded Results with the associated Search Suggestion(s) to the end user who submitted the prompt.”

> “You will not … cache, frame, syndicate, resell, analyze, train on, or otherwise learn from Grounded Results or Search Suggestions.”

> “It is a violation of these terms to use Grounding with Google Search to extract or collect one or more of these components for another purpose (for example, using programmatic or automated means to collect Links, using Links to build an index, or using Links to identify destination pages for crawling or scraping).”

The terms permit limited storage of displayed Grounded Result text for display evaluation, chat history, or refinement, with conditions, but not a lead database:

> “You may copy and store, for up to two (2) years, the text of the Grounded Result(s) … only for the purpose of allowing that end user to view their chat history …”

> “You may allow end user(s) to copy and store individual Grounded Results … as long as you do not allow Grounded Results to be accessed or collected by automated or programmatic means or to be used to create a database.”

> “You will not … implement any click tracking, Link-tracking or other monitoring of Grounded Results or Search Suggestions …”

Google’s own retention statement:

> “Google will store prompts, contextual information that you may provide, and output for thirty (30) days …”

Conclusion: an automated watchman that stores titles/links as discovery leads would conflict with the Grounding terms even if a paid quota were used. No Gemini grounding sample was run and no key was requested or handled.

## 3. Returned links and redirect resolution

[Grounding with Google Search](https://ai.google.dev/gemini-api/docs/google-search):

> “The API returns inline `url_citation` annotations on the text content block … Each annotation includes `start_index` and `end_index` …”

The official example contains direct destination URLs:

```json
{
  "type": "url_citation",
  "url": "https://www.aljazeera.com/sports/euro-2024-final",
  "title": "aljazeera.com"
}
```

[Generate Content API schema](https://ai.google.dev/api/generate-content) describes `GroundingChunk.web.uri` only as:

> “URI reference of the chunk.”

The schema does not promise that every URI is direct. Developer API citation examples are direct URLs; redirect URLs can occur in other grounding metadata. If a future permitted interactive use returns a redirect, resolve it with a capped server-side request, validate the final host, and keep the original citation title plus final destination URL. Do not store a redirect URL as official proof. For the proposed watchman, this resolution step is not approved and is not recommended because the automated collection use is prohibited.

## 4. Sample-quality status

Status: **BLOCKED — no sample run.**

A Gemini API sample would require a key in **Supabase Dashboard → project `cwbhhcqsrbuoybeaondk` → Edge Functions → Secrets → `GEMINI_API_KEY`**. The key was not requested, read, written, or logged. More importantly, the official terms prohibit the intended automated link-collection use, so adding a key would not make the watchman design permissible.

The ten planned watch queries remain saved as not-run in `free-options-samples.json`; no titles or links were fabricated.
