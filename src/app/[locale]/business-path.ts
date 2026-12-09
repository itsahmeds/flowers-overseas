/**
 * @purpose Whether a locale segment is the business page's: read by its route and by `[segment]`
 * @spec 048
 *
 * Its own file, apart from `./business-route.tsx`, because that one imports the business page and
 * its form: `[segment]` imports this to leave the business segment out of its static params
 * (TASK-566), and must not reach the form's client module while doing so.
 */
import { infoPageExists, infoPagePath } from "@/modules/content";

/** Whether `/{locale}/{segment}` is the business page's path in `locale`. */
export function ownsBusinessPath(locale: string, segment: string): boolean {
  return (
    infoPageExists("business", locale) &&
    infoPagePath("business", locale) === `/${locale}/${segment}`
  );
}
