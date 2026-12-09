# TASK-095 — Gates, honesty and spec close: forbidden-claim scan over both states in all locales + JSON-LD, Lighthouse on hub + one corridor per indexable locale (`categories:seo` on indexable URLs only), axe on hub + corridor both states × 4 locales + `/ar-XB` with no exception list, visual baselines (9 × 2 platforms), `docs/design` artboard test rows, `docs/runbooks/corridor-content.md`, architecture §2/§3, RoPA note, README, spec §14

Row: `TASKS.md` → TASK-095. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-095`; keep it current by editing this file, not the row.

## Binding

- **This is spec 007's closing gate.** Owns **AC-19** (§9 L266; T-20), **AC-25** (L276; T-26),
  **AC-26** (L277; T-27, T-28), **AC-27** (L280; T-29), **AC-28** (L281; T-30). Nothing here adds a
  feature: every item either proves what shipped or records it. Dependencies TASK-088, 093, 094 and
  120 are all merged or in review before you start — read their `## Result` sections first, because
  your job is to prove their claims collectively rather than re-derive them.
- **AC-19 is the honesty gate and the reason this task exists.** No corridor page, hub page or their
  JSON-LD may contain a review, rating, star, testimonial, review count, Trustpilot mark, partner
  name, partner photo, florist count or delivery-photo claim; and in **guide state** additionally no
  price, cutoff, delivery date or same-day claim. Scan the served DOM and the JSON-LD, in every
  locale, in **both** states — not the source. TASK-120 built the shared sweep in
  `tests/e2e/chrome-honesty.spec.ts` and `tests/support/listing-honesty.ts`; extend those rather
  than writing a third scanner, and inherit its `PAGES` list (TASK-120 added the all-destinations
  hub; TASK-109 added the country shop root).
- **AC-25's numbers must be trustworthy.** Lighthouse over the Brotli origin on the hub plus one
  corridor per indexable locale: performance, accessibility and best-practices ≥ 0.95, LCP
  < 2 000 ms, CLS < 0.05; `categories:seo` ≥ 0.95 asserted on indexable URLs only and deliberately
  unasserted on the `noindex` set. **Run it on a quiet machine.** On 2026-09-18 the orchestrator ran
  eight agents at once and the 15-minute load average reached 28 — Lighthouse measures wall-clock,
  so a score collected under that load describes the machine, not the site. Check
  `pgrep -fl "next build|next start|playwright|lighthouse"` **and** `uptime` before you collect, and
  record the load average beside the numbers in `## Result` so a reviewer can judge them.
- **AC-26**: axe with zero serious/critical and **no exception list** on the hub and on a corridor in
  both states, in all four locales and `/ar-XB`; nine visual baselines × two platforms at 0.1 %.
  `linux/` baselines are stale (3 files against 82 `darwin`) — TASK-099 owns regenerating them from a
  CI artefact, so state plainly which platform you actually produced rather than claiming both.
- **AC-27**: the §12 artboards exist, are listed in **both** `canvas.json` files and the
  `docs/design/README.md` table, pass `tests/unit/design-docs.test.ts`, and the shipped page matches
  their block order, states and copy. Where a drawing and the code disagree, spec 008 §14 **A9** is
  the precedent: the spec text governs, the drawing is the stale artefact, and you add a dated row to
  the README rather than building the drawing. Two such rows already exist (TASK-120's chrome band,
  TASK-109's delivery-facts panel) — check whether either is now dischargeable.
- **AC-28**: `docs/runbooks/corridor-content.md` exists and is indexed; `docs/architecture.md`
  §2/§3 list the new content directory, routes and the `geo`/`seo` module surfaces;
  `codebase:map --check`, `i18n:check`, `specs:index --check` green; the RoPA carries the "no new
  processing" note; the README documents `corridor:check`.
- **You do not flip indexing.** TASK-096 owns the domain, `NEXT_PUBLIC_SITE_URL`,
  `isIndexingEnvironment()` and the `noindex` lift. Your job is to make that flip a one-line
  configuration act with every gate already proven. If you find something that would only fail
  *after* the flip, record it in `## Carry-forwards` for TASK-096 rather than pre-empting it.
- Gates: the extended e2e honesty scan, Lighthouse, axe, visual, the docs unit tests,
  `pnpm typecheck`, `pnpm lint`, `pnpm i18n:check`, `pnpm codebase:map --check`,
  `pnpm specs:index --check`. Report every number with the machine load it was taken under.

## Read

- `specs/007-corridor-pages.md` — `## 0. Index`, then §9 AC-19/25/26/27/28, §10 T-20/26/27/28/29/30,
  §12 (the artboard list and the exit signal), §14 **A1–A8**.
- `specs/008-country-shop-category-occasion-pages.md` §14 **A9** only (the stale-artboard precedent).
- `docs/tasks/TASK-088.md`, `TASK-093.md`, `TASK-094.md`, `TASK-120.md` — each `## Result`, which is
  what you are proving; and `docs/tasks/TASK-096.md`, which is what you are unblocking.
- `docs/design/README.md` (the "where the sheet and the code currently differ" table),
  `docs/design/wireframes/canvas.json` and the root `canvas.json`.
- `docs/codebase-map.md` — `modules/seo`, `tests/e2e/chrome-honesty.spec.ts`,
  `tests/support/listing-honesty.ts`, the Lighthouse and visual configuration.

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From `/review 65` (2026-09-16, TASK-090):** add `src/modules/seo` to `SCANNED_PATHS` in `scripts/check-no-db-imports.ts` (spec 007 AC-1); the module is DB-free so the gate passes on addition.
- **From `/review 66` (2026-09-16, TASK-088):** rule 5 (shingle distinctness) compares bodies within one locale only, so an `en-gb` override that near-copies its `en` base is invisible to it (rule 17 checks title/description/≥2 FAQ answers, never the body); measured cross-locale `en/nl` vs `en-gb/nl` 0.695, others 0.80–0.95. Alternates are near-duplicate by design (§13 Q9), so decide at the gates close whether rule 17 gains a body clause or rule 5 a cross-locale term, and record it in spec 007 §14.
- **From `/review 70` (2026-09-16, TASK-091):** (1) the AC-19 honesty scan must cover the **whole document**, not `main` — TASK-091's e2e passed only because it was scoped to `<main>` while the chrome promised same-day delivery (fixed by TASK-120; make TASK-120 a dependency). (2) The 2026-09-15 ruling (e) — the FAQ item saying the page is not yet available in Polish — is **absent** from `content/corridors/en/pl-guide.md` (10 items; the artboard drew 12): add it in the content pass. (3) `linux/` visual baselines for the corridor follow the first CI run. (4) The page artboards' fourth calendar column ("what it means here") has no data source — three columns ship; the artboard amendment lands in TASK-091 round 2, and a fourth column would need a schema field plus ~80 authored sentences (spec 007 §14 record if ever pursued).
- **From `/review 70` round 2 (2026-09-16):** harden `tests/unit/corridor-corpus-index.test.ts`'s `node:fs` detector — it matches only `from "node:fs"` and misses a bare `import "node:fs";` and `await import("node:fs")`; `tests/unit/support/import-closure.ts` `tsconfigAliases()` strips JSONC line-by-line and would break on a trailing same-line comment.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

- **2026-12-09, copy (to the orchestrator): the Polish-availability FAQ item.** The 2026-09-15 ruling (e) (`/review 70` carry-forward 2) asks for an FAQ item in `content/corridors/en/pl-guide.md` saying the page is not yet available in Polish. It is still absent (10 items). Adding it is new buyer copy, so it is an escalation, not a fix here. `open`.
- **2026-12-09, budget (to the orchestrator): Lighthouse script transfer is over 131 072 B on the hub and the corridor.** Measured locally over the Brotli origin: hub 134 771 B, corridor 133 613 B (every run). `pnpm budget:client-js` reports the same pages within budget (125.6 KB br) because it counts bodies, while Lighthouse's `transferSize` adds about 350 B of headers to each of the 13 chunks. This diff changes no application code, so the same red is on `main` for every URL in the list. It is spec 004 AC-24's budget, not this task's scope: a new task is needed before AC-25 can be green. `open`.

## Progress

- 2026-12-09: AC-19 sweep (e2e + unit), AC-25 Lighthouse entry and pin, AC-26 axe matrix and RTL corridor shots, AC-28 docs, spec §14 record, artboard parity row; local build, e2e, axe, visual and Lighthouse runs in the build slot.

## Carry-forwards (from this task)

1. **`linux/` baselines** for `pseudo-rtl/ar-XB-corridor-{hero,facts}.png`: the `visual:baselines` label is on PR 718 (run 48205075952, queued). Download `visual-baselines-linux`, look at the two images, copy them in, `pnpm visual:baselines --verify`. Until then the `visual` job's `pseudo-rtl` project misses them (it already misses `ar-XB-shop.png` on `main`).
2. **TASK-096:** manual VoiceOver pass (runbook §7); `/seo-audit` on production re-reads `is-crawlable` and `canonical`.
3. **Pre-existing reds seen, not this diff's:** `tests/unit/design-docs.test.ts` Grid `1-3-xl` (2), `tests/unit/codebase-map.test.ts` size cap (map 58 324 B), `tests/unit/catalog-barrel.test.ts` (`dateSurchargeLabelKey`).

## Result

PR [#718](https://github.com/itsahmeds/flowers-overseas/pull/718). **AC-19 (T-20):** `corridorHonestyOffences()` in `tests/support/listing-honesty.ts` (review shapes, competitor marks, `corridor:check`'s delivery-photo pattern; in guide state also the promise patterns, `PRICE_LITERAL_PATTERN`, a clock time and the delivery-date claim), read by a third `describe` in `tests/e2e/chrome-honesty.spec.ts` over every hub in four locales, every corridor each hub links, and the state-B fixture, body + head + JSON-LD, with a planted control; unit half `tests/unit/corridor-honesty.test.ts` (73 cases: the corpus, the guide catalogue lines, 12 catch/spare pairs). Local e2e 7/7 on both projects. **AC-25 (T-26):** `lighthouserc.json` entry 4 asserts `categories:seo` ≥ 0.95 on the `en`/`en-gb` hub and corridor URLs only; `is-crawlable` and `canonical` skipped (note 4); pinned by `tests/unit/lighthouse-seo-set.test.ts`. Local, 3 runs × 4 URLs, load average 7.19 before and 4.98 after (1 min): perf 1.00 (0.90 on the first cold run), a11y 1.00, best practices 0.96, SEO 1.00, LCP 1 535 to 1 702 ms (2 060 on the first cold run), CLS 0; **script transfer 133 613 to 134 771 B fails 131 072 B** (escalation 2, pre-existing). **AC-26 (T-27, T-28):** `tests/a11y/corridor.spec.ts` now audits the first corridor each hub links in four locales and `/ar-XB` plus state B, whole document, 1440 and 390 px (13 passed locally); `tests/a11y/destinations-hub.spec.ts` drops its 390 px `main` scope (the category row it worked around is gone), 10 passed. New `ar-XB-corridor-{hero,facts}.png` in `pseudo-rtl/darwin/` only, produced locally; `linux/` is carry-forward 1. **AC-27 (T-29):** the four 007 boards are in both canvases and the table; block order and headings match; dated README row added; neither the TASK-120 nor the TASK-109 row is dischargeable. **AC-28 (T-30):** `docs/runbooks/corridor-content.md` (indexed), architecture §2 (`content/corridors/`, robots and sitemap routes) and §3 `seo` row, RoPA spec 007 note, README already documents `corridor:check`; `tests/unit/corridor-docs.test.ts`. Also: `node:fs` detector catches a bare import (dynamic build-time imports in `catalog/` left alone on purpose), `tsconfigAliases()` reads JSONC through TypeScript. Spec 007 §14 A-TASK-095 records the readings and the rule-5 decision.
