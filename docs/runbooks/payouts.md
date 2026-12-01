# Runbook: florist payout alerts

| Field | Value |
|---|---|
| Severity | P2 (`payouts.line_missing`) |
| Detect | `payouts.watch` (hourly, spec 030a §5.2) through `raiseAlert`, with the F3 founder email |
| Owner | founder |
| Spec | 030a §11, 025 (TASK-490 anchors) |
| Last tested | none yet (fill at the Phase 1 gate) |

## Symptom

- <a id="payouts-line-missing"></a>**`payouts.line_missing`** (P2): a live order has had its delivery
  photo for longer than the watch's limit and still has no payout line, so its florist would not be
  paid for it. Raised once per order.

## Check

1. The order in admin: its Money panel and whether a payout line exists.
2. The florist's Money tab (`finance.md`): is the order listed?
3. The `payouts.accrue` flag in `/admin/flags`: while it is off, accrual waits (nothing is dropped).

## Fix

1. Accrual off: turn `payouts.accrue` on; the next run writes the line.
2. Accrual on and still no line: open a task with the order id; do not write a payout line by hand in
   the database. Add an adjustment from the payout page if the florist must be paid before the fix.

## Contact

The florist, from the admin partner page, only if their payout will be late.

## After

Write the five-line incident note in `docs/releases/incidents.md` if a payout was late, and resolve the
alert in `/admin/alerts`.
