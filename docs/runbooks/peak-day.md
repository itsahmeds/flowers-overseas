# Runbook: peak days (Valentine's Day, Women's Day, Mother's Days, All Saints, Christmas)

| Field | Value |
|---|---|
| Severity | P2 |
| Detect | The calendar; the A3 peak readiness digest 14 and 3 days before; the A2 capacity emails at 80 % and 100 % |
| Owner | founder (on-call) |
| Spec | `specs/024-peak-capacity-surcharges.md` (§2, §5.2, §11, §12); `plan/06` §7 |
| Last tested | not yet (fill at the Phase 1 gate) |

Everything on a peak day is data: a **calendar day** row per country and date (`peak` or
`closed`, with an optional surcharge, earlier order-by and order cap), a **florist capacity** per
date on top of the florist's daily default, and a florist's **days off**. No code changes, no
deploy. The admin calendar and the florist's "Your days" screen are spec 024's TASK-498; until they
ship, the same rows are written by the seed (`seed/data/calendar-days.json`) and by the florist's
admin page (`/admin/partners/{code}`, daily capacity).

## Symptoms

- A peak date is coming (the table in `plan/06` §7).
- An **A3 "Peak readiness"** email arrived: a live country's peak date is exactly 14 or 3 days away.
- An **A2 "… % of capacity booked"** email arrived: a live country's date reached 80 % or 100 % of
  what its florists can make.

## Immediate actions (first 15 minutes)

### Setting up a peak (by 1 Feb for Valentine's, a month ahead for the others)

1. In the country's calendar, "Suggest peak days for {year}" proposes the occasions marked `peak`
   for that country (`occasion_country.peak`). Accept the ones that apply; add others by hand (for
   Poland, 30 and 31 Oct before All Saints).
2. For each peak date set, in the country's currency:
   - the **surcharge** (one per date; it replaces the Sunday surcharge, never adds to it);
   - the **order-by**: days before and a local time (Valentine's: 2 days before, 18:00), read on the
     destination's clock, DST included;
   - an **order cap** only if you want fewer orders than the florists' total (none by default).
3. Ask each florist to set its capacity for the date. A florist that sets nothing gets its daily
   default on a regular delivery weekday and **0** on a Sunday opened only for the peak.
4. Check the date in the calendar: capacity is the florists' sum, capped by the order cap.

### What the alerts mean

| Email | When | What to do |
|---|---|---|
| A3 Peak readiness, 14 days | A live country's peak date is 14 days away | Read each florist line: "set for this date" means the florist confirmed a number; "from the daily default" means it did not. Chase every florist without a number. |
| A3 with "No florist has set its own capacity" | Nobody confirmed | Phone the florists today; a peak run on defaults is a guess. |
| A3 with "its capacity is 0" | Nothing can be booked for the date | The date shows "We do not deliver on this day". Set florist capacity, or close the date on purpose. |
| A3 Peak readiness, 3 days | Last check | Compare the capacity with what you expect to sell; set or lower the cap now. |
| <a id="capacity-threshold"></a><a id="capacity-threshold-80"></a>A2 at 80 % (`capacity.threshold_80`) | Orders taking a slot reached 80 % of capacity | Decide now: raise a florist's capacity (ask first), or let the date fill. |
| <a id="capacity-threshold-100"></a>A2 at 100 % (`capacity.threshold_100`) | The date is full; buyers see "Fully booked" | Nothing is charged for a full date: placement refuses it before payment. Raise capacity only if a florist confirms it can make more. |

Each A2 is sent once per country, date and threshold; a date that empties and fills again does not
send a second one. Each A2 also raises its alert, `capacity.threshold_80` or `capacity.threshold_100`
(P3), once: one row in `/admin/alerts` per country and date, and one Sentry event of that name.
P3 means no push and no second email; resolve the row by hand once the date is handled.

## Diagnosis

- **Numbers in an email** are read when the email leaves: held is the count of `live` orders for
  the date in a status that takes a slot; capacity is the florists' sum capped by the order cap.
- **A date shows "Fully booked" after an order was cancelled**: `capacity.watch` runs every minute
  and purges the country's cached pages within a minute of a release (an abandoned unpaid order,
  a failed payment, a cancellation with its full refund). Pages also refresh themselves within
  five minutes. Check the worker is running (`/api/internal/db-health`, `pending_jobs`).
- **The order-by line is still shown after the time passed**: `delivery.cutoff_purge` purges each
  live country's pages at local midnight, at the daily cutoff and at each peak order-by. Check the
  worker as above.
- **Logs** carry the country, the date and counts only: `capacity.date_full`,
  `capacity.date_reopened`, `capacity.date_no_florists`, `capacity.threshold_crossed`,
  `capacity.alert_not_sent` (email held: `notifications.email` off), `peak.readiness_sent`,
  `peak.readiness_not_sent`, `delivery.cutoff_purged`.

## Fix / recovery

### Raising capacity mid-day

1. Phone the florist and get a number it can make.
2. Set the florist's capacity for the date (florist screen, or admin on its behalf). It cannot go
   below the orders it already accepted.
3. The date reopens on the site at once (a capacity edit within 21 days purges the pages itself),
   and the watch records the new state within a minute.

### Closing a date

Add a `closed` calendar row for the date (not needed for public holidays, which are already
closed). Orders already placed for the date stay and are delivered; nothing new can be ordered.

### Rerouting after an admin day off

A day off added for a florist does not move the orders it already has.

1. Find each of its orders for the date in `/admin/orders` and open it.
2. Use "Reroute" on each: routing offers it to the next florist with room that day.
3. An order nobody can take raises `routing.no_partner`: see [alerts](alerts.md).

### The 1 Feb checklist (Valentine's)

- [ ] Valentine's row set for every live country: surcharge, order-by (2 days before, 18:00), cap
      decided.
- [ ] Women's Day (PL, 8 Mar) and the Mother's Days set while you are there.
- [ ] Every florist asked for its 14 Feb capacity; the 31 Jan A3 shows a number per florist.
- [ ] A second florist per city where you can get one.
- [ ] Florists' days off between 10 and 16 Feb entered.
- [ ] Checkout load-tested at 10× (k6).
- [ ] The florist phone list is current.

## Communication

- Buyers see only facts: the fee on the date before they choose it, "Order by {date}, {time}
  {city} time", "Fully booked". No countdown, no "only N left", no florist wording.
- Diaspora groups: an "order by" post 3 days before, with the order-by time of each country.

## Post-incident

Write a 5-line note in `docs/releases/incidents.md` (what, impact, cause, fix, prevention). After
the peak: florist debrief, rating updates, and next year's rows suggested while the numbers are
fresh. Open a spec if code must change.
