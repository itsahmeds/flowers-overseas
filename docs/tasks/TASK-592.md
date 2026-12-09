# TASK-592 — Admin role checks: product Margin tab and its data only with finance.view, florist Capacity tab behind its permission, home counters link only to pages the viewer can open

Row: `TASKS.md` → TASK-592. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-592`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### ADM-1: Product editor's Margin tab shows florist payouts and margin to ops, content and finance
- Severity: P1
- Persona: staff, owner
- Where: `src/app/admin/(signed-in)/catalogue/products/[sku]/page.tsx:1238` (`requireAdminPage()` with no permission), `:1079-1205` (`MarginTab`, rendered for any role); `src/modules/admin/catalogue.ts:1554-1594` (`marginTab` reads `payoutsFor`); entry links from ops pages at `src/app/admin/(signed-in)/supply/page.tsx:238` and `src/app/admin/(signed-in)/partners/[code]/prices/page.tsx:76`
- Owning spec and AC: specs/030b §2 (line 38: "Every money figure ... florist prices and costs, ... margin ... needs `finance.view`. Ops see the relationship record and no money"), §13 Q1 (money is admin only); specs/012b §2.6 (the Margin tab)
- What happens: an `ops` user opens Supply (allowed for ops), clicks a bouquet (`?tab=madeBy`), then clicks the Margin tab. They see each size's lowest and highest florist payout, our margin, the payout share and the suggested price. `content` and `finance` can do the same by URL. The Made by tab, Supply and the order Money panel all hide these same figures without `finance.view`.
- Proof: `const session = await requireAdminPage();` then `tab === "margin"` falls through to `<MarginTab view={view} actor={actor} .../>` with no `can(session.roles, "finance.view")` check. The cells render `amount(m.lowestPayoutMinor)`, `amount(m.highestPayoutMinor)`, `amount(m.marginMinor)` and `formatPercentBp(m.payoutShareBp, "en")`.
- Fix: hide the Margin tab, and return nothing from `marginTab`, unless the user has `finance.view` (or `price.edit` if the founder wants finance to keep it). Do it the same way as the Made by tab.
- Confidence: high that the figures are shown. Medium that it breaks the spec, because 012b drew the tab before 030b's admin-only money rule.

#### ADM-6: Florist Capacity tab skips the permission check, so content users can open it by URL
- Severity: P2
- Persona: staff
- Where: `src/app/admin/(signed-in)/partners/[code]/capacity/page.tsx:158`; `src/app/admin/(signed-in)/partners/[code]/tabs.tsx:47-48,110`; compare `src/app/admin/(signed-in)/partners/[code]/page.tsx:577-580`
- Owning spec and AC: specs/024 §5.3 ("whoever opens the florist page opens the tab"); specs/012 AC-4
- What happens: the florist page needs `partner.edit` or `partner.payout`. The Capacity page calls only `requireAdminPage()`. A `content` user who opens `/admin/partners/{code}/capacity` sees the florist's legal name and city, 60 days of bookings against capacity, and who set each day off.
- Proof: `const session = await requireAdminPage(); const canEdit = can(session.roles, "capacity.edit");` with no `forbidden()` branch.
- Fix: add the Profile tab's `if (!can(..., "partner.edit") && !can(..., "partner.payout")) forbidden();`
- Confidence: high

#### ADM-11: Admin home counters link to pages the viewer's role cannot open
- Severity: P2
- Persona: staff (content, finance, ops)
- Where: `src/app/admin/(signed-in)/page.tsx:38-44,96-128`; compare `src/modules/admin/nav.ts:239-245` (`adminNavFor`)
- Owning spec and AC: specs/012 §2.6
- What happens: counter links are filtered only by whether the page is built, not by role.
  - A `content` user gets an Orders link but lacks `orders.view`, so it opens a 403.
  - A `finance` user gets an Applications link but lacks `application.manage`, so it opens a 403.
  - Roles without `orders.view` still see the orders-today count.
- Proof: `return item?.built === true ? item.href : undefined;`
- Fix: take each counter's link from `adminNavFor(session.roles)` and hide counters the role cannot open.
- Confidence: high

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: `src/app/admin/(signed-in)/catalogue/products/[sku]/page.tsx`, `src/modules/admin/catalogue.ts` (marginTab only), the Capacity tab route, the admin home page, their tests, `docs/tasks/TASK-592.md`, the TASK-592 row.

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

- 2026-12-10: all three findings re-proved on main (new test file 14 red); fixes in, 24/24 green; cheap gates 0; draft PR #769.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR #769. All three findings were real on main (re-proved by `tests/unit/admin-role-visibility.test.tsx`: 14 of 24 red before the fix). ADM-1: the product editor lists the Margin tab and opens `?tab=margin` only with `finance.view` (admin), a 403 for ops, finance and content before the product is read; `marginTab` returns `[]` without `finance.view` and opens no transaction. Finance loses the tab too, per 030b §13 Q1 (money is admin only); if the founder wants finance to keep it, the check becomes `price.edit`. ADM-6: the Capacity tab answers 403 unless `partner.edit` or `partner.payout`, before reading the florist. ADM-11: the home counters for orders, applications, partners and publish take their link from `adminNavFor(roles)` and are not shown without one. Tests: 1 new unit file, 24 cases (page guards, tab list, data function, exact counter list per role); 1 comment line updated in `admin-permission-binding.test.ts`. No copy keys, no migration. Not run locally: build, Playwright (Mac on battery; CI's). Carry-forward: `productEditorView` still returns `mappings[].payoutMinor` to every role (rendered only with `catalogue.supplier`); not in this task's scope.
