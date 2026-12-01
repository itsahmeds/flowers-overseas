/**
 * The surcharge a destination's "from" figures must include (spec 024 §2 "Peak surcharges and
 * price", §5.2, §8, AC-10; TASK-497): `geo`'s `unavoidableSurcharge()` over the dates the
 * product page would offer now, each with spec 005's one date surcharge.
 *
 * Only a `live` destination offers a date; in any other state no date is selectable and the
 * figure stays the base price. One read per destination and instant: a listing asks for every
 * card at the same `now`, so the answer is kept for that instant (a bounded memo, the newest kept).
 */
import type { CountryIso2 } from "@/config/countries";
import {
  DELIVERY_WINDOW_DAYS,
  type UnavoidableSurcharge,
  deliveryFacts,
  deliveryWindow,
  pickerState,
  unavoidableSurcharge,
} from "@/modules/geo";

import { dateSurcharges } from "./resolve";

const MEMO_SIZE = 32;
const memo = new Map<string, Promise<UnavoidableSurcharge | null>>();

async function compute(
  countryIso: CountryIso2,
  now: Date,
): Promise<UnavoidableSurcharge | null> {
  if (pickerState(countryIso) !== "live") return null;
  const facts = await deliveryFacts({
    countryIso,
    at: now,
    days: DELIVERY_WINDOW_DAYS,
    mode: "live",
  });
  const window = deliveryWindow({
    countryIso,
    from: now,
    calendarDays: facts.calendarDays,
    capacity: facts.capacity,
  });
  const first = window.dates[0];
  const last = window.dates[window.dates.length - 1];
  if (first === undefined || last === undefined) return null;
  const fees = new Map(
    (await dateSurcharges(countryIso, { from: first.date, to: last.date })).map(
      (fee) =>
        [
          fee.date,
          { amountMinor: fee.amountMinor, currency: fee.currency },
        ] as const,
    ),
  );
  return unavoidableSurcharge(
    window.dates.map((day) => ({
      date: day.date,
      selectable: day.selectable,
      surcharge: fees.get(day.date),
    })),
  );
}

/** The destination's unavoidable surcharge at `now`, or `null` when a date avoids every fee. */
export function unavoidableSurchargeAt(
  countryIso: CountryIso2,
  now: Date,
): Promise<UnavoidableSurcharge | null> {
  const key = `${countryIso}|${String(now.getTime())}`;
  const known = memo.get(key);
  if (known !== undefined) return known;
  const answer = compute(countryIso, now);
  memo.set(key, answer);
  answer.catch(() => memo.delete(key));
  if (memo.size > MEMO_SIZE) {
    const oldest = memo.keys().next().value;
    if (oldest !== undefined) memo.delete(oldest);
  }
  return answer;
}
