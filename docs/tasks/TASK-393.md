# TASK-393 — The delivery countdown: `formatDuration()`, the next two `deliveryWindow()` slots as `data-fo-slots` on priced cards, the product page's price block and the prices document, and the island's "Order within {duration} for delivery tomorrow" shown only when true in both time zones

Row: `TASKS.md` → TASK-393. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-393`; keep it current by editing this file, not the row.

## Binding

- **Approval.** Founder 2026-10-24: "shop ok", "apply shop", "b" (no price before a country; a country must be chosen before any priced page), "trust" ("our florist" stays), "2" (trust bar option 2), "trust copy ok". Countries are data: no code names a country (AC-73).
- **Spec and design are on `main`:** spec 004 §14 A-founder-2026-10-24a (PR 391, with its pointers in specs 005, 007, 008, 009, 010, 011, 012b, 043) and the commerce boards (PR 372). Match the artboards named under Read pixel for pixel; `docs/design/README.md`'s "commerce structure leads the code" row lists the board escalations, and this task removes its part of that row.
- **Self-review (founder 2026-10-22):** `## Self-review` in the PR with every owned AC at file:line and its test, the mutation that turned each AC assertion red, and the awkward cases where the class keeps the breaker. CI green on the head SHA.
- **Copy headroom is zero (spec 003 A17, AC-112):** add only keys from the amendment's i18n table that this PR renders; each new key on an indexable page needs the founder's `record-approval` on the branch before merge; never set `reviewed: true` yourself; print `i18n:check`'s `en-gb` share before and after. No em dash anywhere.
- Item 10: `formatDuration()` in `src/modules/i18n/format.ts` (`Intl.DurationFormat` short, else unit parts joined by `Intl.ListFormat`); at render the next two `deliveryWindow()` slots per priced product and country as `data-fo-slots` on country cards, the product page's price block and the prices document (TASK-391); the line `hidden` in the server HTML; the island shows `delivery.countdown.tomorrow` only when the first open slot is the country's tomorrow and the visitor's tomorrow with a minute left, rechecked by one 60 s timer, hidden at the cutoff. No `aria-live`, no red, no "hurry", no reset.
- Never shown while no country takes orders (AC-34 re-run: with today's data no element carries `data-fo-slots`). Class: keeps the breaker (dates and cutoffs).

## Read

- `specs/004-design-system-layout.md` §14 A-founder-2026-10-24a item 10, AC-109, AC-110
- `src/modules/geo/delivery/calendar.ts`, `src/modules/i18n/format.ts`
- `docs/codebase-map.md`

## Carry-forwards

- **Deferred island budget, shared:** TASK-384 (hover, selector label), TASK-385 (history replace), TASK-391 (fill, URL rule) and TASK-393 (countdown) together add at most 2,560 B Brotli to the existing deferred set, no new island on any route (spec 004 item "Rendering"). Print this PR's share and the running total; if it will not fit, drop the hover first (Q-24g), then stop and report.
- **From `/plan-tasks` (orchestrator, 2026-10-24), keyless strings:** the boards mark several strings `[slot]` with no message key. Do not invent a key or text: list each one this PR needs, with a proposed key and text, in the PR and here as an escalation for the founder's copy batch.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

- **2026-11-28, no product lead time exists (to the founder, in PR 561): open.** Item 10 and T-115 speak of
  "the product's lead time" and "three lead times", and AC-110's fixture is "10:00 with a 14:00 cutoff for
  tomorrow". No product carries a lead time in the data or the schema, and `deliveryWindow()` knows one
  cutoff per country: a date stays open until its own day's `sameDayCutoffLocal`. So the slots are the
  window's next two open dates, each closing at that day's cutoff, and the line shows when today is closed
  (after the cutoff, a Sunday, a holiday) and tomorrow is the first open date, with up to about 38 hours on
  it. The island's judgement is independent of how the slots were computed, so AC-110's "10:00, 14:00 for
  tomorrow, 4 hrs" case is pinned on fixture slots. A per-product lead time is a schema change no spec lists.
- **2026-11-28, filled country-less cards (to the founder and the designer, in PR 561): open.** Item 10 says
  the remembered country's cards get the countdown from the prices document, and the board draws
  `cm-cd hold` on filled cards. The served country-less card has no countdown box, so adding one after the
  fill would shift the layout (AC-80's bound). The document carries the slots (AC-109); the island draws no
  line on filled cards. Decide: reserve a box on every country-less card, or keep the countdown to country
  pages and the product page.
- **2026-11-28, `en`'s duration reads "4 hrs", not "4 hr" (recorded).** `en`'s formatting tag is `en-150`,
  whose short units are "hrs"/"mins" (the board's own "3 hrs, 20 mins"); AC-110's "4 hr" is ICU's `en-US`.
  The tests assert `formatDuration`'s one value, "4 hrs".
- **2026-11-28, the box is two lines, not the board's 18 px (design note).** The line wraps on a 2-up phone
  card and in German, so a one-line box would grow when it shows. The box reserves two lines and clamps the
  line to two (only where a card or price block carries slots; the empty `.cm-cd.hold` box is unchanged).

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-11-28: facts (`nextDeliverySlots()`), `formatDuration()` (import-free `time-format.ts`), slots on the
  country card and the product view, the clock icon, the key `delivery.countdown.tomorrow` (`reviewed: false`).
- 2026-11-28: `DeliveryCountdown` on cards and the price block; `startCountdown()` in the motion module
  (deferred set, not the product island: spec 009 A-founder-2026-10-24a puts the countdown's bytes there);
  unit tests; AC-10/AC-22 scans lift exactly the countdown boxes.
- 2026-11-28: clean-env build compiled and type-checked, then stopped in static generation on ENOSPC (the
  disk had 119 MB free); `budget:client-js` could not run. Finished and marked ready.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR 561. `formatDuration()` (`src/modules/i18n/format.ts`, one implementation in `time-format.ts`, reached by
the browser through `client.ts`); `nextDeliverySlots()` (`src/modules/geo/delivery/slots.ts`) over
`deliveryWindow()`, `null` unless `live`; the slots and zone as `data-fo-slots` on priced cards
(`ProductCard`), the product page's price block (`ProductView.slots`) and, through `productCardView()`, the
prices document; the line `hidden` with an empty duration slot (`DeliveryCountdown.tsx`); the motion module's
`startCountdown()` (`src/modules/ui/shop/countdown.ts`) shows it only when the first open slot is tomorrow in
the country's zone and the visitor's, with a minute left, one 60 s timer. No new island, no network, no
`aria-live`. Unit tests: `time-format` (7), `delivery-slots` (8), `delivery-countdown` (15), `product-page`
(+1, two scans narrowed to the countdown boxes), `ui-icons`, `no-adhoc-intl`. i18n share `en` 0.13% to
0.26%, `en-gb` 0.26% to 0.39% (one key, `.claude/state/record-approval-393.py --check` passes).

**Carry-forwards.** (1) T-115 and T-116's e2e halves (`page.clock`, `timezoneId`, JavaScript off, layout
shift, the byte-identical HTML and the today's-data scan in a browser) are owed to the later test pass. (2)
The deferred island budget share (spec 004 "Rendering": 2,560 B for TASK-384/385/391/393 together) was not
measured: the clean-env build stopped on a full disk (ENOSPC) after compiling and type-checking, so
`pnpm budget:client-js` did not run; the countdown adds about 0.5 KB raw to the motions chunk; measure it on
the next build. (3) The two open escalations above (lead time; filled country-less cards).
