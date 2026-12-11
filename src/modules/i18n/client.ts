/**
 * @purpose Client-safe entry to i18n: `formatMoney` for a `"use client"` file, with no zod and no locale registry (TASK-503, TASK-522)
 * @spec 003
 *
 * The second public entry of the i18n module, next to `index.ts`, and the only one a
 * `"use client"` file may use. The barrel also carries the review ledger (`review-ledger.ts`
 * loads `./db/ledger.ts`, which reaches `src/lib/db.ts`, `server-only` and Node built-ins) and
 * Server Components; a bundler follows a dynamic `import()` as well as a static one, so a client
 * island that imports `formatMoney` from the barrel drags all of that into the browser graph and
 * `next build` fails (TASK-503).
 *
 * TASK-503's first version re-exported `format.ts`, which imports zod and the locale registry
 * (`src/config/locales.ts`), so the two admin islands that format money shipped both
 * (`tests/unit/client-message-graph.test.ts`). This version reaches only import-free files: the
 * one money formatter (`money-format.ts`, which `format.ts` delegates to as well) and two mirrors,
 * `src/config/locales-client.data.ts` (the formatting tag) and
 * `src/config/currencies-client.data.ts` (the exponent). `tests/unit/i18n-client-money.test.ts`
 * holds the mirrors to their sources and this `formatMoney` to the barrel's, string for string.
 * `eslint/modules.js` lets another module import `client.ts` as it lets it import `index.ts`.
 *
 * **Re-exports only** (TASK-649). The delivery countdown imports `formatDuration` from here into
 * the after-paint chunk every page fetches, and while `formatMoney` lived in this file it rode
 * along with the money formatter and the currency table (~0.65 KB Brotli) on pages that format no
 * money in the browser. With each function in its own file and this one a pure barrel, Turbopack
 * follows a named import to the file that defines it (`turbopackInferModuleSideEffects`), so a
 * caller loads what it names. Add a function to its own file and re-export it here.
 */
export { type ClientMoney, formatMoney } from "./client-money.ts";
export { formatDuration } from "./client-duration.ts";
export { isoDayIn } from "./time-format.ts";

export type { FormatMoneyOptions } from "./money-format.ts";
