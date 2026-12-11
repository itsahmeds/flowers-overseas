/**
 * @purpose One lazy chunk for the two islands every page loads after the paint
 * @spec 004
 *
 * TASK-566: the motions (`MotionLoader`) and the country listings' sort select (`SortLoader`) both
 * load after the LCP paint, through `<AfterPaint on="paint">`. As two chunks they cost up to two
 * requests, and over the HTTP/1.1 measurement origin each request repeats a ~382 B response head
 * that Lighthouse counts as script transfer. Both loaders `import()` this module, so the islands
 * arrive in one chunk and one request; the sort's ~430 B Brotli rides on pages without a listing,
 * which is cheaper than its own request on the pages with one. It is each island's `chunk` in
 * `deferredSet.ts`; nothing imports it statically.
 *
 * The header's search suggestions rode here too until TASK-649: ~1.7 KB Brotli on every page load
 * for an island nobody needs before typing. They load at the field's first interaction now, in a
 * chunk of their own (`../search/SearchSuggestLoader.tsx`).
 */
export { MotionIsland } from "../motion/MotionIsland.tsx";
export { SortIsland } from "../shop/SortIsland.tsx";
