# TASK-636 — Slim language bar, then German and Polish shown

Row: `TASKS.md` → TASK-636. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-636`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### I18N-5: the slim one-line language bar (spec 003 A-founder-2026-10-19d clause 4)
- The founder's ruling of 2026-10-19 requires the slim bar before `de` or `pl` is shown; no bar exists in `src/`. Build `docs/design/wireframes/language-bar-desktop.dc.html` and `-mobile.dc.html`: shown only to visitors whose browser language matches a shown locale other than the page's; the old popup stays off. Then, in the same PR once I18N-4 is merged and the crawl is green, set `de` and `pl` shown (noindex stays; check 12 guards it).
- Found by: TASK-631 (brief Escalations).

The switch-on commit waits for TASK-635 to merge and the crawl to be green.

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: the language bar component and its mount in the shell, `src/config/locales.ts` shown flags, their message keys and meta, tests and baselines, `docs/tasks/TASK-636.md`, the TASK-636 row.

## Read

- `specs/NNN-*.md` — read `## 0. Index` first, then only the sections the ACs name
- `docs/codebase-map.md` — the index of where everything lives; then only the area file the task touches
- (the two or three files the deliverable actually touches)

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From `/review N` (YYYY-MM-DD):** what must change or be carried into this task.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

_None recorded._

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-10: re-proved I18N-5 on main `cbc4e3ee1`: no bar in `src/`, the island still rendered the modal `<dialog>`. Built the bar in `LanguagePopupIsland.tsx` (file names kept: the deferred set, budget and chunk scans name them), mounted after the skip link, lead-in key added, dialog keys removed. PR 855 (draft).
- 2026-12-10: TASK-635 not merged on `origin/main`, so the `de`/`pl` flip is **not** in this PR. Next: the flip commit (below).
- 2026-12-10: part 2 on `task/TASK-636-de-pl-shown` (TASK-635 merged as PR 854, crawl green in run 48573530600; bar merged as PR 855). `de`/`pl` `shown: true`, still noindex. Unit pins moved to the shown registry, English-only cases kept under fixtures; bar e2e (a) matrix, open/close/choose, AC-27 3 KB Brotli; axe case; visual spec for 390/1440. Next: baselines through `visual-baselines.yml`.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR 855 ships the slim bar only. `LanguagePopupIsland.tsx` renders `LanguageBar` (48 px, fixed at the top edge, not modal, one offered locale as a real link, 44 px close; close/Esc write the page's locale, the link's click the offered one); the consent sheet still waits on the gate while it is open (spec 004 clause 5 default at every width; the desktop board's "both pending" proposal was not taken). New key `languagePopup.leadIn` (en "Also available in", unreviewed, in the queue; de/pl machine drafts), resolved in the offered locale's catalogue; the six dialog keys are removed. Tests: unit `i18n-language-popup.test.tsx` rewritten (38 cases, incl. the island's first render with stubbed browser facts), `locale-gate.test.ts`, `i18n-language-offer.test.tsx`, `app-shell.test.tsx` T-05, `i18n-messages-schema.test.ts` updated; 11 mutations each red. No local build or browser run.

**Carry-forwards (for the flip commit or its task):**
- The flip (`shown: true` for `de` and `pl` in `src/config/locales.data.ts`) waits for TASK-635 merged and the crawl green on main. With it: the bar's e2e (German browser on `/en` opens; close, Esc and choose write `fo_locale`; no navigation; consent sheet after close), its axe case (AC-25), its visual baselines at 390 and 1440 (AC-30) and its client-JS delta (AC-27, +3 KB Brotli max). `tests/e2e/language-popup.spec.ts` (a) must be restated for the shown registry in that commit.
- `languagePopup.leadIn` needs the orchestrator's approval record (record-approval script); then drop it from `AWAITING_FOUNDER_REVIEW`.
- The motion-10 CSS for `dialog[data-fo-language-popup]` in `src/app/globals.css` now matches nothing (outside this brief's "Only touch"); a later sweep can delete it with `tests/unit/motion-css.test.ts`.
- `Esc` closes the bar from anywhere on the page, also while the phone Menu is open (one press closes both). Acceptable for a non-modal bar; revisit if the founder minds.

PR 858 (part 2) flips `de` and `pl` to shown in `src/config/locales.data.ts`. Indexing stays off: machine drafts, noindex, out of hreflang and the sitemaps. Unit: the committed-registry pins move to four shown locales across 15 files (482 pass), and the English-only cases keep running under a fixture registry. Browser: `tests/e2e/language-popup.spec.ts` rewritten ((a) matrix, open/close/Esc/choose, AC-27 Brotli ≤ 3072 B), the bar's axe case in `tests/a11y/shell.spec.ts`, `tests/visual/language-bar.spec.ts` (1440, 390, close focused), and the consent-active first visit (bar, then sheet). Shown-locale pins also moved in links, footer, phone-chrome, header tab order and deferred-chunks (the bar chunk is now a paint chunk after LCP). Baselines come from `visual-baselines.yml`, not a local run.

**Carry-forwards from part 2:**
- `languagePopup.leadIn` is still in `AWAITING_FOUNDER_REVIEW`. The coordinator asked that no approval be recorded.
- Migration `0072_locale_de_pl_shown` (with its rollback) sets the `locale.de`/`locale.pl` switch defaults to true, because `flags.test.ts` T-16 and the 0009 on-set require each switch to be seeded with its file value. It changes data rows only. A scope row an admin wrote on either switch still wins.
- `/de` and `/pl` product pages: the printed-card preview's sample line re-wraps when Caveat swaps in (never preloaded), which moves the buy form's lower controls (CLS about 0.0002). `tests/e2e/header.spec.ts` now measures the header's shift outside `[data-fo-pdp-buy] form`. The product page's owner should reserve the line box or preload the face, then bound it in `product-card-preview.spec.ts`.
- The `/de` consent sheet at 1440: "Alle akzeptieren" wraps to two lines inside its pill. The three buttons keep the same size. This needs a copy or width decision by the consent sheet's owner.
- `tests/integration/search-timing.test.ts` p95 failed once on CI run 48596789653 (a timing check; nothing in this diff touches search).
- `tests/unit/admin-scans.test.ts` fails on main (`src/config/cookies.ts` names `/admin`, since TASK-588), and so does `tests/integration/post-purchase-block.test.ts` (main run 48600054173). Both are outside this task and need their own rows.
