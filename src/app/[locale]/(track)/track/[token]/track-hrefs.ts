/**
 * @purpose Tracking page's own hrefs
 * @spec 018
 *
 * The hrefs the tracking page links to under its own path (spec 018 §5.3, AC-3, AC-6, AC-11;
 * TASK-609): the calendar file and the delivery photo.
 *
 * The token is base64url with a dot (mixed case, `_`, `.`), not a slug, so it is appended after
 * `localePath`'s `/{locale}/track` rather than passed as one of its leaf segments, which must be
 * lowercase slugs and throw otherwise (that throw was the page's 500, QA-8). The page reaches
 * here only after `orderForToken` has accepted the token's alphabet; it is still encoded.
 */
import type { LocaleCode } from "@/config/locales";
import { localePath } from "@/modules/i18n";

export interface TrackHrefs {
  readonly calendarHref: string;
  readonly photoHref: string;
}

export function trackHrefs(locale: LocaleCode, token: string): TrackHrefs {
  const base = `${localePath(locale, "home", "track")}/${encodeURIComponent(token)}`;
  return { calendarHref: `${base}/calendar.ics`, photoHref: `${base}/photo` };
}
