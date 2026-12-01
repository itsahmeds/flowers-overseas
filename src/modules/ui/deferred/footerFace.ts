/**
 * The footer sign-off's face waits for hydration (spec 004 AC-24's margin, §14 A21 clause 3;
 * TASK-429).
 *
 * The sign-off ("With love, from wherever you are.") is the only Fraunces 300 italic on most
 * pages, and it sits at the foot of the document. A browser requests a face when layout first
 * shapes text in it, wherever that text is, so the 17.8 KB italic file was fetched beside the
 * stylesheet and the hero on every page, and Lighthouse's simulation counted it in the LCP graph
 * (TASK-429 `## Result`: on `/en/help` it was the last request to finish). The documents of
 * `src/app/[locale]/layout.tsx` therefore start with this attribute; while it is present, and
 * only when scripting is on, `src/app/globals.css` draws the sign-off from the metric-matched
 * fallback faces declared there (no request), and `FooterFaceRelease` removes it once React has
 * hydrated, after the first paint. Then the sign-off takes Fraunces 300 italic as before.
 *
 * A heading that carries the italic phrase above the fold still requests the file at first
 * layout: only the sign-off waits. Without scripting (`@media (scripting: none)`) the rule does
 * not apply at all, so the sign-off is drawn in Fraunces from the start.
 */
export const FOOTER_FACE_ATTRIBUTE = "data-fo-footer-face";

/** The value the server renders; `FooterFaceRelease` removes the attribute. */
export const FOOTER_FACE_DEFERRED = "deferred";

/** Spread on `<html>` by the localised layout. */
export function footerFaceDocumentAttributes(): Readonly<
  Record<typeof FOOTER_FACE_ATTRIBUTE, typeof FOOTER_FACE_DEFERRED>
> {
  return { [FOOTER_FACE_ATTRIBUTE]: FOOTER_FACE_DEFERRED };
}
