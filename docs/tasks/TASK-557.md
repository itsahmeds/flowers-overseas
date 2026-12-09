# TASK-557 — Guarantee scan reaches the FAQ and the reviewer's four words (spec 009 A-orchestrator-2026-12-09d): the A11 guarantee-text scan also reads FAQ content in four locales and refuses "fortnight", "keeps", "vase life" and "blooms for" beside a freshness claim; tests T-42 to T-45

Row: `TASKS.md` → TASK-557. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-557`; keep it current by editing this file, not the row.

## Binding

Build the implementer half of spec 009 A-orchestrator-2026-12-09d (PR 698): (1) add `fortnight`/`fortnights` to the week words and `keep`, `keeps`, `bloom`, `blooms`, `vase life` (en), `blüht`, `blühen`, `Vasenleben` (de), `kwitnie`, `kwitną` (pl) to the freshness words in `src/config/freshness-claim.ts`; window, statutory exemption and "N days a week" rule unchanged; (2) the same scan reads the FAQ scope: every `faq.*` value and `content/pages/*/help.md`, four locales; (3) T-42 and T-43 fixtures as the spec's table says, each red with its term or the FAQ reader removed. If a live FAQ or help value fails the scan, stop and escalate it (copy is not yours to change). No key or value changes. Work order `.claude/state/wo-1208.md`.

## Read

- `specs/NNN-*.md` — read `## 0. Index` first, then only the sections the ACs name
- `docs/codebase-map.md` — where everything lives
- (the two or three files the deliverable actually touches)

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From `/review N` (YYYY-MM-DD):** what must change or be carried into this task.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

- 2026-12-09 (implementer, to the orchestrator; `open`). **The new words make TASK-374's seed-copy scan red on three live rows that the amendment puts outside the scan.** Ruling 3 says product and hub descriptions stay outside the scan, but `tests/unit/freshness-claim.test.ts` part 3 (TASK-374) reads every seed copy row, the snapshot and every message with the same `freshnessClaims()`. With the amendment's terms it reports: `seed/data/copy/en/occasions.json` row 18 (`grandparents-day`) `descriptionMd` and `seoDescription`, "Poland keeps two days in January" ("two days" beside "keeps": a calendar fact, not freshness); `seed/data/copy/de/categories.json` row 18 `seoDescription`, "Blühen wochenlang, einmal pro Woche gießen" ("Woche" beside "Blühen": a watering frequency); `seed/data/copy/de/products.json` row 54 `descriptionMd` and its snapshot twin, "mit ein wenig Wasser pro Woche blüht sie lange" (same). The third failure ("putting a withdrawn sentence back… toHaveLength(1)") follows from these. Options: (a) TASK-374's copy scan keeps A11's pre-amendment terms (an exported second term set); (b) the three rows are reworded (copy approval; the `en` row is approved copy); (c) a frequency exemption ("pro Woche", "per week", "once a week") beside "N days a week", which fixes the two `de` rows but not the `en` one. Not chosen by the implementer: copy and scan scope are not this task's. Every live FAQ value and `help.md` passes in four locales. **Answered 2026-12-09 (orchestrator, delegated by the founder):** option (a). The new words apply only to the guarantee and FAQ scopes; TASK-374's seed-copy scan keeps A11's lists; split and tested; no copy changed.
- 2026-12-09 (implementer, to the orchestrator; `open`, minor). AC-38(a) and T-43 name `home.proof.guarantee.title`, which no catalogue has: the home proof strip names the promise with `nav.utility.guarantee` (`src/config/trust.ts` `TRUST_CLAIMS`). The test asserts the four named keys that exist; a spec touch-up should drop the fifth or name the key the home uses. **Answered 2026-12-09 (orchestrator, delegated by the founder):** assert it only where it exists. **Spec 009 needs a pointer** under A-orchestrator-2026-12-09d saying the home names the promise with `nav.utility.guarantee` (a spec-writer touch-up, not this task's).

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-09: terms added to `src/config/freshness-claim.ts`; FAQ scope (`faq.*`, `content/pages/*/help.md`) and T-42/T-43 fixtures in `tests/unit/freshness-claim.test.ts`; all green except TASK-374's three seed-copy cases (Escalations). Blocked on the ruling; a finisher applies it and re-runs the file.
- 2026-12-09: rulings applied. `CATALOGUE_FRESHNESS_TERMS` (A11's lists) for the seed-copy and snapshot scan, `FRESHNESS_TERMS` (A11 plus the amendment) for everything else; `home.proof.guarantee.title` asserted where present. All green.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR 704. Shipped: the amendment's terms (`fortnights?` week word; `keeps?`, `blooms?`, `vase life`, `blüht`, `blühen`, `Vasenleben`, `kwitnie`, `kwitną` freshness words) in `FRESHNESS_TERMS`, the default of every scan; `CATALOGUE_FRESHNESS_TERMS` keeps A11's lists for the seed-copy and snapshot scan (ruling of 2026-12-09), with a test that each amendment phrasing passes it and every A11 sentence still fails it; the FAQ readers (every `faq.*` value, `content/pages/*/help.md`, four locales, read by `guaranteeTextViolations` as the guarantee scope is), and unit tests: T-42 pass and fail lists (each new term killed by the existing branch-deletion case), T-43 `faq.photo.answer` fixture per locale, a `help.md` fixture in the reader's positive control, live `help.md` and `guarantee.md` presence per locale. `tests/unit/freshness-claim.test.ts` and `info-pages.test.ts`: 87 pass; `blog-rules.test.ts` 40 pass; `pages-check.test.ts` has the same 4 banned-words reds as main (legal `de`/`pl` files, not this task). T-44 and T-45 were built by TASK-172 and are untouched. Carry-forward: `pages:check`, the blog rules and the `de`/`pl` draft check also read the default (amendment) terms; they read guarantee and help pages and wider texts, all clean today.
