# TASK-579 — A large discount or store credit on a currency-converted order is refused at Pay: check the 10% FX band before reductions, not on the reduced total

Row: `TASKS.md` → TASK-579. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-579`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### MONEY-1: A large discount on a currency-converted order blocks placement ("unable")
- Severity: P1
- Persona: buyer
- Where: `src/modules/orders/service/place.ts:100-110` (`withinFxTolerance`), `:322-338` (the refine); `src/modules/checkout/place.ts:419-485` (buyer and base totals after reductions); `src/modules/checkout/place.ts:938-946` (error turned into `refused: unable`)
- Owning spec and AC: specs/047 (discount on the order, VAT on paid amounts) with spec 002/TASK-202's FX band; spec 050 reductions hit the same path
- What happens: the order schema requires the buyer total to be within 10 % of `baseTotalMinor × fxRatePpm / 10^6`. The gap between those two is the 2.5 % FX buffer plus the upward charm rounding of every line, which is a fixed amount that does not shrink when a discount is taken. Checkout subtracts the discount from both totals, so the gap stays the same while the 10 % allowance halves under a 50 % code. Example on ADR-0002's own corridor: a London buyer (GBP) sends the 149 zł essential bouquet with the balloon and chocolates to Poland and applies a valid 50 % code. Step 4 shows £20.35. On "Pay", `placePurchase` refuses the order input, the savepoint rolls back and the buyer sees `checkout.error.unable`. Removing the code is the only way through. A store-credit or friend-offer reduction big enough (credit share up to `maxCreditShareBp`) fails the same way, and a PLN-display order to a EUR country (10 zł rounding steps) fails at smaller discounts.
- Proof: scratch test calling the real `convert`, `roundToStyle`, `discountAmount`, `allocateDiscount`, `toBaseMinor` and `PlaceOrderInputSchema` (rate PLN->GBP 198 574 ppm from `fx.data.ts`):
  ```
  essential 149 zl, 50% code                  ok:true
  essential + balloon + chocolates, no code   ok:true
  essential + balloon + chocolates, 30% code  ok:true
  essential + balloon + chocolates, 50% code  ok:false  "fxRatePpm: one currency: base total = buyer total and no rate; two: the rate reproduces the buyer total from the base total"
  ```
  (gross 3090 + 390 + 590 = 4070 GBP minor, code 2035, buyer total 2035; base side converts back to about 1830, a gap of about 205 > 10 % of 2035.)
- Fix: check the FX band on the totals before reductions (the lines' gross against the base total plus the base amount of the reductions), or state the band as an absolute allowance (buffer plus one rounding step per line) rather than 10 % of the reduced remainder.
- Confidence: high

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: `src/modules/orders/service/place.ts`, `src/modules/checkout/place.ts`, their unit/integration tests, `docs/tasks/TASK-579.md`, the TASK-579 row.

## Read

- `specs/NNN-*.md` — read `## 0. Index` first, then only the sections the ACs name
- `docs/codebase-map.md` — the index of where everything lives; then only the area file the task touches
- (the two or three files the deliverable actually touches)

## Carry-forwards

One dated bullet per `/review`, newest last.

- **Left open by the implementer (2026-12-10):** a reduction above about 94 % of the order (store credit at an admin-set `max_credit_share_bp` of 10 000, or a large friend offer on a small basket) makes checkout's base total negative: `src/modules/checkout/place.ts` takes `toBaseMinor(share)` (no buffer, no rounding) off the base gross, which is smaller than the buyer gross by the buffer and the rounding. `baseTotalMinor: Positive` then refuses the order (`checkout.error.unable`). Proof: GBP from PLN, 149 zl bouquet + balloon + chocolates (40.70 GBP), credit at 10 000 bp leaves 0.30 GBP; base 19 200 - toBaseMinor(4 040, 198 574) = 19 200 - 20 345 < 0. The default share (5 000 bp) with a 50 % code reaches 75 %, so it needs an admin-raised share or a friend offer near the basket's price. What the base total should be then (floor at 1, at the buyer total in base, or a share-based base reduction) is a spec 047/050 decision, so it needs its own row.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

_None recorded._

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-10: finding re-proved on main (6 new unit cases red); band now 10 % of the lines' prices before reductions; 121/121 in `tests/unit/order-engine.test.ts`; cheap gates green. Next: PR ready.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

MONEY-1 is real on main and fixed. `withinFxTolerance` in `src/modules/orders/service/place.ts` keeps the same difference (`baseTotalMinor x fxRatePpm` against `buyerTotalMinor x 10^6`) but measures it against 10 % of the buyer total plus the order's discount and referral reductions, i.e. the lines' prices before reductions. This is the band on the gross totals with the base reductions taken at the rate, which is how checkout computes them, so checkout (`src/modules/checkout/place.ts`) needed no change. Tests: 12 unit cases in `tests/unit/order-engine.test.ts` (describe "TASK-579"), four built from the real `convert`, `roundToStyle`, `discountAmount`, `creditApplicable`, `allocateDiscount` and `toBaseMinor` (the finding's 50 % code, 30 % code + credit, default-max credit, PLN display to a EUR country at 40 %), plus band edges on a half-off order, a one-minor-unit order and a same-currency order; 6 were red before the fix. No integration run (no checkout change; no build, per the work order). Carry-forward: negative base total when reductions exceed about 94 % (see Carry-forwards).
