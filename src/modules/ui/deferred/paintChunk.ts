/**
 * @purpose One lazy chunk for the two islands every page loads after the paint
 * @spec 004
 *
 * TASK-566: the motions (`MotionLoader`), the header's search suggestions (`SearchSuggestLoader`)
 * and the country listings' sort select (`SortLoader`) all load after the LCP paint, through
 * `<AfterPaint on="paint">`. As three chunks they cost up to three requests, and over the HTTP/1.1
 * measurement origin each request repeats a ~382 B response head that Lighthouse counts as script
 * transfer. All three loaders `import()` this module, so the islands arrive in one chunk and one
 * request; the sort's ~430 B Brotli rides on pages without a listing, which is cheaper than its
 * own request on the pages with one. It is each island's `chunk` in `deferredSet.ts`; nothing
 * imports it statically.
 */
export { MotionIsland } from "../motion/MotionIsland.tsx";
export { SearchSuggest } from "../search/SearchSuggest.tsx";
export { SortIsland } from "../shop/SortIsland.tsx";
