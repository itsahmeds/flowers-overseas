# TASK-498 — Florist "Your days" and the admin calendar: the florist screen (60 days, booked and capacity, busy days, per-date capacity and days off) in en, pl, de, and the admin month calendar per country with the florist breakdown, row editor, caps and "Suggest peak days"

Row: `TASKS.md` → TASK-498. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-498`; keep it current by editing this file, not the row.

## Binding

- **Approval.** Spec 024 approved by the founder on 2026-10-24 ("specs ok", on every open-question default); build from the spec text, its amendments and the boards on `main`.
- **No review steps (founder 2026-10-22).** No reviewer or breaker agent runs, and no mutation proofs or breaker cases are asked for. The PR description carries the owned AC list: each AC id with the file and the test that proves it. Paste the `pnpm gates:cheap` block.
- Countries are data, never code per country; nothing reads IP, `cf-ipcountry` or `Accept-Language` to decide what to show (ADR-0006). Order status only through `orderService.transition` (ADR-0009). Money in integer minor units with an ISO currency. New keys ship `reviewed: false`; no em dash in any key, text or comment.
- **ACs owned:** AC-29, AC-30, AC-31.
- **No board yet.** The designer draws the florist "Your days" screen (390 px first; en, pl, de) and the admin calendar per country (month view, florist breakdown, row editor, caps, "Suggest peak days for {year}") before this task starts.
- **Florist screen** in the florist area (`/vendor`, spec 026a): default capacity, next 60 days with booked and capacity, busy-day markers by occasion name, per-date capacity and days off through TASK-496's commands; refusals that protect accepted orders; no buyer price or surcharge shown (§13 Q7).
- **Admin calendar:** kind, surcharge, order-by, cap, florist sum, held, remaining and state per date with the per-florist breakdown; read-only without `calendar.edit`; a `demo` country editable with capacity columns blank.
- axe zero serious or critical on both screens; every editor keyboard operable.

## Read

- `specs/024-peak-capacity-surcharges.md`: `## 0. Index` first, then §2 "Florist area, admin, alerts"; §5.3; §9 AC-29 to AC-31
- `docs/codebase-map.md`: where everything lives
- `src/app/vendor/`, `src/app/admin/`
- TASK-496's commands in `src/modules/partners/capacity`

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From `/review N` (YYYY-MM-DD):** what must change or be carried into this task.
- **Owed by this task (2026-12-01, implementer):** T-29, T-30 and T-31's browser half: axe on `{base}/days` in en, pl, de and on `/admin/countries/[iso2]/calendar`, keyboard-only edit flows, and visual baselines at 390 px. They need a seeded signed-in florist and admin in Playwright; the unit and integration layers below prove the rows, words, refusals and RLS.
- **Out of scope (orchestrator 2026-12-01):** the capacity tab on the admin florist detail page (spec 024 §5.3 last row; "same component as the florist screen, admin copy"). The commands already take an admin actor with `capacity.edit`; the tab needs its own task. **Built in PR 620 (2026-12-02)** after the `admin-florist-capacity-*` boards (PR 618).
- **Owed by PR 620 (2026-12-02, implementer):** the Capacity tab's browser half: axe on `/admin/partners/[code]/capacity` with and without `capacity.edit`, the day-off dialog by keyboard, desktop and 390 px baselines (T-29, T-31). The day-off question is a native `<dialog>` opened by script: with JavaScript off, "Make it a day off" on a date with orders answers "Give a reason" without showing the reason field. "Set by florist/admin" on a day off is read from the audit log (`partner_blackout` keeps no author); a column would make it exact. The Profile tab's Days off block still writes the same rows; keep it or replace it with a link here (founder or designer call).
- **For TASK-499:** calendar and capacity edits do not enqueue `capacity.watch` yet; they purge `delivery:{iso2}` directly (upsert and retire: both tags; florist edits within 21 days). Wire the enqueue there.
- **Retention:** the RoPA row (36) names `retention.sweep` deleting `partner_capacity_day` 2 years after the date; the `retention_policy` row is not written yet.
- **Multi-florist members:** a member of two florists sees and edits the first membership's days only.
- **No Cancel button in the day editor:** the row's own "Change" summary closes it (works with JavaScript off). The designer's Cancel can be added as a JS-only control later.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

_None recorded._

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-01: commands (clear, remove day off, usual number), florist read and rows, `{base}/days` page with the `DayEditForm` island, admin read model, `retireCalendarDay`, `/admin/countries/[iso2]/calendar` with grid, list, breakdown, editor, retire and suggest; copy en with pl and de drafts. Tests: unit `tests/unit/florist-days.test.tsx`, integration `tests/integration/florist-days.test.ts`. Clean-env build green. No migration.

- 2026-12-02: admin Capacity tab `/admin/partners/[code]/capacity` (rows `capacity/rows.tsx`, action `capacity/actions.ts`, tab after Contracts), `runDayForm` shared with the florist action, `floristDaysAdminFacts`, `ordersToReroute`; `DayEditForm` gains the audit note, the day-off question and the reroute list; the design-docs prose scan no longer misreads `vendor/days/page.tsx`. Tests: unit `tests/unit/admin-florist-capacity.test.tsx` (16), integration `tests/integration/admin-florist-capacity.test.ts` (7). PR 620.

## Result

[PR 594](https://github.com/itsahmeds/flowers-overseas/pull/594). The florist "Your days" screen (`{base}/days`, nav link after "My bouquets") lists the next 60 days on the destination's calendar with booked of capacity, busy-day markers by occasion name, "Set by you/us", day off, no deliveries and public holiday states, and edits through spec 024's commands (set, back to usual, day off, open again, usual number); refusals `CAPACITY_BELOW_COMMITTED` and `DAY_OFF_HAS_ORDERS` come back in the florist's language; no price or surcharge. The admin calendar (`/admin/countries/[iso2]/calendar`, entry card on the country page) shows the month grid and list with kind, occasion, surcharge, order-by in the country's zone, cap, florist sum, held, remaining and state, the chosen date's florist breakdown, the row editor, retire and "Suggest peak days for {year}"; read only without `calendar.edit`; demo country and flag off keep capacity blank and stay editable. Added commands: `clearFloristDayCapacity`, `removeFloristDayOff`, `setFloristDefaultCapacity` (a florist's write runs in the system context after the membership check, because RLS gives partners SELECT only on `fulfillment_partner`), `retireCalendarDay`. Tests: unit 21 (`tests/unit/florist-days.test.tsx`), integration 7 (`tests/integration/florist-days.test.ts`, scratch PG16), existing `calendar-capacity-commands` 5 still green. Local runs: one clean-env `next build` in the build slot (load average 5.5) because the change adds two routes and a client island; it caught a ui-barrel import in the island, fixed. No migration. Browser tests owed (carry-forwards).

[PR 620](https://github.com/itsahmeds/flowers-overseas/pull/620) (2026-12-02): the admin florist Capacity tab (spec 024 §5.3 last row) after `admin-florist-capacity-*`: the florist's 60 days with booked of capacity, the Peak chip and occasion, "Set by florist/admin" (days off included, from the audit log), the usual number and its weekdays, editors only with `capacity.edit` (one banner otherwise), the day-off question with a reason on a date with orders and the orders to reroute after it, an audit note under every editor, empty, demo-country and error states. Writes through `runDayForm` (spec 024 commands; `delivery:{iso2}` purged as before). Also fixes main's red `design-docs` prose scan (`vendor/days/page.tsx`). Tests: unit 16, integration 7 (scratch PG16), existing florist-days unit 21 + integration 12 green. One clean-env build in the build slot (new route and changed client island).
