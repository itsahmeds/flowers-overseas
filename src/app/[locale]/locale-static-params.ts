/**
 * @purpose `generateStaticParams` for a route only some locales own: none, not every one, when none does
 * @spec 041
 *
 * Next 16.4.6 composes a route's static params segment by segment: the `[locale]` layout's list
 * first, then each deeper segment's `generateStaticParams`, called once per parent entry and merged
 * over it (`generateRouteStaticParams` in `next/dist/build/static-paths/app.js`). An answer of `[]`
 * does not mean "no path": Next keeps the parent entry, so a route no locale owns was prerendered
 * in **every** locale, each one a 404 served as `<html id="__next_error__">` with no `lang` and an
 * empty body (TASK-617, sweep finding CF-3: `/en/kwiaty-dla-firm`, `/pl/blumen-fuer-firmen/gesendet`).
 *
 * An entry whose locale is the empty string is merged over each parent and then dropped as a path
 * with a missing parameter, so it is the one answer that prerenders nothing. Such a path is then
 * refused at the routing layer by the `[locale]` layout's `dynamicParams = false` and answered by
 * the root 404 document. `tests/unit/locale-static-params.test.ts` runs Next's own composition
 * over every route that uses this.
 */
export function localeStaticParams(
  owned: readonly { locale: string }[],
): { locale: string }[] {
  return owned.length === 0 ? [{ locale: "" }] : [...owned];
}
