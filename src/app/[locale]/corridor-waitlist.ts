/**
 * The guide's waiting-list slot, composed where the corridor route already meets the catalogue
 * and the info pages (spec 051 §2.4, AC-16; TASK-663): `src/modules/geo` may read neither, so the
 * route asks here and hands the answer to `corridorView()` as `CorridorWaitlistSlot`.
 *
 * Present where, and only where, two facts hold, so the page and the route cannot disagree:
 *
 *  1. the waitlist route would accept the post for this country: `notLiveTarget()` with an empty
 *     `next`, the route's own decision, so a shop-set destination (the seven priced ones) never
 *     shows the block and a forged post for one is refused the same way;
 *  2. the locale's privacy notice exists (`infoPageExists("privacy", locale)`), so the consent
 *     sentence always has its link.
 *
 * Nothing here reads a cookie, a header or the clock: the cached guide is the same for everyone.
 */
import type { CountryIso2 } from "@/config/countries";
import type { LocaleCode } from "@/config/locales";
import { notLiveTarget, waitlistJoinPath } from "@/modules/catalog";
import { infoPageExists, infoPagePath } from "@/modules/content";
import type { CorridorWaitlistSlot } from "@/modules/geo";

/** The slot for `iso2`'s guide in `locale`, or `undefined`: no block and no jump link. */
export async function corridorWaitlist(
  locale: LocaleCode,
  iso2: CountryIso2,
): Promise<CorridorWaitlistSlot | undefined> {
  if (!infoPageExists("privacy", locale)) return undefined;
  const target = await notLiveTarget(locale, [], iso2.toLowerCase());
  if (target === null) return undefined;
  return {
    action: waitlistJoinPath(target.next),
    privacyHref: infoPagePath("privacy", locale),
  };
}
