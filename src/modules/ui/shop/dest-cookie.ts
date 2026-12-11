/**
 * @purpose The `fo_dest` cookie pattern, alone, so the motions can test for it without loading the remembered country
 * @spec 004
 *
 * The motions (`../motion/MotionIsland.tsx`, the after-paint chunk every page loads) import
 * `./remembered-country.ts` only while this pattern matches `document.cookie` (TASK-649): a
 * cookieless load, Lighthouse's included, then fetches none of the fill. The pattern lives here
 * rather than in `./remembered-country.ts` because a static import of that module, for one regular
 * expression, would put the whole fill back into the after-paint chunk. `./remembered-country.ts`
 * re-exports it, and `tests/unit/remembered-country.test.ts` pins both to `src/config/cookies.ts`.
 */

/** `fo_dest` as the chooser writes it (a lowercase ISO code), anywhere in `document.cookie`. */
export const DEST_COOKIE = /(?:^|;\s*)fo_dest=([a-z]{2})(?:;|$)/;
