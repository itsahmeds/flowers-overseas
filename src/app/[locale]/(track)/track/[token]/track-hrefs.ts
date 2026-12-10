/**
 * @purpose Tracking page's own hrefs
 * @spec 018
 *
 * The hrefs the tracking page links to under its own path (spec 018 §5.3, AC-3, AC-6, AC-11;
 * TASK-609): the calendar file and the delivery photo; and `tokenPath`, the one way a signed-link
 * page builds its own path, shared with the plan page and its cancel action (spec 049 §2,
 * AC-17; TASK-612).
 *
 * The token is base64url with a dot (mixed case, `_`, `.`), not a slug, so it is appended after
 * `localePath`'s `/{locale}/{root}` rather than passed as one of its leaf segments, which must be
 * lowercase slugs and throw otherwise (that throw was the pages' 500, QA-8 and QA-8b). The pages
 * reach here only after the token resolved; it is still encoded.
 */
import type { LocaleCode } from "@/config/locales";
import { localePath } from "@/modules/i18n";

/** `/{locale}/{root}/{token}`, the path of a signed-link page. */
export function tokenPath(
  locale: LocaleCode,
  root: "track" | "plan",
  token: string,
): string {
  return `${localePath(locale, "home", root)}/${encodeURIComponent(token)}`;
}

export interface TrackHrefs {
  readonly calendarHref: string;
  readonly photoHref: string;
}

export function trackHrefs(locale: LocaleCode, token: string): TrackHrefs {
  const base = tokenPath(locale, "track", token);
  return { calendarHref: `${base}/calendar.ics`, photoHref: `${base}/photo` };
}
