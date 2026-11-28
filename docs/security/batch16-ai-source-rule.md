# Batch 16 — AI source rule at every CMS content entry point

## Rule enforced

- A factual AI value (date, fee, vacancy count, age limit, link, eligibility number, or comparable fact) survives only with a verbatim source quote. Missing or invented quotes are dropped, not offered for acceptance.
- Open-text AI output is labelled **“AI draft - not from the source”** and is not applied to an editor until a human explicitly accepts the reviewed draft.
- No real provider was called for these tests. `ai_providers`, PET, and `social_config` were not changed. The Edge Function source was not deployed.

## Entry-point inventory

| CMS entry point | Content produced | Batch 16 behavior | Evidence |
|---|---|---|---|
| Entrance exam **Update from notice** (`EntranceExamEditorPage.tsx`) | Structured notice facts | Already review-gated; now both Edge validation and `noticePipeline.ts` drop non-verbatim quotes, including dropdown values, dates, vacancy and links. Existing semantic warnings remain visible for sourced values. | `noticePipeline.ts`, `supabase/functions/ai-fill/templates.ts`, `editorPathParity.test.ts`, `sourceRule.test.ts` |
| Exam editor **AI Auto-Fill** (`ExamEditorPage.tsx`) | Legacy structured exam draft | `autoFillExam` applies `sourcePolicy`; the dialog shows source quotes and dropped fields, and applies nothing until **Accept reviewed draft**. | `autofill.ts`, `AIAutoFillDialog.tsx`, `aiDraftReview.test.tsx` |
| Content post **AI Auto-Fill** (`ContentEditPage.tsx`) | Legacy structured content draft | `autoFillContentPost` drops unsourced dates/links/facts and requires explicit draft acceptance. | Same shared policy/dialog tests |
| Blog **AI Auto-Fill** (`BlogEditPage.tsx`) | Legacy blog draft | `autoFillBlogPost` applies the same source policy and acceptance gate; factual FAQ claims remain review-required open text. | Same shared policy/dialog tests |
| Unified content **AI Fill** (`UnifiedContentEditorPage.tsx`) | Excerpt/SEO/tags from a title | No source text exists, so factual fields are dropped; the remaining open text requires an explicit labelled confirmation before it touches the form. | `UnifiedContentEditorPage.tsx`, `batch16SourceRule.test.ts` |
| Shared **AI Suggest / Generate Article / Generate FAQs** (`AISuggestion.tsx`, content and blog editors) | SEO text, article HTML, FAQs | Output is previewed under the exact draft label and applied only after **Accept reviewed draft**. Prompts forbid unsourced dates, fees, counts, age limits, links and eligibility numbers. `summaryBox` is blocked because it produces fact objects without a source contract. | `AISuggestion.tsx`, `gemini/prompts.ts`, `aiDraftReview.test.tsx` |
| Module **AI Fill** (`ModulePanel.tsx`, `moduleAI.ts`) | Overview, eligibility, process, pattern, syllabus, admit card, result, cutoff, counselling | The current UI supplies no source text, so all structured facts are dropped and only reviewable open text remains. If raw source is supplied, a fact requires its own verbatim quote. The exact draft label and explicit acceptance precede save. | `moduleAI.ts`, `ModulePanel.tsx`, `batch16SourceRule.test.ts` |
| Settings **provider connection test** (`AIProviderManager.tsx`) | The word “connected” only | Non-content diagnostic; no publication path and no source rule needed. No test call was made. | `aiFillClient.ts`, `AIProviderManager.tsx` |
| Settings **provider status / model list** | Provider metadata only | Non-content administration; no source rule needed. No `ai_providers` change was made. | `aiFillClient.ts`, `AIProviderManager.tsx` |

## Shared authority

`src/lib/ai/sourcePolicy.ts` is the browser-side fail-closed authority for legacy auto-fill, module drafts and the unified editor. `noticePipeline.ts` remains the notice-specific authority. The Edge template validator now receives the source text and applies the same verbatim-quote rule before returning a notice answer.

The raw-prompt branch of `ai-fill` remains transport for legacy open-text calls; the calling CMS surfaces above enforce the draft label, fact dropping and acceptance before any form or module write.
