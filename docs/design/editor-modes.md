# Editor Modes — design (PHASE 1 deliverable, no build)

**Written:** 2027-01-01. **Repo:** `indianexaminfo-cms` @ `33eed90`. **Status: DESIGN ONLY.**
Nothing here is built. Building starts when the owner says `BUILD EDITOR MODES`.

**Companion evidence:** `docs/status/batch22-editor-workability-matrix.md` (what works today),
`qa/EDITOR_SMOKE_CHECKLIST.md` (owner manual run).

---

## 0. The four lines this design may not cross (owner's words, 2027-01-01)

| # | Line | How this design honours it |
|---|---|---|
| 1 | **One data, one Save** — "two routes would split the rules in two places" | §1 rule **M-1/M-3**: a mode is a *rendering* of one form state. There is exactly one `onSubmit` per editor and it calls exactly the service function it calls today. No mode-specific payload builder exists. |
| 2 | **Switching modes never loses typed data** | §1 rules **M-2/M-5** + §6.4. Data lives in the form state, not in the mode's components, and no field is ever unregistered. A per-editor *payload-equality test* is the machine guarantee (§8). |
| 3 | **R2.5 stays FROZEN** | §12 states explicitly that **this design does not need R2.5**, and why. If a later step turns out to need it, that step stops and comes back to the owner. |
| 4 | Permissions, stale-write protection, draft recovery unchanged | §1 rules **M-4/M-6/M-7**: modes never add or remove a route guard, never bypass `expectedUpdatedAt`, never change a draft key. The content editor's *missing* stale/draft safety is listed as separate work (D-4), not smuggled in as a mode feature. |

**Non-goal:** this design does not repair the report-only findings R-1…R-5 in the matrix. R-1
(publish gate asymmetry) needs an owner decision; R-3 (frontend renders CMS HTML unsanitised)
needs a frontend change. Both are listed where they *block* a mode feature, never silently fixed.

---

## 1. Core architecture: a mode is a view, not a second editor

Today every routed editor is one `react-hook-form` instance (`useForm` + `form.register` /
`form.setValue`) whose `handleSubmit` calls one service function. Every mode in this document keeps
that and changes only **which inputs are rendered**.

```
                    ┌────────────────────────────────────────────┐
   Detailed ───────►│                                            │──► existing onSubmit
   (today)          │  ONE form state  (useForm / one object)    │──► existing service fn
   Guided ─────────►│  ONE validation  ONE payload               │──► existing RBAC
   (pickers)        │                                            │──► existing stale guard
   Advanced ───────►│  (rich-text area is a field of the state)  │──► existing draft keys
   (SEO prose)      └────────────────────────────────────────────┘
```

### The seven mode rules (each is testable, §8)

- **M-1 — one state.** A mode component receives the editor's existing `control`/`form` object as a
  prop. It owns **no** `useState` for content. New files under `src/components/editor/mode/` hold
  layout only.
- **M-2 — never unregister a field.** `shouldUnregister` appears **0 times** in `src/`
  (`[grep @2027-01-01]`), so react-hook-form's default (keep the value when the input unmounts) is
  already the house behaviour and switching modes cannot drop data. A test asserts the flag is never
  set to `true` in a mode-touched editor, so a future refactor cannot quietly break M-2.
- **M-3 — one payload.** `buildPayload(values)` is a single pure function per editor. Today that
  assembly is inline in pages; the build's step 0 extracts it **without changing behaviour**
  (golden test: same input → same object). Modes never call it differently.
- **M-4 — one validation authority.** The rules that decide "is this saveable" stay exactly where
  they are now: service-layer guards (`verifyBlockReasons`, `SarkariNaukriEditPage.tsx:113-125`,
  zod in `lib/validation/entitySchemas`) plus the DB constraints. A mode may *show* a checklist
  earlier; it may not decide anything. Where Guided mode needs the same rule for display, it imports
  the existing function — it does not restate it.
- **M-5 — draft keys unchanged.** Two systems exist (`lib/editor/draftStorage.ts` →
  `iei:cms:draft:<scope>:<recordId>`; `lib/editing/draftBackup.ts` →
  `cms-draft-v1:<user>:<entity>:<section>`). The mode is **not** part of any key. A draft saved in
  Detailed must be offered in Guided.
- **M-6 — stale-write untouched.** Modes do not call the database. The existing
  `expectedUpdatedAt` arguments stay in the same service functions (`examResourcesService`,
  `pageService`, `sarkariNaukriService`, `syllabusService`, `entranceExamService`,
  `publicBulletinService`). Editing in Guided or Detailed therefore hits the identical conflict path
  and the identical `SAVE_CONFLICT` / `SCOPE-XXXXXXXX` error id (`lib/editor/saveSafety.ts`).
- **M-7 — RBAC untouched.** No new permission, no removed gate. Route `RequirePermission`, in-page
  `usePermission`, and RLS all stay. A mode may *hide* a field the user cannot edit anyway only if
  the field is already hidden by role today — otherwise it stays visible.

### Files the build will add (nothing else)

```
src/components/editor/mode/editorMode.ts        type EditorMode = "detailed"|"guided"|"advanced"
                                                defaultModeForRole(roleSlug), storage read/write
src/components/editor/mode/EditorModeContext.tsx provider: mode, setMode, per-editor override
src/components/editor/mode/ModeSwitch.tsx        accessible segmented control
src/components/editor/mode/RequiredChecklist.tsx read-only view of M-4's existing rules
src/components/editor/pickers/SearchSelect.tsx   the ConductingBodySelect pattern, keyboard-complete
src/components/editor/pickers/RecordLinkPicker.tsx  exam / vacancy / article link (uses §4.3 sources)
src/lib/editor/authoringRules.ts                 the SEO checks, extracted from qa/article-*/gen-check.mjs
```

`RichEditor.tsx` is extended, not replaced (§5.2) — it is the single rich-text surface for pages,
content and exam modules already.

---

## 2. Which editors get which modes

Not every editor needs all three. `—` = not applicable, and that is a decision, not an omission.

| Editor | Detailed | Guided | Advanced | Why |
|---|---|---|---|---|
| Vacancy `/vacancies/:id` | ✓ | **✓ high value** | — | 60+ columns; the win is pickers (state, category, organisation, dates) and the link to an exam, not prose. Its `description` is plain text today; promoting it to rich text would change what the frontend renders (R-3). |
| Vacancy Quick add | ✓ | **✓** (already 4 fields; add pickers) | — | Speed path for interns. |
| Exam editors (all 5 pillars, `/entrance-exams`,`/govt-exam`,… `:id`) | ✓ | **✓ high value** | ✓ (SEO tab prose) | Pillar/category/region/edition/year are pure pickers today (`usePillars`, `loadAllowedOptions`). Prose lives in modules & FAQ. |
| Content / blog article `/content/:id` | ✓ | **✓ high value** | **✓ high value** | This is the SEO-article editor the owner described: link to exam/vacancy/article + enriched body. |
| Pages `/pages/:id` | ✓ | ✓ (status, slug, SEO) | **✓** | Pages are prose. |
| Public bulletin `/bulletins` | ✓ | ✓ (link target picker) | — | Structured blocks by design; no HTML body. |
| Blog authors `/blog/authors` | ✓ | — | — | 4 fields. |
| Categories `/categories` | ✓ | ✓ (parent + pillar pickers already exist) | — | Small form; the pillar dropdown is the whole win. |
| Menu Manager `/menus` | ✓ | ✓ (link-to-existing-item picker) | — | Today the URL is typed by hand; a record picker kills dead links. |
| Navigation `/navigation` | ✓ | — | — | Reorder tool. |
| Media `/media` | ✓ | — | — | Upload + alt. |
| Users `/users`, Settings `/settings`, Ads `/ads/*` | ✓ | — | — | Admin surfaces, no content authoring. |
| Social queue `/social` | ✓ | ✓ (pick a vacancy/bulletin) | — | Already drafts from a record. |
| Legacy `/exams/:id`, ELMS `/entities/*`, `/taxonomy` | ✓ (unchanged) | ✗ | ✗ | Unrouted or frozen-adjacent; no mode work until the owner decides their fate (matrix rows 24-26, 29-31). |

**Two dependencies this table cannot hide** (both measured 2027-01-01, both owner decisions, neither a
reason to change the plan):

1. `/bulletins` has **no live row of its own** — a bulletin is a `content_posts` row of
   `content_type='news'` carrying `content_type_data->bulletin`, and `[SQL]` shows **0** such rows (the
   `content_type` enum has no `bulletin` label at all). Its Guided picker is therefore built against
   `content_posts`, which is what the service already writes, and the first real save is its test.
2. The **`/bulletin` work queue is deliberately excluded** from the mode plan: `bulletin_signals` and
   `bulletin_editor_state` do not exist in the database (matrix finding **R-6**), so adding modes
   there would polish a screen that cannot persist. It needs `APPLY BULLETIN TABLES` first, not UI.

**Default view:** every editor keeps showing **Detailed** unless the user's stored preference says
otherwise (§6).

---

## 3. MODE "Detailed" — unchanged

No file in a Detailed path is rewritten beyond the M-3 payload extraction (behaviour-preserving).
Every field that exists today exists in Detailed, in the same tabs, with the same labels. This is
the fallback a power user never has to leave.

---

## 4. MODE "Guided" — dropdown-first authoring

### 4.1 Reuse, do not reinvent

| Need | Existing thing to reuse | State |
|---|---|---|
| Searchable dropdown UI | `components/shared/ConductingBodySelect.tsx` (client filter, grouped, "Add new") | exists, but used **only** by the unrouted ELMS `GeneralTab.tsx:336`. It has no keyboard navigation and no `role="combobox"`, so Mode 2 gets a `SearchSelect` that follows the same look and adds ARIA 1.2 pattern + arrow keys (§6.5). |
| Live dropdown vocabulary for exams | `lib/ai/allowedOptions.ts` → `loadAllowedOptions(pillar)` returns **categories, regions, entityTypes, selectionModels read from the DB at call time** | built for AI Fill (S2.1) and it is exactly Guided's backbone. Guided calls it; the AI contract is not touched. |
| Pillar list | `config/moduleRegistry.ts` → `EXAM_PILLARS` / `EXAM_PILLAR_OPTIONS` (added `33eed90`, mirrors the DB CHECK, pinned by `examPillarConstraint.test.ts`) | single source of truth now |
| Exam search | `services/examService.ts` → `searchExams(q)` (already powers the content editor's "✓ Linked to exam", `UnifiedContentEditorPage.tsx:190-199,534-561`) | works |
| Vacancy search | `sarkariNaukriService.getSarkariNaukri({ search })` (title OR slug, J3b) | works |
| Article/bulletin search | `unifiedContentService` list with `search` on `title`; `blogService` same | works |
| Organisation search | `services/entity/conductingBodyService.searchConductingBodies(q)` | **table `conducting_body` has 0 rows `[SQL @2027-01-01]`** → unusable until seeded (D-2) |
| Slug rules + availability | `components/shared/SlugInput` (used by Categories) + `generateSlug` in `lib/validation/entitySchemas` | works |
| Title/meta auto-suggestion | `components/shared/AISuggestion.tsx` + `lib/gemini/prompts.ts` (`seoTitle`, `metaDescription`, `summaryBox`, `faqs`) | works; always lands as an **editable** field, never a save |
| SEO title length hint | `components/shared/SeoMetaFields` | works |

### 4.2 Field sources — every Guided dropdown, and whether it needs a DB change

| Field | Becomes | Option source | Rows live | DB change? |
|---|---|---|---|---|
| Pillar (exam) | `<select>` 5 | `EXAM_PILLARS` (code, mirrors `exams_pillar_entity_type_valid`) | 5 | **no** |
| Entity type | `<select>` | `entityTypesForPillar(pillar)` | per pillar | **no** |
| Category / subcategory | searchable `<select>` | `categories` table filtered by pillar, `is_active` | 28 total (5–15 per pillar) `[SQL]` | **no** (`exams.category_id`, `subcategory_id` exist) |
| Region / state (exam) | searchable `<select>` | `regions` table | 37 (1 national, 28 state, 8 UT) `[SQL]` | **no** — verified: `exams.region` has **0 values outside `regions.slug`** `[SQL]` |
| State (vacancy) | searchable `<select>` | same `regions` slugs | 21 distinct used | **no** — verified: `sarkari_naukri.state` has **0 values outside `regions.slug`** `[SQL]` |
| Recruitment type / status | `<select>` | existing CMS option lists (`config/…`, mirrors the CHECKs) | — | **no** |
| Edition / year | searchable `<select>` | `exam_editions.year` for the exam | 403 rows `2026`, 5 rows `2027`, 413 total `[SQL @2027-01-01]` | **no** |
| Exam (link) | record picker, type-to-search | `searchExams` | 405 exams `[SQL @2027-01-01]` | **no** |
| Vacancy (link) | record picker | `getSarkariNaukri({search})` | 361 `[SQL]` | **yes for a durable link** → §4.3 |
| Existing article / blog / bulletin (link) | record picker | `getContentPosts({search})` (141) + `blog_posts` (15) `[SQL]` | **no** — write into `content_posts.supersedes_id` / `related_exam_slugs` (§4.3) |
| Organisation (vacancy) / Conducting body (exam) | searchable combobox, free text allowed | distinct values already in the column (312 orgs, 290 bodies `[SQL]`), fetched once and cached | **no for a combobox** (values stay text, exactly as today); an FK to `conducting_body` is a **proposal** (§10, P-2) |
| Source type | `<select>` | `content_posts.content_source` (`manual` default), `kind`, `migrated_from` | — | **no** |
| Author (blog/article) | searchable `<select>` | `blog_authors` (14 rows) `[SQL]` | **no** (`blog_posts.author_id`, `content_posts.author_id` exist) |
| Category/tag | token input with existing-value suggestions | `tags text[]` values | **no** |

Every Guided control writes **the same column the text box writes today**. Guided changes the input,
not the schema.

### 4.3 "Link to an existing exam / vacancy / blog / bulletin" — what already exists

| Relation | Column that exists today | Writable by | Guided UI |
|---|---|---|---|
| content/blog → exam | `content_posts.exam_id` (uuid) **+ `exam_entity_name`** (denormalised, kept in sync by the page) | `unifiedContentService` | already built; Guided promotes the existing search box into `RecordLinkPicker` |
| content/blog → edition | `content_posts.exam_edition_id` | service | add to the same picker (pick exam, then edition) |
| blog → exams (many, soft) | `blog_posts.related_exam_slugs text[]` **and** `content_posts.related_exam_slugs` | service | multi-select picker; the frontend already renders "Related exam links" from it (`app/(public)/blog/[section]/[slug]/page.tsx:189`) |
| news/article → another post | `content_posts.supersedes_id` (uuid) | service | "link/updates this bulletin" picker — this is the no-new-column answer for "link to existing blog/bulletin" |
| article → author | `blog_posts.author_id`, `content_posts.author_id` | service | author picker |
| vacancy → image | `sarkari_naukri.image_id` (uuid → `media`) | service | media picker (note: `media` currently has **0 rows** `[SQL]`) |
| **vacancy → exam** | **nothing.** `sarkari_naukri.source_table`/`source_id` exist but hold *migration provenance*; overloading them would break the meaning of an audited column. | — | **proposal P-1** (§10). Until it is approved, the vacancy Guided screen offers a **soft link** in the existing `tags text[]` (`exam:<slug>`) — visibly labelled as provisional — or, recommended, shows no exam link at all (D-3). |

### 4.4 Auto-suggestions (Guided's "editable, never automatic" rule)

When the picker fills, Guided derives — and always leaves editable:

1. **title** — from the chosen record + edition year (`"{Exam} 2027: {Topic}"`), matching the
   convention the owner's own article packages use.
2. **slug** — `generateSlug(title)`, then the existing availability check; Devanagari titles must
   yield a non-empty romanised slug or the field warns (this is the class of the `02deb62` break:
   `content_posts.slug` is NOT NULL with default `''`, so an empty slug is *accepted by the DB* and
   then collides — the UI must be the one that refuses).
3. **seo_title / seo_description** — `AISuggestion` (`lib/gemini/prompts.ts`), each answer carrying a
   source quote per the AI source-quote rule; length budgets from §5.2 item 8.
4. **pillar / region / category** — copied from the linked exam so the form cannot contradict the
   record it points at (`selectExam` already does this at `UnifiedContentEditorPage.tsx:211-214`).

No suggestion is ever written to the database on its own: they call `form.setValue(...,
{ shouldDirty: true })`, exactly like the existing exam-link handler.

### 4.5 Required-field checklist and live checks in Guided

`RequiredChecklist.tsx` renders the rules that **already decide the save** — read from the same
helpers the save path uses (M-4), so the checklist can never disagree with Save:

- vacancy: title, slug, organisation, state + date order (`SarkariNaukriEditPage.tsx:113-125`) and,
  for publish, the `chk_publish_requires_fields` constraint `[SQL]`;
- exam: name, slug, pillar, entity_type, region (`exams` NOT NULLs `[SQL]`) + the pillar↔entity_type
  pair rule + `verifyBlockReasons`;
- article: `content_posts` NOT NULL `slug,title,pillar,content_type` `[SQL]`;
- blog: `blog_posts` NOT NULL `slug,title,section` `[SQL]`.

---

## 5. MODE "Advanced content" — the SEO enriched body editor

### 5.1 What is stored, and proof the format stays compatible

Mode 3 stores an **HTML fragment in the same text column the field uses today** —
`content_posts.content`, `blog_posts.content`, `pages.content`,
`exam_editions.content_modules[*].body`. No new column, no new table, no encoding change.

Proof from the live database (read-only `[SQL @2027-01-01]`), longest published rows:

| slug | ct | stored fragment (first 200 chars, whitespace collapsed) |
|---|---|---|
| `neet-ug-2026-preparation-tips` | article | `<h2>NEET UG 2026: Score 650+ …</h2><p>NEET UG 2026, rescheduled to …` |
| `jee-main-2026-preparation-guide` | article | `<h2>JEE Main 2026: Your Complete …</h2><p>…</p><ul>…` |
| `isro-scientist-2026-350-posts-space-careers` | news | `<p>ISRO has announced …</p><h3>Disciplines</h3><ul><li>Electronics</li>…` |

That is exactly what `shared/RichEditor.tsx` emits (`editor.getHTML()` from tiptap StarterKit +
Link + Table): `p / h2 / h3 / ul / ol / li / a / blockquote / table / code`.

Rendering side, the public site wraps these in `className="article-body"` and `app/globals.css`
styles **h2, h3, p, ul, ol, blockquote, a** (L60-86). So the loop closes for those tags today.
Two elements are **not** styled inside `.article-body`:

- `table` — only `.exam-content table` has rules (L103-112). The owner's own article packages state
  the consequence: *"Tables avoided: `.article-body` has no table CSS"*
  (`docs/content-drafts/up-rte-admission-2027-28/README.md:42`).
- `img` — no rule; and `lib/sanitize.ts` `ALLOWED_ATTRS.img` is dead code (§5.4).
- `.summary-box` (L55) **is** styled and exists — this is the class to use for the callout box.

### 5.2 tiptap reuse: what exists, what is missing, how each gap closes

`shared/RichEditor.tsx` (160 lines) configures `StarterKit, Link, Table, TableRow, TableHeader,
TableCell, CharacterCount, Placeholder` and a toolbar with Bold/Italic/H2/H3/lists/table/quote/link/
code/clear + word/char count. Gap list, verified against the file and `package.json`:

| # | Requirement (owner's words) | Today | Gap → how it closes |
|---|---|---|---|
| 1 | "headings H2/H3 only (H1 is the title)" | Toolbar offers only H2/H3, but `StarterKit` registers `Heading` with **levels 1-6**, so typing `# ` produces an H1 | `Heading.configure({ levels: [2, 3] })` — 1 line. Test: markdown input `# x` must not yield `h1`. |
| 2 | lists | bullet + ordered present | none |
| 3 | tables | extension present; toolbar inserts 3×3; **no** add/delete row-column buttons | add the 4 existing commands (`addRowAfter`, `deleteRow`, `addColumnAfter`, `deleteColumn`) + `.article-body table` CSS (frontend, additive). Until the CSS lands, Mode 3 marks tables "review before publish". |
| 4 | links | `prompt("Enter URL:")` at L52-57 | replace with `LinkPopover`: URL field **+ InternalLinkPicker** (§5.3) + auto `rel="noopener noreferrer"` for external, matching what the frontend sanitizer already does |
| 5 | internal-link picker | does not exist in the editor | `RecordLinkPicker` (§4.1). Emitted href: `/go/<slug>` for exams and vacancies — `app/go/[slug]/route.ts` is the **existing canonical-URL resolver** (its comment explicitly forbids the CMS from building public URLs); for news/articles use the form the CMS already links to, `/news/<slug>`, or `canonical_url` if set |
| 6 | "FAQ block builder … so visible text and schema cannot diverge" | FAQs are **already structured**: `exams.faqs`, `exam_editions.faqs`, `content_posts.faqs`, `blog_posts.faqs` (jsonb, all `[{"question","answer"}]`) edited by `SEOTab` `faqFields` + warned by `components/shared/FaqAnswerWarning.tsx` | **Design rule F-1: the FAQ builder writes the `faqs` jsonb column, never HTML.** The parity machinery already exists and is pinned: `lib/sectionRegistry.ts meaningfulFaqs` (CMS mirror) = frontend `meaningfulFaqs` = `_chd_faq_meaningful` in `content_has_data_fn.sql`, held identical by `src/lib/contentHasData.parity.test.ts` + `contract/content-has-data.fixtures.json`; `buildFAQSchema` emits from the same predicate. Adding an HTML FAQ block would *create* the divergence the owner is asking to prevent. |
| 7 | "callouts / at a glance box" | `insertInfoBox()`/`insertWarningBox()` insert `<div class="info-box">` — a node **not registered in the schema**, and `.info-box` has no CSS in the frontend | two problems: (a) the class likely does not survive a reload, because ProseMirror's DOMParser drops unrecognised wrappers — **UNTESTED, spike S-1**; (b) even if it survives, nothing styles it. Fix = register a `Callout` node (attr `tone: info|warning`) rendering `class="summary-box"`, which the frontend **already** styles. "At a glance" facts stay structured (`content_posts.quick_links` jsonb, `exam_editions.important_dates`) — same logic as F-1 |
| 8 | live checks (title/meta length, one H1, heading order, link health, FAQ parity, word count, reading-level hint) | only word/char count | extract the rules into `src/lib/editor/authoringRules.ts` **from the owner's own validators** `qa/article-cm-kamal/gen-check.mjs` (+2 copies). They already encode: no `<h1>` in body, body starts with h2, heading order never skips, every heading has an id, ids unique, sanitizer tag allowlist, no invented `<img>`, internal links point to real pages, no invented external links, `seo_title` 63-83, `seo_description` 150-175, excerpt 140-170, FAQ count 6-8 + placeholder rule, no test markers, no phone numbers/emails, `word_count`, `reading_time = round(words/200)`, TOC from headed ids |
| 9 | images with mandatory alt | **not supported**: `@tiptap/extension-image` is not in `package.json`; `media` table has **0 rows** `[SQL]`; house rule in every drafted article is "no `<img>`"; frontend has no `.article-body img` CSS | ships **last** (step 5), gated on (i) media actually populated, (ii) the R-3 sanitiser fix so `alt` is enforced not merely passed through, (iii) a new dependency or a custom node (D-8) |
| 10 | "paste-clean from Word/Google Docs" | no `transformPastedHTML`; StarterKit's schema drops most styling, and `<img>`/`<span style>` have no matching node so they are discarded | add a `pasteRules` extension: `&nbsp;` → space, strip `class="Mso*"`, unwrap `<font>`, drop `data:` images, map Word's `<b>/<i>` onto marks. Honest status: **much of the cleaning already happens by schema filtering**; what does not is whitespace + pasted line breaks |
| 11 | reading-level hint | none | Flesch-Kincaid is unreliable for Devanagari and mixed Hindi/English text (Hindi columns exist on all three content tables). Recommendation: show **sentence length + avg words/sentence + long-paragraph flags** instead of a grade score (D-7) |

### 5.3 Divergence is designed out, not promised

Three rules make "visible text and schema cannot diverge" structural rather than editorial:

- **F-1** (FAQs): one source (`faqs` jsonb) → visible section + `FAQPage` schema, already true in
  `EntityDetailPage.tsx:465-470`. Mode 3 only makes it nicer to author.
- **F-2** (TOC / `word_count` / `reading_time`): computed from the body at save time by the editor's
  existing payload builder — the same formulas the `gen-check.mjs` validators use, so the stored value
  cannot be a hand-typed lie. `blog_posts.table_of_contents`, `word_count`, `reading_time` already
  exist as columns (verified `[SQL @2027-01-01]`); no DB change.
- **F-3** (links): internal hrefs come from a record picker, so a link cannot name a record that does
  not exist; external hrefs are shown with the record they came from (AI source-quote rule unchanged).

### 5.4 The safety caveat that limits Mode 3 (report-only R-3)

The frontend renders this HTML through `dangerouslySetInnerHTML`. `app/(public)/blog/…` and
`admission/…` use `safeHtml` from `lib/sanitize.ts`, which is a **denylist regex**: it strips
`script/style/on*`/`javascript:` but not arbitrary tags or attributes; the file declares
`ALLOWED_TAGS`/`ALLOWED_ATTRS` and **never uses them**. Worse,
`components/exam/sectionRenderers.tsx:307` defines a *different* local `safeHtml()` that does no
sanitising at all (it only unwraps `<html><body>` and demotes `h2`→`h3`), and 15+ call sites in that
file plus 6 in `EntityDetailPage.tsx` render module prose through it. Consequence for this design:
Mode 3 may add richer formatting, but any tag it can emit must be covered by a **real** allowlist
before the mode is advertised to interns. That is a frontend task (a step-5 prerequisite), and it is
**not** done in Phase 1.

### 5.5 Where Mode 3 applies

`/content/:id` (article/news body — the owner's main SEO surface), `/pages/:id` (already uses
RichEditor), and the exam **module prose** tabs. The exam-module case has one different rule: the
renderer demotes `h2`→`h3` inside a section, so the editor must show a live note "your H2 becomes an
H3 on this page" instead of pretending otherwise.

---

## 6. The TOGGLE

### 6.1 Where the choice is remembered — and the honest answer

I checked for existing per-user storage before designing this:

- `user_profiles` columns are `id, name, avatar, role_id, is_active, last_login, created_at,
  must_change_password, …` — **no preferences/jsonb column** `[SQL @2027-01-01]`.
- `settings` is a **global** key/value jsonb table (`group` ∈ ads/ai/appearance/database/general/
  integrations/notifications, 24 keys) — a per-user value there would leak to everyone.
- There is **no** `user_settings` table `[SQL]`.

So: **localStorage, per user id, with a role-based default.** No DB change in the build. The
precedent is already in the codebase — `pages/messages/MessagesListPage.tsx:74-83` stores a per-user
grid layout with `storageKey(uid, what)` + a `try/catch` `loadJson`. Same shape, same safety.

```
key    iei:cms:mode:<userId>:<editorId>   → "guided"       (per screen)
       iei:cms:mode:<userId>              → "detailed"     (user default)
read   localStorage through the existing safe accessor in lib/editor/draftStorage.ts
write  on click, never throws (quota / private mode / no window → mode stays in memory, no crash)
```

A DB-backed cross-device preference is **proposal P-3** (`user_profiles.preferences jsonb`), and the
only UI that would depend on it is the toggle itself — so the plan does not need it now (D-6).

### 6.2 Default per role

`contexts/AuthContext.tsx` already loads `roles ( id, slug, name )` and exposes `profile.roleSlug`
(L94-105), so this needs no new plumbing:

| roleSlug | default | reason |
|---|---|---|
| `super-admin`, `admin` | **Detailed** | they need every field; nothing is hidden from them |
| `editor`, `content-intern`, `writer` | **Guided** | the owner's stated intent — pickers first |
| `viewer`, unknown, no profile | **Detailed** | read-only either way; Detailed is the status quo, so a role change cannot surprise them |

A stored choice always beats the default. A first-ever visit shows the default plus a one-time hint
("you can switch editor modes here — Alt+M").

### 6.3 UI

```
┌─ New article ─────────────────────────── zz-smoke ─┐
│ Title  [________________________________]  ● draft │
│                                                      │
│  Editor mode   ( ● Detailed   ○ Guided   ○ Advanced )   ← radiogroup, Alt+M cycles
│                                                      │
│  ┌ guided panel: pickers, checklist ┐  ┌ SEO ┐      │
```
A segmented control (`role="radiogroup"`, one `role="radio"` per mode) in the editor header; on
narrow screens it moves to a sticky bar above the Save button, never behind a hamburger.

### 6.4 Switching never loses data — the mechanism, not the promise

1. M-1: mode components render the *same* `control`. Switching unmounts inputs, not values;
   `shouldUnregister` stays unset (M-2), so react-hook-form keeps them in `_values`.
2. Rich text is a string field of the state, so Detailed's textarea (where one exists) and Advanced's
   tiptap area bind the same `content` value. On entering Advanced,
   `editor.commands.setContent(value)`; on every `onUpdate`, `setValue("content", editor.getHTML())`.
   One direction at a time, one value.
3. Fields a mode does not show are **not** removed from the payload: `buildPayload` reads the state,
   not the DOM. This is the rule a naive implementation gets wrong, so it is pinned by test **T-2**
   (§8) — for every editor, the payload from an identical state is deep-equal in all three modes.
4. Switching therefore **never** prompts "unsaved changes" — nothing is lost. The unsaved-changes
   warning stays exactly where it exists today for *leaving the editor*:
   `EntranceExamEditorPage` (`useBlocker` + `UnsavedChangesDialog` + `beforeunload`, L910-931) and
   `PageEditPage.tsx:97-101`. Other editors have no such guard (matrix finding); adding it is step-1
   work that reuses the existing dialog — it is not mode-specific.
   **AMENDED by the owner (2027-01-01, step-0 instruction: "guard the switch with the existing
   unsaved-changes blocker").** A mode switch on a dirty form DOES prompt, through the existing
   `UnsavedChangesDialog` — no new prompt component. The owner's reasoning overrides this item's:
   a mode changes what the author sees, and an author mid-edit who switches layout and finds the
   work unsaved is confused even though no value was lost (M-2 holds it). "Save & continue" writes
   and only releases the switch if the write survived; "Discard" switches without writing; "Cancel"
   does nothing. The rest of item 4 is unchanged: the switch itself never rewrites, trims or drops a
   field, and the guard lives in the page (`guardSwitch`), not in the mode layer.
5. Draft keys are mode-free (M-5), so a draft captured in one mode restores in another.

### 6.5 Keyboard, mobile, accessibility

- `Alt+M` cycles; `Tab` reaches the control; `←/→` move within the radiogroup (standard radio
  behaviour, no custom focus traps).
- Visible focus ring (`focus-visible`), 44 px touch targets, `aria-label="Editor mode"`, and a
  `role="status"` live region announcing "Guided mode — pick fields from lists".
- Mobile: the control sits in the sticky footer next to Save; Guided pickers render full-width
  sheets, not hover-dropdowns (the existing `ConductingBodySelect` closes on `mousedown` outside,
  which is wrong for touch → `SearchSelect` uses `pointerdown` + Escape + click-outside).
- Every picker is `role="combobox"` + `aria-expanded` + `aria-activedescendant`; options navigable by
  arrow keys, selected by Enter, dismissed by Escape.

---

## 7. Per-editor wireframe, field map, effort, risk, test plan

Mode column: **D** Detailed, **G** Guided, **A** Advanced, `—` = field hidden by that mode's layout
but **still present in state and payload** (rule 3 of §6.4).

### 7.1 Content / blog article — `/content/:id` (`content_posts`) — **the first target**

```
DETAILED (today, unchanged)          GUIDED (new layout, same state)
┌ title [____] slug [____] ┐         ┌ 1 What is this about? ────────┐
│ type [select] pillar[__] │   ⇄     │   ● link existing: exam        │
│ status [select] body[html]│        │     ▸ NEET UG (entrance-exam) ▾ │
│ exam_id [text] tags[ ]   │         │   ○ write standalone            │
└ Save | Draft | Delete ────┘         ├ 2 Auto-filled (editable) ─────┤
                                     │   title  zz | slug  neet-ug-… │
                                     │   seo    63/83 ✓  meta 150 ✓  │
                                     ├ 3 Required ▓▓▓░ 3 of 4 ────────┤
                                     └ Save | Draft | Delete ─────────┘
ADVANCED: the same screen; the body becomes the RichEditor plus the live-check rail (§5.2 item 8)
```

| form field | DB column | D | G | A |
|---|---|---|---|---|
| title / excerpt / content | `title` `excerpt` `content` (`title` NOT NULL) | ✓ | ✓ | ✓ (content = RichEditor) |
| slug | `slug` NOT NULL default `''` | ✓ | ✓ auto + availability check | ✓ |
| contentType | `content_type` NOT NULL enum | ✓ | ✓ picker | ✓ |
| pillar | `pillar` NOT NULL enum | ✓ | ✓ from the linked exam | ✓ |
| exam link | `exam_id` + `exam_entity_name` | ✓ | ✓ **RecordLinkPicker** | ✓ |
| edition | `exam_edition_id` | ✓ | ✓ second step | ✓ |
| related exams | `related_exam_slugs text[]` | ✓ | ✓ multi-picker | ✓ |
| links another post | `supersedes_id` | ✓ | ✓ picker | ✓ |
| author | `author_id` / `author_name` | ✓ | ✓ | ✓ |
| status | `status post_status` | ✓ | ✓ | ✓ |
| FAQ | `faqs jsonb` | ✓ | ✓ builder (F-1) | ✓ builder |
| quick links / important dates | `quick_links jsonb` / `important_dates jsonb` | ✓ | ✓ | ✓ (`summary-box`) |
| SEO | `seo_title` / `seo_description` / `canonical_url` | ✓ | ✓ + budgets | ✓ + budgets |
| Hindi pair | `title_hindi` / `excerpt_hindi` / `content_hindi` | ✓ | ✓ | ✓ |
| `content_type_data`, `attachment_urls`, `display_order`, `kind`, `expires_at` … | same columns | ✓ | — | — |

**Effort M. Risk medium-high** — this editor has **no stale-write guard and no draft recovery**
(matrix row 9, MISSING). Building modes on top of it without touching that is allowed (M-6 only
forbids weakening), but the owner must know the mode inherits the gap; D-4 asks whether to close it
first. **Test plan:** T-1…T-5 + `unifiedContentEditor.modes.test.tsx` (create, edit, publish,
validation error, permission denied, stale, draft restore) mocking `unifiedContentService`, following
the existing `services/unifiedContentService.createArticle.test.ts` pattern.

### 7.2 Vacancy — `/vacancies/:id` (`sarkari_naukri`, 74 columns)

```
GUIDED
┌ Identity ─────────────────────────────────────────┐
│ Title* [____]  Slug* [____] ✓free                  │
│ Organisation* [▾ searchable: 312 existing values]  │
│ State [▾ regions: 37]   Category [▾ 37 existing]   │
│ Recruitment type [▾]    Status [▾ upcoming|…]      │
├ Dates ────────────────────────────────────────────┤
│ Notification [date] Apply from [date] to [date]    │
│  ⓘ end date must be after start (existing rule)    │
├ Links ────────────────────────────────────────────┤
│ Notification URL [__] Application URL [__] +4      │
│ Official-source chip (drives verification)         │
├ Checklist ▓▓▓▓▓░ 6/8 required for PUBLISH ─────────┤
└ Save (VACANCY-SAVE- ids unchanged) ────────────────┘
```

| form field | DB column | D | G | A |
|---|---|---|---|---|
| title/slug (+ Hindi) | `title` `slug` NOT NULL / `title_hindi` | ✓ | ✓ | — |
| organisation / department | `organization` NOT NULL / `department` (text) | ✓ | ✓ combobox over existing distinct values | ✓ |
| state / district | `state` / `district` (text; 0 values outside `regions.slug`) | ✓ | ✓ picker from `regions` | ✓ |
| category | `category` (text, 37 distinct) | ✓ | ✓ combobox | ✓ |
| status / recruitment type | `status` (`'upcoming'` default) / `recruitment_type` NOT NULL | ✓ | ✓ enum select | ✓ |
| dates | `notification_date`, `application_start_date`, `application_end_date`, `exam_date`, `admit_card_date`, `result_date`, `merit_list_date`, `walk_in_date` … | ✓ | ✓ ordered date inputs with the existing before/after rule | ✓ |
| links | `official_notification_url`, `application_url`, `admit_card_url`, `answer_key_url`, `merit_list_url`, `alternate_links jsonb` | ✓ | ✓ + official-domain chip | ✓ |
| verification | `is_verified`, `verified_at`, `verified_by`, `workflow_status` | ✓ (gated) | ✓ (same gate) | ✓ |
| image | `image_id` → `media` | ✓ | ✓ (library empty today) | — |
| exam link | **none exists** | — | proposal P-1 / soft tag (D-3) | — |

**Effort M. Risk low** — create/edit/publish/stale are all PASS-proven in the matrix, which makes
this the safest high-value target after content. **Test plan:** T-1…T-4 + a mode-switch case added to
`SarkariNaukriEditPage.saveAndVerify.test.tsx`.

### 7.3 Exam editors (five pillars) — `exams` + `exam_editions` + tabs

```
GUIDED (Identity tab)
┌ Pillar [▾ 5 — mirrors the DB CHECK]  Entity type [▾ legal for pillar] ┐
│ Name* [____] Short name [__] Slug* [___] ✓free                        │
│ Category [▾ categories where pillar=…] Subcategory [▾ children]       │
│ Region [▾ regions 37]  Conducting body [▾ 290 existing values]         │
│ Cycle [▾ annual|…]  Selection model [▾]                                │
│ Edition year [▾ 2026(403) 2027(4)]  ⟶ "start 2027 cycle" (existing)    │
├ Reader completeness ▓▓▓▓▓▓░░ 6/8 sections have real content ───────────┤
│ Save (EXAM-SAVE- unchanged) · AI Fill · Verify · View on site          │
└───────────────────────────────────────────────────────────────────────┘
```

| form field | DB column | D | G | A |
|---|---|---|---|---|
| name / short_name / slug | `name`, `short_name`, `slug` — all NOT NULL default `''` | ✓ | ✓ | ✓ |
| pillar / entity_type | `pillar`, `entity_type` enums + `exams_pillar_entity_type_valid` | ✓ | ✓ (`EXAM_PILLARS`, `entityTypesForPillar`) | ✓ |
| category / subcategory | `category_id`, `subcategory_id` uuid | ✓ | ✓ picker | ✓ |
| region | `region` (0 orphans vs `regions`) | ✓ | ✓ picker | ✓ |
| conducting body / website | `conducting_body` NOT NULL text, `official_website` | ✓ | ✓ combobox | ✓ |
| current edition | `current_edition_id` / `exam_editions.year`, `session`, `edition_label`, `status` | ✓ | ✓ year picker | ✓ |
| cycle frequency / selection model | `cycle_frequency`, `selection_model` | ✓ | ✓ | ✓ |
| FAQ | `exams.faqs jsonb` | ✓ | ✓ builder (F-1) | ✓ |
| module prose | `exam_editions.content_modules jsonb` | ✓ | — | ✓ (h2→h3 note, §5.5) |
| resources / syllabus tabs | `exam_resources`, `exam_syllabus_subjects` | ✓ | ✓ add-row pickers (kind list from `e8347e0`) | — |
| SEO | `seo_title`, `seo_description`, `canonical_url` | ✓ | ✓ budgets | ✓ |

**Effort L** (largest surface: `ExamEditorPage.tsx` is 78 KB, `EntranceExamEditorPage.tsx` bigger) —
which is why exams are **third** in §9. **Risk medium:** the save paths are the best-tested in the
repo, but the files are large, so Guided must be an additive layout, never a rewrite.

### 7.4 Pages — `/pages/:id` (`pages`)

Guided = status/slug/SEO/template; Advanced = the RichEditor already used for the body + live checks.
**Effort S** — small form, `pageService.saveSafety.test.ts` already proves stale. Risk low.

### 7.5 Quick add — `/vacancies/quick-add`

Guided by construction: five controls (title, organisation, state, notification URL, apply-by date)
and "create & open the full editor". **Effort S.** Note: it has **no draft restore** today (matrix
row 2); wiring the existing draft hook is step-1 work, not a mode feature.

---

## 8. Test plan for the modes (what "proven" will mean)

| id | file (proposed) | proves |
|---|---|---|
| **T-1** | `src/components/editor/mode/editorMode.test.ts` | default per roleSlug; stored value wins; corrupt/absent storage → default and no throw; keys never contain the mode (M-5) |
| **T-2** | `src/pages/<editor>/<X>.modes.payload.test.tsx` (one per editor) | **the data-loss test.** Render Detailed, fill every field, switch to Guided, switch to Advanced, call `buildPayload` → deep-equal to the payload from the same state in Detailed alone. Also asserts no field is unregistered (M-2). |
| **T-3** | `src/lib/editor/authoringRules.test.ts` | each live check against the fixtures the owner's `gen-check.mjs` scripts already pass/fail on (h1 ban, heading order, ids, length budgets, FAQ placeholder parity with `meaningfulFaqs`) |
| **T-4** | `src/components/editor/pickers/RecordLinkPicker.test.tsx` | exam/vacancy/article search mocked at the service layer; selecting writes `exam_id` **and** `exam_entity_name` (the pair that must not drift); keyboard nav; empty-result state |
| **T-5** | `src/components/editor/mode/ModeSwitch.a11y.test.tsx` | `radiogroup`/`radio` roles, `aria-checked`, arrow-key movement, `Alt+M`, visible focus, live-region announcement |
| **T-6** | existing suites untouched + the full `vitest run` gate | a mode build must not move the 2 043-pass baseline; a regression is the build failing, not the suite being adjusted |
| **S-1** | throwaway spike (allowed this phase, **not written**) | does an unregistered `<div class="info-box">` survive a tiptap reload? Decides §5.2 item 7 (a). |

Plus the owner's manual half: `qa/EDITOR_SMOKE_CHECKLIST.md` gains a 5-line mode section once the
toggle exists (switch modes mid-entry, reload, confirm nothing vanished).

---

## 9. Recommended build order

Each step ships on its own and cannot break an earlier one, because the only shared surface is
"mode is presentation" (§1).

| step | what | effort | ships | risk to others |
|---|---|---|---|---|
| **0** | Extract `buildPayload` per editor into a pure fn + golden tests; add `editorMode.ts`, `ModeSwitch`, context with **Detailed only** (no visible change); add T-1/T-2 harnesses | S | the plumbing and the no-data-loss guarantee, zero UI risk | none |
| **1** | **Guided for the article editor** (`/content/:id`) — reuse `searchExams`, `loadAllowedOptions`, `SlugInput`, `AISuggestion`; add `SearchSelect`, `RecordLinkPicker`, `RequiredChecklist`; localStorage mode with role defaults | M | the owner's request #2, on the editor he actually uses for blog/news | none (Detailed untouched) |
| 1b | *(optional, recommended)* close the two MISSING gaps on the same editor: stale-write via `expectedUpdatedAt` in `updateUnifiedContent`, and the existing draft hook | S | removes the `02deb62`-class blind spot before modes sit on it | needs owner OK — D-4 |
| **2** | **Guided for vacancy + quick add** (state/category/org/date pickers) | M | pickers on the highest-volume editor | none |
| **3** | **Advanced on the article editor**: `Heading.configure({levels:[2,3]})`, `Callout`→`summary-box`, `LinkPopover` + internal picker via `/go/<slug>`, paste rules, live-check rail from `authoringRules.ts`, FAQ builder over the existing `faqs` jsonb | M-L | the owner's request #3 | none; tables show "review before publish" until step 5 |
| **4** | **Guided for the exam editors** (identity pickers, year/edition picker, module checklist) | L | pickers where the pillar/CHECK bugs lived | none; last of the big three because these files are largest |
| **5** | Prerequisites for images and tables done properly: frontend allowlist sanitiser (R-3), `.article-body img/table` CSS, media library populated, image node (D-8) | M (frontend repo) | alt-mandatory images, real tables | gated by D-2/D-8; must not ship before R-3 |
| **6** | Guided for pages, menus (record-link items), categories; Advanced for pages | S-M | the remaining editors | none |

**Deliberately not in this plan:** legacy `/exams`, ELMS `/entities`, `/taxonomy`, and the three
unrouted editors — they need a keep/delete decision first (matrix rows 24-26, 29-31).

### 9.1 Status — steps 0 and 1b built on 2027-01-01 (owner: "BUILD EDITOR MODES, STEPS 0 AND 1b ONLY")

| step | landed | where |
|---|---|---|
| 0 | `buildContentPostPayload` extracted from `onSubmit` verbatim (golden-pinned), `editorMode.ts`, `EditorModeContext.tsx`, `ModeSwitch.tsx`, Detailed only | `src/pages/unified-content/contentPayload.ts`, `src/components/editor/mode/` |
| 1b | `updateUnifiedContent(id, input, expectedUpdatedAt)` + the page's guard, `contentGateIssues` (title/slug/exam link always; FAQ meaning, image alt, exam-name drift on publish), `useLocalDraft` recovery banner | `src/services/unifiedContentService.ts`, `src/lib/editor/contentRules.ts`, `UnifiedContentEditorPage.tsx` |

Scope notes, stated so a later step does not read them as an oversight:

* **Payload extraction covered the article editor only.** The owner paired step 0 with step 1b on
  `/content/:id`, and the vacancy editor has nothing to extract — its state object *is* the payload.
  The exam and pages editors still carry inline payloads; their extraction belongs to steps 1-4, 6.
* **`ModeSwitch` renders nothing today**, because `IMPLEMENTED_MODES` is `["detailed"]` and a
  one-option toggle is decoration. The unsaved-changes guard around the switch is therefore wired but
  dormant; step 1 makes it reachable by adding `"guided"` to that array.
* **Step 1b used the LIVE safety vocabulary, not the R2.5 modules.** `lib/editing/saveConflict.ts`,
  `draftBackup.ts` and `editorDirty.ts` each declare themselves inert until R2.5 is approved, and the
  owner froze R2.5 for this build — so the guard reuses `lib/editor/saveSafety.ts` +
  `lib/editor/draftStorage.ts` + `hooks/useLocalDraft.ts`, the same set the routed editors use today.
* **One known wart, deliberately left:** a successful save does not clear react-hook-form's `isDirty`
  (nothing here calls `reset`), so the guard can prompt twice for the same edits. Every editor in the
  repo behaves this way already; fixing it once, centrally, belongs with the step that adds the
  missing guards elsewhere — not as a one-editor patch that makes the editors disagree.

---

## 10. Proposals (written this phase, **not applied**)

| id | file | what | UI that depends on it | needed for step |
|---|---|---|---|---|
| **P-1** | `supabase/proposed/20270101_vacancy_exam_link_PROPOSAL.sql` | join table `vacancy_exam_links(vacancy_id, exam_id, kind, created_by, created_at)` + RLS mirroring the parent tables + REVOKE on direct grants | only the vacancy Guided "linked exam" chip | step 2, optional (D-3) |
| **P-2** | `supabase/proposed/20270101_distinct_lookup_PROPOSAL.sql` | a `SECURITY INVOKER` `cms_distinct_values(table, column)` helper over a fixed whitelist, because PostgREST cannot return DISTINCT values and `organization` (312) / `conducting_body` (290) are free text while `conducting_body` the lookup table has **0 rows** | the organisation combobox in vacancy + exam Guided | step 2 — without it the same picker works off the list endpoints, just with more reads |
| **P-3** | `supabase/proposed/20270101_user_preferences_PROPOSAL.sql` | `user_profiles.preferences jsonb NOT NULL DEFAULT '{}'` | cross-device memory of the editor mode only | none — localStorage suffices (D-6) |
| **R-1** | `supabase/proposed/20270101_publish_gate_on_update_PROPOSAL.sql` | a `BEFORE UPDATE` trigger gating the *transition into* published on `publish_post` / `publish_exam` (an RLS policy cannot express it: policies see only the NEW row and forbid subqueries) | no mode UI; a permission fix | none (owner decision D-1) |

Each file is guarded, commented, ships with its own rollback note, `REVOKE`s direct grants, never
uses `NOT VALID` to fake safety, and **none is applied** — this phase was SELECT-only.

---

## 11. Decisions the owner must make (each with my recommendation)

| id | question | options | **recommendation** |
|---|---|---|---|
| **D-1** | The content editor's free `status` select + the RLS publish gap (R-1) | (a) page-level `usePermission(P.PUBLISH_POST)` gate now, (b) apply the UPDATE-policy proposal, (c) leave | **(b) + (a)** — the policy is the real fix and the page gate is free; both need your OK because you froze permissions this phase |
| **D-2** | Organisation: seed `conducting_body` (290 exam values + 312 vacancy values are free text) or keep text comboboxes | (a) combobox only, (b) apply P-2 (cheap distinct helper) now, seed + FK later | **(a) for the build, (b) when the picker feels slow.** Seeding is a deduplication project, not a migration — it must not import every typo as authoritative (P-2's header says so) |
| **D-3** | Vacancy ↔ exam link | (a) none until P-1, (b) soft tag `exam:<slug>`, (c) overload `source_table`/`source_id` | **(a)** — (b) invents a convention nobody else reads, (c) corrupts an audited provenance column |
| **D-4** | Fix the content editor's missing stale-write + draft recovery **before** step 1? | yes / no | **yes** (1b, about half a day) — it is the editor the modes sit on, and where the last silent break happened |
| **D-5** | Which URL does the internal-link picker insert? | (a) `/go/<slug>` for exams+vacancies, `/news/<slug>` (or `canonical_url`) for posts, (b) always canonical | **(a)** — it reuses the resolver whose comment forbids the CMS from building URLs. Note `/news/<slug>` and `/news/<section>/<slug>` both render today, so (b) also needs a canonical decision |
| **D-6** | Mode preference storage | (a) localStorage, (b) P-3 jsonb | **(a)** — no DB write, matches the existing per-user layout precedent |
| **D-7** | "Reading level hint" | (a) grade score, (b) sentence/word stats + flags | **(b)** — a grade formula is meaningless for Hindi/mixed text |
| **D-8** | Images | (a) add `@tiptap/extension-image`, (b) a ~40-line custom node | **(b)**, after R-3 — it keeps `alt` mandatory at the schema level and avoids a new dependency; (a) is acceptable if you prefer fewer custom lines |
| **D-9** | Names shown to authors | Detailed / Guided / Advanced | keep these words — they are already in your brief; no invented brand names in the UI |

---

## 12. R2.5 statement (the owner's explicit check)

**This design does not need R2.5, and it does not touch it.**

- R2.5 is the one-Save multi-table editor (`hooks/useSaveAll.ts`,
  `components/entity-editor/SaveAllButton.tsx`, proposal
  `supabase/proposed/20261024_save_exam_page_PROPOSAL.sql`, recorded `[84ba560 (NOT built)]`).
- Every mode above reuses **each editor's existing save calls, unchanged**. Adding pickers and a
  rich-text surface changes no write target, so no multi-table atomic save is required.
- Where a mode wanted *more* than one table in one click — F-2 computing `word_count`,
  `reading_time`, `table_of_contents` — those are **columns of the same row already being written**
  (`blog_posts`, `content_posts`), so it is still one write.
- The frozen `useSaveAll` / `SaveAllButton` files are not imported, modified or referenced by any
  mode file in this plan. If a later step discovers it genuinely needs them, that step **stops and
  comes back to you** rather than unfreezing anything.
