# Editor Smoke Checklist — 10 minutes, owner-run

**Who runs this:** the owner, in his own logged-in CMS at `https://admincms.indianexaminfo.com`
(the host that resolves as of 2027-01-01; `admincms1.…` is NXDOMAIN — see
`docs/DEPLOYMENT_GUIDE.md §Which host is canonical`).
**When:** after every push that touches `src/pages/**`, `src/services/**` or `src/components/**`.
**Why this exists:** reading code cannot prove an editor works. Two of the three defects found in
this audit (2026-12-31 → 2027-01-01) were invisible on screen — the menu editor looked fine right
after it had erased the menu, and the exam editor showed "Govt Exam" while holding a value the
database refuses. Both are caught in 20 seconds each by the steps below.

**Rules that keep this safe**

1. **Never press Publish.** Every step below saves as **draft** (or re-saves an existing record).
   Nothing here should change what the public site shows.
2. **Name every test row `zz-smoke-<something>`** so it is obvious, is excluded from dashboards by
   the `zz-test`-style filter convention, and is easy to find again for deletion.
3. **Write down any Error id you see** (format `SCOPE-XXXXXXXX`, e.g. `VACANCY-SAVE-3F1A9C20`).
   Report the id plus what you clicked. Ids are generated per failure, so they are traceable.
4. If a step says *reload*, actually reload (F5). That is the point of several checks — the bug is
   that the screen lies until you reload.

**Timing:** items 1–6 are the must-do half (≈5 min). Items 7–12 are the rest (≈5 min). Item 13 is the
batch-23 addition — run it whenever `/content/:id` changes.

---

## Before you start (30 seconds)

- [ ] Log in. The top bar shows your name and role. If you are **Super Admin** or **Admin** you can
      reach every editor below; a Writer/Intern will be blocked from some on purpose — that is the
      role test, not a bug.
- [ ] Open DevTools → Application → Local Storage → this origin. Leave it open; you need it at the
      end to clear saved drafts. Keys look like `iei:cms:draft:…` and `cms-draft-v1:…`.

---

## 1. Vacancy — the main editor (`/vacancies`)  ⏱ 90 s

1. Sidebar **Vacancy listings** → **Add vacancy** (or `/vacancies/new`).
2. Fill ONLY the fields marked `*`. Do not touch anything else.
3. Press **Save**.
   - **Must happen:** a green "saved" toast, the URL changes to include the new id, and a
     `zz-smoke-vacancy` row appears in the list after a reload.
   - **Must NOT happen:** a red toast that only says something about a constraint or `null value`.
4. Re-open the row, change one text field, press **Save** again.
5. **Stale-write check:** open the same record in a second tab, change and save it there, then come
   back to the first tab and press **Save**.
   - **Must happen:** a message saying the record changed since you opened it
     (Error id starts `VACANCY-SAVE-`). It must **not** silently overwrite the second tab.
6. **Draft recovery check:** type a title, close the tab without saving, reopen `/vacancies/new`.
   - **Must happen:** a "restore draft" offer, and restoring it brings your text back.

## 2. Vacancy — Quick add (`/vacancies/quick-add`)  ⏱ 45 s

1. Sidebar **Vacancy listings** → **Quick add**.
2. Enter the minimum, submit.
   - **Must happen:** a row is created and you are taken to (or offered) the full editor for it.
   - **Known gap (report only):** this screen has no field-level validation messages and no draft
     restore. If it saves nothing or errors, that is a bug — say which.
3. **Delete** the row you created (list page → trash icon → confirm).

## 3. Exam editors — all five pillars  ⏱ 2 min (this is the one that used to fail silently)

Run once on **Entrance Exams** (`/entrance-exams`), once on **Govt Exams** (`/govt-exam`), and
spot-check **one** of Govt Vacancy / Board / University.

1. Open the list → **Add new**.
2. Type a name `zz-smoke-exam` and a slug. **Do NOT touch the Pillar dropdown.**
3. Pick a Region (it is required — the save must refuse until you do).
   - **Must happen:** pressing Save with no region gives a readable validation message, not a
     database error.
4. Choose a region and press **Save**.
   - **Must happen (fixed 2027-01-01):** the record is created. Before the fix, the Pillar field
     displayed *Govt Exam* while the form held the legacy value `sarkari-naukri`, and every such
     create died with a raw Postgres constraint error and **no exam was created**. If you see that
     again, report the message verbatim.
5. In the same editor, open the **Resources** tab and try to Add a resource.
   - **Must happen (fixed 2027-01-01):** the Kind dropdown offers only *Mock test*, *Sample paper*,
     *Syllabus PDF* for a NEW resource. Legacy kinds may appear only attached to an existing row,
     labelled `(legacy - no longer added here)`. Before the fix the default was `previous-paper`
     and Add always failed.
6. Open the **Syllabus** tab, add one subject, press Save → no error id starting `SYLLABUS-`.
7. **Delete** `zz-smoke-exam` (list → delete → confirm).

## 4. Content / blog article (`/content`)  ⏱ 90 s

1. Sidebar **Content** → **New** (route `/content/new`).
2. Choose type **Article**, give it a title and body. Leave the exam link empty (an article must not
   be tied to an exam). Press **Create**.
   - **Must happen:** it saves. This is the regression that was broken until commit `02deb62`
     (NULL into `content_posts.pillar`), so if it fails, that class of bug is back.
   - **Also try a Hindi title** — the slug box must produce a non-empty slug or warn you. A Devanagari
     title with an empty slug must be refused with a readable message, not a database error.
3. Set status **Draft**, save. Then change status to **Published** and save (you are allowed to as
   Admin) — the list must show it as published.
4. **Delete** the row.

## 5. Public bulletin (`/bulletins`)  ⏱ 60 s

1. Sidebar **Public bulletins**.
2. Create a bulletin titled `zz-smoke-bulletin`, save as **draft**.
   - **Must happen:** no error; Error id prefix if it fails is `BULLETIN-SAVE-`.
3. Reload the page and confirm the draft is still there **in the database** (not just on screen).
4. Use **Set status** to move it, then **Delete** it.
5. The Telegram button may create a *queued draft* only — nothing sends while
   `kill_switch=true, dry_run=true`. If a step claims it "posted", that is a bug: report it.

## 6. Menu Manager (`/menus`) — the destructive-save check  ⏱ 90 s

**This is the highest-value 60 seconds in the list.** Until commit `394e233`, "add one item, press
Save" deleted every item in the menu and then errored, and the screen still showed the old items
until you reloaded.

1. Sidebar **Menu Manager** → pick the **footer-nav** menu (27 items).
2. Add ONE item: label `zz-smoke-link`, URL `https://www.indianexaminfo.com/`.
3. Press **Save**.
   - **Must happen:** a success message, no error.
4. **Reload (F5) immediately.**
   - **Must happen:** all 27 original items are STILL there **and** your new item is present.
   - **Bug signature:** fewer items than before the reload, or an error toast about `uuid`/
     `invalid input syntax`. If items vanished, say which menu — do not press Save again.
5. Now **remove** your item and Save, reload, confirm the menu is back to 27.
6. Try Save with an item that has an empty label: it must refuse and say the menu was left unchanged
   (this guard was added in `394e233`; the message reads like "N menu item(s) have no label … the
   menu was left unchanged"). No Error id appears on this screen by design — it has none yet.

## 7. Navigation settings (`/navigation`)  ⏱ 30 s

1. Sidebar **Taxonomy** (route `/navigation`).
2. Toggle a badge or reorder two entries, save, **reload**, confirm the change survived.
3. Undo it the same way. (No rows are created here, so nothing to delete.)

## 8. Categories (`/categories`)  ⏱ 45 s

1. Sidebar **Categories** → pick any pillar tab → **Add**.
2. Name `zz-smoke-category`; watch the Slug box check availability.
3. Save → the row appears **under that pillar tab only** (a wrong-pillar save would show it
   somewhere else or not at all).
4. Edit it, set a Parent from the dropdown, save, reload — the parent-child nesting must render.
5. Delete it.

## 9. Pages (`/pages`)  ⏱ 45 s

1. Sidebar **Pages** → **New page**, title `zz-smoke-page`, status **draft**.
2. Type into the rich-text area, add an H2 and a link, Save.
3. Reload and reopen: your HTML structure must survive (heading still an H2, not a paragraph).
4. Deliberately trigger the stale path: open the page in two tabs, save in one, then save the other
   → you must get `PAGE-SAVE-…` "changed since you opened it", not a silent overwrite.
5. Delete the page (Pages list → delete).

## 10. Media Library (`/media`)  ⏱ 30 s

1. Sidebar **Media Library** → upload a small image you already have.
2. Set **alt text** on it and save → reload → the alt is still there.
3. Delete the asset (this is the only place deletion is expected).

## 11. Users & Settings (read-mostly)  ⏱ 30 s

1. Sidebar **User Management**: open a non-you user and set a temporary password.
   - **Must happen:** the confirmation names the user, and **no password or key is ever shown on
     screen or in the console.** If a secret appears in the UI, that is a security bug — report it
     immediately.
   - Do NOT change your own account or create a user.
2. Sidebar **Settings** → change one harmless value (e.g. `posts_per_page` 20 → 19 → back to 20).
   Save and reload; the Settings page must show your restored value.

## 12. AI Fill — dry run only  ⏱ 45 s

1. In the Entrance Exam editor, open **AI Fill** and paste a short real notice you have on hand
   (one paragraph with a date is enough).
2. **Must happen:** every proposed field shows a source quote or is marked as an AI draft; the
   Apply button does not write anything you did not approve.
3. **Must NOT happen:** nothing should invent a URL, a number or a date. If Apply fills a Pillar
   with a legacy name (`sarkari-naukri`, `board-university`), that was fixed 2027-01-01 — report it.
4. Press **Cancel**, do not save the record.

## 13. Article editor — phase 2 steps 0 + 1b (`/content/:id`)  ⏱ 4 min

This is the only editor that changed in batch 23. Four checks, in order. Pick any existing
article — do not create a row here.

1. **Step 0 must be invisible.** Open the article. In the header action row there must be **no**
   "Editor mode" control — step 0 ships Detailed only, so `ModeSwitch` renders nothing. In the
   console: `Object.keys(localStorage).filter(k => k.startsWith('iei:cms:mode:'))` must be **empty**
   (the mode is never written until a second mode exists). Then change one field and press Save —
   the record must save exactly as it did before (payload extraction changes nothing).
2. **The required-field gate refuses before the network.** Set **Status = Published**, type `TBD` as
   a FAQ answer on the SEO tab, and leave one body `<img>` without `alt`. Press Save.
   - **Must happen:** an amber panel — "2 things to fix before this can be saved:" — listing
     *"1 FAQ answer has no fact in it — the site hides them…"* and *"1 image in the body has no alt
     text — describe the image or remove it."* Clicking a line must jump to its tab (FAQ → SEO).
   - **Must NOT happen:** DevTools → Network stays empty for the `content_posts` PATCH. A toast fires
     with the first message. Switching Status back to Draft must let the same record save (the gate
     only blocks publish-grade rules).
3. **Stale write is refused, and auto-save stops.** Open the **same** article in a second tab.
   Save in tab B, then change something in tab A and Save (or wait ~5 s for auto-save).
   - **Must happen:** a red banner — "Save failed: This record changed since you opened it. Reload the
     latest version before saving. Error id: CONTENT-SAVE-…" — and after that, tab A must **stop**
     sending auto-save writes (watch Network for 10 s: nothing new). Reload tab A; the newer text is
     there and a fresh Save succeeds.
   - If tab A overwrote tab B, that is the batch-22 defect coming back — report it with the Error id.
4. **Draft recovery offers, never applies.** Change the title, do **not** save, reload the page
   (F5).
   - **Must happen:** an amber box "Unsaved changes from this browser are available." with
     **Restore draft** / **Discard** and a "Draft saved …" timestamp. **Restore draft** puts the typed
     title back without writing; **Discard** clears it. After a real Save, a further reload must show
     **no** box (the draft is deleted on success).
   - If you restore a draft older than the row, the box says "This record changed after the browser
     draft was made. Compare before restoring it." and the button reads **Restore anyway** — that is
     the stale-draft flag working, not a bug.

---

## Clean-up (2 minutes — do not skip)

- [ ] Delete every `zz-smoke-*` row you created: vacancies (3), exam(s), content article, bulletin,
      page, category. Menu item and media were removed in their own steps.
- [ ] Confirm nothing went public: open `https://www.indianexaminfo.com/` in another browser window
      and search for `zz-smoke`. There must be **no** result. If there is, unpublish immediately
      and tell me the URL.
- [ ] Clear the draft keys you saw offered during the run: DevTools → Application → Local Storage →
      right-click → Delete on the `iei:cms:draft:…` / `cms-draft-v1:…` entries (or run
      `Object.keys(localStorage).filter(k=>k.includes('draft')).forEach(k=>localStorage.removeItem(k))`
      in the console). Drafts live only in your browser; they never reach the database.
- [ ] Optional DB-side proof that nothing was left behind (Dashboard SQL / MCP, read-only):
      `select slug from exams where slug like 'zz-smoke%'` and the same against
      `sarkari_naukri`, `content_posts`, `blog_posts`, `pages`, `categories`, `menu_items` —
      each must return **0 rows**.

## What to report back

For every ✗ line: **the step number, the exact toast text, and the Error id** if one is shown
(`VACANCY-SAVE-…`, `EXAM-SAVE-…`, `PAGE-SAVE-…`, `BULLETIN-SAVE-…`, `RESOURCE-SAVE-…`,
`SYLLABUS-UNIT-…`, and since batch 23 `CONTENT-SAVE-…` for the article editor). **Note:** the Menu Manager, Categories and Quick add screens do **not** generate
Error ids — they show the raw message. For those, quote the whole sentence. A "no error shown but
the data is wrong after reload" is the most important kind of report — say which screen and what you
expected.

## Known UNTESTED items (do not spend your 10 minutes here)

These editors have **no automated proof** and were not exercised in this phase; they are listed so
you know a green tick above does not mean "everything is covered":

| Editor | Route | Why it is UNTESTED |
|---|---|---|
| Legacy Exam Manager | `/exams` | Not in the sidebar (orphan route). Bug #3 fixed here, but no page test exists. |
| Entity workspace (ELMS) | `/entities` | Orphan route; `entity` holds 3 rows only. |
| Taxonomy manager | `/taxonomy` | Orphan route; no service test. |
| Education-news editor | unrouted (`/education-news` → `/content`) | Dead page; `cms_education_news` still has 100 live rows. |
| Blog editor | unrouted (`/blog` → `/content`) | Dead page; `blog_posts` is still written by data migrations. |
| Exams/Resources/Content **bulk import** | Bulk import dialog | `excelBulkOps` tests exist; the dialog itself has no test. |
| Ads, Social queue, Audit log | `/ads*`, `/social`, `/audit` | Out of scope for this audit. |
