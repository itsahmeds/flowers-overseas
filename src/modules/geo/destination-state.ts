/**
 * The state word a list prints for a destination (spec 051 §13 A-orchestrator-2026-12-11a item 1,
 * AC-1's state half; TASK-658).
 *
 * Three answers, one function, every surface:
 *
 *  - `destinations.state.deliveringNow` ("Delivering now") only where delivery dates are open
 *    (`deliveryDatesOpen()`: a signed florist behind it). Not `status === "live"`: that is the
 *    registry label, true for Poland while no florist is signed (PR 174, the live crawl,
 *    2026-10-04);
 *  - `destinations.state.waitingList` ("Waiting list open") for a destination that is not `live`
 *    and has **no pricing record**: a guide-only destination, where no florist is recruited and
 *    no shop exists, so a timing promise would be one we cannot back;
 *  - `destinations.state.guideNotDelivering` ("Ordering opens soon", the founder's D2 wording) for
 *    every other destination: the priced demo destinations.
 *
 * It lives here rather than in `src/config/countries.ts` because it reads the pricing records, and
 * `src/config/catalogue/prices.data.ts` cross-checks the registry at its own load: the registry
 * importing the prices would be an import cycle that throws on first load.
 */
import { hasDestinationPricing } from "../../config/catalogue/prices.data.ts";
import {
  type CountryConfig,
  deliveryDatesOpen,
} from "../../config/countries.ts";

/** The three state keys, written out for `pnpm i18n:check`'s usage scan. */
export const DESTINATION_STATE_KEYS = {
  deliveringNow: "destinations.state.deliveringNow",
  waitingList: "destinations.state.waitingList",
  guideNotDelivering: "destinations.state.guideNotDelivering",
} as const;

/** See the header. */
export function destinationStateKey(
  country: Pick<CountryConfig, "iso2" | "status">,
): string {
  if (deliveryDatesOpen(country.iso2)) {
    return DESTINATION_STATE_KEYS.deliveringNow;
  }
  if (country.status !== "live" && !hasDestinationPricing(country.iso2)) {
    return DESTINATION_STATE_KEYS.waitingList;
  }
  return DESTINATION_STATE_KEYS.guideNotDelivering;
}
