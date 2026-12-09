/**
 * `pnpm budget:client-js` — the AC-27 measurement (spec 003 §6 "CWV budget impact", T-27;
 * TASK-043).
 *
 * `plan/01` §7 capped an indexable page at 120 KB of *gzipped* JavaScript; spec 004 §13 Q13
 * restates it, on the founder's decision of 2026-09-08 (option (a)), and §14 A1 corrects the
 * number to **≤ 128 KB of Brotli transfer** — 131 072 bytes, against the encoding Vercel
 * actually serves and Lighthouse actually measures (`resource-summary:script:size` is transfer
 * size). The gzip number is still printed beside it, because it is what every older note in
 * this repository quotes and dropping it would make two measurements incomparable; only the
 * Brotli number is compared against the budget. Spec 003 §6 caps the **serialised message
 * payload handed to the client** at 4 KB gzipped, unchanged.
 *
 * Lighthouse measures the script number too, but only against a deployed preview and only as a
 * pass/fail; this script measures it from the build output, per URL, chunk by chunk, so a
 * regression can be attributed to the import that caused it instead of being reported as "script
 * size went up".
 *
 * It also asserts, from the same documents, that **no public route's client bundle contains zod or
 * the browser Sentry SDK** (spec 004 AC-25's precondition, TASK-046). Both were reachable from
 * `src/app/global-error.tsx`, whose client chunk Next attaches to every document; zod alone was
 * ~70 KB Brotli of the budget. Asserted from the build output rather than by inspection, because
 * "nothing imports it" is a claim about a graph nobody can hold in their head.
 *
 * ## What it counts, and why that is the honest number
 *
 * The script set of a URL is **what a browser fetches for that URL**: the prerendered document's
 * own `<script src>` list, the chunks of the client references the document actually mounts, and
 * the lazy chunks those chunks then request on a page load. It took two reviews to get there, and
 * TASK-376 changed where the lazy candidates come from (step 3).
 *
 * `/review 26` fixed the first half. Reading only the document in `.next/server/app/*.html` misses
 * everything `next/dynamic` defers: the suggestion-banner island is rendered on every locale
 * document with `next/dynamic({ ssr: false })`, so the browser fetches its chunk immediately after
 * hydration — 72.5 KB Brotli of it at the time, because that chunk still contained zod — while
 * this script reported the page 72.5 KB lighter than a browser saw it. Those chunks come from
 * `.next/server/app/<entry>/react-loadable-manifest.json`.
 *
 * `/review 36` found what that fix over-counted, and TASK-085 fixed it. Turbopack writes the
 * **same** `next/dynamic` module ids into every route's loadable manifest — it is an app-level
 * list, not a per-route one — so `/` was charged the banner, consent and settings-panel chunk
 * groups although the `/` document of the time (deleted by spec 003 §14 A16) mounted no island and a browser fetches none of them (`/review 36`:
 * 131 672 B charged against 116 429 B fetched; on TASK-085's base commit, 135 357 B charged
 * against 120 116 B fetched — 15 241 B of fiction). The route's manifest is now a *candidate*
 * list, filtered by reachability from what the document really loads:
 *
 *  1. the document's `<script src>` list, verbatim;
 *  2. the chunks of every client reference in the document's own flight payload — the
 *     `I[id,[chunks],"Name"]` rows Next emits for each Client Component it mounted. `/`'s payload
 *     names one application component (the root error boundary); a locale document's names the
 *     island loaders. A chunk named there and absent from the `<script src>` list is fetched
 *     during hydration, so it counts;
 *  3. every candidate lazy chunk whose asset path appears **as a string** inside a chunk already
 *     loaded, transitively. Turbopack writes the path verbatim
 *     (`Promise.all(["static/chunks/2-kq9….js"].map(…))`), so this follows the same edge the
 *     runtime does rather than inferring one. Since TASK-376 the candidates are every chunk such
 *     a loader stub names anywhere in the build, less the on-input chunks of
 *     `ON_INPUT_CHUNK_MARKERS` (`lazyCandidatesFor()`): the loaders use `React.lazy`, which writes
 *     no loadable manifest, because `next/dynamic`'s runtime cost every page ~1.3 KB Brotli.
 *
 * The closure starts from the **mounted** references rather than from every script the document
 * lists, and that is the whole of the fix: `/`'s HTML does list the banner loader's chunk, because
 * Turbopack puts an entry's client modules in the entry's script set, and that chunk does name the
 * island chunks — but a document that never mounts the loader never runs the import.
 *
 * The result is checked against a real browser rather than trusted:
 * `tests/e2e/client-js-budget.spec.ts` records every script response Chromium makes for the five
 * URLs of AC-24's set and asserts the two sets are equal, in both directions.
 *
 *  - **`noModule` bundles are reported but not counted.** Next emits its legacy polyfill bundle
 *    (~38 KB gz) as `<script noModule>`, which no module-supporting browser — and therefore no
 *    Lighthouse run — ever downloads. Counting it would inflate every number by a third and
 *    measure a browser nobody has.
 *  - **Third-party scripts are out of scope.** `vercel.live`'s preview-feedback script is injected
 *    into protected previews by the platform, is absent from production and is not in the build
 *    output at all. It is the reason a Lighthouse number from a preview reads higher than this
 *    one (recorded on TASK-043).
 *
 * Both a gzipped and a Brotli size are printed, and the **Brotli** one is the budget (see above).
 * The two differ by ~15%, which is exactly why the restatement was needed: the same build was
 * "13 KB over" or "6 KB under" depending on which encoding the reader had in mind.
 *
 * ## Exit code
 *
 * Non-zero when any measured URL exceeds the JS budget, any launch locale's message payload
 * exceeds 4 KB, a forbidden module is found in a route's client bundle, or a catalogue value from
 * a namespace no client may read is found in a fetched chunk. The CI `build` job runs it with
 * `continue-on-error: true` on the step; TASK-056 owns the flip to blocking, together with
 * `lighthouse`. It stays informational until then because the framework floor is almost the whole
 * budget: after TASK-085 took the client provider and the catalogue import out, `/` measures
 * 116 778 B Brotli (14 294 B spare) and every locale document 122 360 B (8 712 B spare) against
 * 131 072 B — and 114 KB of that `/` total was react-dom plus the App Router runtime, with no
 * application byte left to remove. TASK-056 owns the flip and the Lighthouse reconciliation (a
 * protected preview also runs `vercel.live`, which is not in this build output).
 *
 * Usage: `node scripts/client-js-budget.ts [--dist .next] [--url /en]…`
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { brotliCompressSync, constants, gzipSync } from "node:zlib";

import { LAUNCH_LOCALE_DATA } from "../src/config/locales.data.ts";
import { launchLocales } from "../src/config/locales.ts";
import { productRoutePathFor } from "../src/lib/product-rewrites.ts";
import { loadMessages, namespacesFor } from "../src/modules/i18n/messages.ts";
import { languageOffer } from "../src/modules/i18n/routing.ts";
import {
  consentPrompt,
  consentSources,
} from "../src/modules/analytics/consent-sources.ts";
import type { EnvSource } from "../src/lib/env.schema.ts";
import { DEFERRED_ISLANDS } from "../src/modules/ui/deferred/deferredSet.ts";

import {
  EM_SUBSET,
  FONT_BUDGETS,
  handFontBytes,
  MAX_PRELOADS,
  pageFontBytes,
  PRELOADED_FILES,
  readManifest,
} from "./fonts/build-fonts.ts";

/**
 * `plan/01` §7 as restated by spec 004 §13 Q13 and **corrected by spec 004 §14 A1**: 128 KB —
 * 131 072 bytes — of **Brotli** script
 * transfer on an indexable page. The same number `lighthouserc.json` asserts as
 * `resource-summary:script:size`, now against the same encoding.
 */
export const CLIENT_JS_BUDGET_BYTES = 128 * 1024;

/**
 * The product page's budget: 131 072 + 2 048 = **133 120 B** Brotli first-load, the island
 * included (spec 004 §14 A-founder-2026-10-18a clause 1, spec 009 §14 A-founder-2026-10-18a,
 * AC-14 as amended, AC-56). It binds **only** a product address — `productRoutePathFor()` of the
 * URL, the same shape the rewrite to the product route matches. Every other measured URL keeps
 * `CLIENT_JS_BUDGET_BYTES`, and growth past this number escalates with the numbers (clause 2).
 */
export const PRODUCT_CLIENT_JS_BUDGET_BYTES = CLIENT_JS_BUDGET_BYTES + 2 * 1024;

/** The Brotli script budget of one measured URL (spec 004 AC-56). */
export function budgetFor(url: string): number {
  return productRoutePathFor(url) === null
    ? CLIENT_JS_BUDGET_BYTES
    : PRODUCT_CLIENT_JS_BUDGET_BYTES;
}

/** Whether `bytes` of Brotli script are within `url`'s budget. */
export function withinBudgetFor(url: string, bytes: number): boolean {
  return bytes <= budgetFor(url);
}

/** Spec 003 §6 / AC-27: the serialised client message payload, gzipped. */
export const MESSAGES_PAYLOAD_BUDGET_BYTES = 4 * 1024;

/**
 * The URLs measured by default: the four launch locale homes (TASK-056 widened the list from
 * spec 003's `/en`, `/de`; `lighthouse` measures the same set, from
 * `tests/fixtures/seo/lighthouse-urls.json`). `/` left the set with spec 003 §14 A16: it is one
 * 308 to `/en` and has no document to measure.
 */
export const DEFAULT_URLS = [
  "/en",
  "/en-gb",
  "/de",
  "/pl",
  // The corridor page, one per locale that has one (spec 007 AC-24; TASK-091). It mounts no
  // island of its own, so the number must equal the locale home's — which is the assertion, not
  // a hope: a client component added to a corridor block would show up here as a regression.
  "/en/send-flowers-to/poland",
  "/en-gb/send-flowers-to/poland",
  // The country shop root, one per indexable locale (spec 008 AC-23; TASK-109). It renders twelve
  // product cards, twenty category tiles and a date table and mounts **no island of its own**, so
  // its number must equal the locale home's too — an add-to-basket button, a sort island or a
  // currency repaint added here would show up as a regression against the committed baseline.
  "/en/poland/flowers",
  "/en-gb/poland/flowers",
  // The country category, one per indexable locale (spec 008 AC-23; TASK-110). Twelve product
  // cards and a twenty-chip sibling row, and still no island: its number must equal the shop
  // root's, so the sort form TASK-114 will add is measured against this line rather than against
  // a hope.
  "/en/poland/flowers/roses",
  "/en-gb/poland/flowers/roses",
  // The two destination-less hubs (spec 008 AC-23; TASK-112). They mount no island either — a
  // destination picker is seven links and a date table is a table — so their number must equal the
  // locale home's, and a client-side currency repaint or a sort island added here would show up as
  // a regression against the committed baseline.
  "/en/flowers/roses",
  "/en-gb/flowers/roses",
  "/en/occasions/mothers-day",
  "/en-gb/occasions/mothers-day",
  // The country occasion, which shares the country category's route file (spec 009 AC-37).
  "/en-gb/poland/occasions/mothers-day",
  // The product page, one per English locale (spec 009 AC-14, T-14 as amended; spec 004 AC-56).
  // Served by its own route file through the product rewrite, so its prerendered document is
  // `en/-product/poland/product/amber-hour.html`; measured against `PRODUCT_CLIENT_JS_BUDGET_BYTES`.
  "/en/poland/product/amber-hour",
  "/en-gb/poland/product/amber-hour",
] as const;

export const DEFAULT_DIST = ".next";

/**
 * How far a public route's script transfer may grow against the committed baseline before this
 * script fails (spec 004 AC-25; TASK-056).
 *
 * The AC words it as "5 KB gz"; the budget itself became Brotli at §14 A1, and a guard measured in
 * one encoding against a budget measured in another is exactly the confusion that correction
 * removed — so the allowance is 5 KB of the **same** Brotli total the budget uses (spec 004 §14
 * A13). It exists because the absolute budget has ~9 KB of headroom on a locale document and no
 * application byte left to remove: without it, a 4 KB import lands green, and the next one has
 * nowhere to go.
 */
export const REGRESSION_ALLOWANCE_BYTES = 5 * 1024;

/** The committed table this script compares against, and rewrites with `--update-baseline`. */
export const BASELINE_FILE = "tests/fixtures/seo/bundle-baseline.json";

export interface ScriptTag {
  /** Path of the asset inside the dist directory, e.g. `static/chunks/abc.js`. */
  readonly asset: string;
  /** `<script noModule>`: served to legacy browsers only, so never fetched by a modern one. */
  readonly noModule: boolean;
  /**
   * How the browser gets it: `document` for a `<script src>` of the prerendered HTML, `lazy` for
   * a chunk fetched during or after hydration — a client reference the document mounts whose
   * chunk the HTML does not list, or a lazy chunk one of those chunks then requests.
   * Both count; the distinction is printed so a growth is attributable.
   */
  readonly kind: "document" | "lazy";
}

/**
 * A Client Component the prerendered document actually mounts, as its own flight payload names it
 * (TASK-085).
 *
 * Next emits one `I[id,[chunks],"Name"]` row per client reference into the `self.__next_f.push(…)`
 * blocks of the HTML. That list is the honest answer to "which islands does *this* URL hydrate",
 * which the per-route `react-loadable-manifest.json` is not: Turbopack writes the same
 * `next/dynamic` ids into every route's copy of it. `/`'s payload names `global-error` and nothing
 * else; a locale document's names the banner loader, the consent loader, the finder and both error
 * boundaries. It is also what proves a removal: after TASK-085 no document names
 * `NextIntlClientProvider`.
 */
export interface ClientReference {
  readonly id: string;
  /** The exported name Next recorded — `default`, `*` or the component's own name. */
  readonly name: string;
  /** Asset paths inside the dist directory, e.g. `static/chunks/abc.js`. */
  readonly chunks: readonly string[];
}

export interface MeasuredAsset extends ScriptTag {
  readonly rawBytes: number;
  readonly gzipBytes: number;
  readonly brotliBytes: number;
}

export interface PageMeasurement {
  readonly url: string;
  /** Every script of the page — document `<script src>` and lazy chunk — biggest first. */
  readonly assets: readonly MeasuredAsset[];
  /** The Client Components this document mounts, from its flight payload (printed, not counted). */
  readonly references: readonly ClientReference[];
  /** Gzipped total of the assets a modern browser fetches (`noModule` excluded). Reported only. */
  readonly fetchedGzipBytes: number;
  /** Brotli total of the same assets. **This** is what the budget is compared against. */
  readonly fetchedBrotliBytes: number;
  /** Brotli total of the document's own `<script src>` list — the lower bound of the two. */
  readonly documentBrotliBytes: number;
  /** Brotli total of the route's lazy chunks, printed so the delta is never hidden. */
  readonly lazyBrotliBytes: number;
  /** This URL's budget: `budgetFor(url)`, 133 120 B on a product address, 131 072 B elsewhere. */
  readonly budgetBytes: number;
  readonly withinBudget: boolean;
  /**
   * The URL whose prerendered document was actually read, when this URL has none of its own
   * (spec 008 §5.4 / §13 Q2; TASK-114). Absent for every prerendered URL, which is all of them
   * but the listing routes.
   */
  readonly measuredFrom?: string;
}

const SCRIPT_TAG =
  /<script\b[^>]*?\bsrc="\/_next\/(static\/[^"]+?\.js)"[^>]*>/g;

/**
 * The `/_next/` scripts of a prerendered document, in document order and de-duplicated. A chunk
 * listed twice is fetched once, so it is counted once.
 */
export function parseScriptTags(html: string): ScriptTag[] {
  const seen = new Set<string>();
  const tags: ScriptTag[] = [];
  for (const match of html.matchAll(SCRIPT_TAG)) {
    const asset = match[1];
    if (asset === undefined || seen.has(asset)) continue;
    seen.add(asset);
    tags.push({
      asset,
      noModule: /\bnoModule\b/i.test(match[0]),
      kind: "document",
    });
  }
  return tags;
}

/**
 * Every client reference in a prerendered document's flight payload, de-duplicated by id.
 *
 * The payload is embedded in JS string literals, so the quotes arrive escaped
 * (`I[63491,[\"/_next/static/chunks/….js\"],\"default\"]`); the escapes are undone first so one
 * expression reads both the HTML form and the raw `.rsc` form. A row with no chunks (Next's own
 * boundary components share the framework chunk) is kept: the point of the list is *which
 * components this URL mounts*, and that is what the assertions in
 * `tests/unit/client-js-budget.test.ts` read.
 *
 * A chunk arrives in one of two forms. Up to Next 16.3 the path sits in the reference itself
 * (`I[63491,["/_next/static/chunks/a.js"],"default"]`). From Next 16.4 (TASK-375) the payload
 * writes each chunk path once, as its own row (`1b:"/_next/static/chunks/a.js"`), and every
 * reference names the row (`I[144668,["$2","$1b"],"default"]`). Both are read. A `$` reference
 * whose row is not in the document throws: reading it as "no chunk" is how the 16.4 bump first
 * hid three island chunks from this script, and a budget that under-counts in silence is worse
 * than one that stops.
 */
const CLIENT_REFERENCE = /I\[(\d+),\[([^\]]*)\],"([^"]*)"\]/g;
const REFERENCE_ENTRY = /"([^"]*)"/g;
const INLINE_CHUNK = /^\/_next\/(static\/[^"]+?\.js)$/;
const ROW_REFERENCE = /^\$([0-9a-f]+)$/;
// A flight row starts the payload, follows a newline (escaped `\n` in the HTML form, a real one
// in the `.rsc` form), or opens a `self.__next_f.push([1,"…` string.
const CHUNK_ROW =
  /(?:^|\\n|\n|\[1,")([0-9a-f]+):"\/_next\/(static\/[^"]+?\.js)"/g;

/** One `self.__next_f.push([1,"…"])` string literal of the HTML form, still JSON-escaped. */
const PUSH_STRING = /self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g;
const CHUNK_PATH = /^"\/_next\/(static\/[^"]+?\.js)"$/;

/**
 * The chunk rows of a flight payload, read row by row (TASK-383). A text row (`id:T<hex>,…`)
 * carries exactly `<hex>` UTF-8 bytes and **no newline after them**, so the row that follows it
 * starts mid-line: a JSON-LD block or a long description written as a text row put the next chunk
 * row out of `CHUNK_ROW`'s reach (`…}]}]}77:"/_next/static/chunks/….js"`). The HTML form's push
 * strings are decoded and joined first, so a row split across two pushes is whole again. A payload
 * that does not walk cleanly (a fragment, as the unit cases write) answers what it read so far;
 * `CHUNK_ROW` still covers it.
 */
function walkChunkRows(html: string): Map<string, string> {
  const rows = new Map<string, string>();
  const pushes = [...html.matchAll(PUSH_STRING)];
  let flight = "";
  if (pushes.length > 0) {
    for (const [, literal] of pushes) {
      try {
        flight += JSON.parse(literal ?? '""') as string;
      } catch {
        return rows;
      }
    }
  } else {
    flight = html;
  }
  const bytes = Buffer.from(flight, "utf8");
  let at = 0;
  while (at < bytes.length) {
    const colon = bytes.indexOf(0x3a, at);
    if (colon === -1) break;
    const id = bytes.subarray(at, colon).toString("utf8");
    // A hint row (`:HL[…]`) has no id.
    if (!/^[0-9a-f]*$/.test(id)) break;
    if (bytes[colon + 1] === 0x54) {
      // `T<hex length>,` then exactly that many bytes, no terminator.
      const comma = bytes.indexOf(0x2c, colon + 2);
      if (comma === -1) break;
      const length = Number.parseInt(
        bytes.subarray(colon + 2, comma).toString("utf8"),
        16,
      );
      if (!Number.isFinite(length)) break;
      at = comma + 1 + length;
      continue;
    }
    const end = bytes.indexOf(0x0a, colon + 1);
    const value = bytes
      .subarray(colon + 1, end === -1 ? bytes.length : end)
      .toString("utf8");
    const asset = CHUNK_PATH.exec(value)?.[1];
    if (asset !== undefined) rows.set(id, asset);
    if (end === -1) break;
    at = end + 1;
  }
  return rows;
}

export function parseClientReferences(html: string): ClientReference[] {
  const flight = html.replaceAll('\\"', '"');
  const chunkRows = walkChunkRows(html);
  for (const [, row, asset] of flight.matchAll(CHUNK_ROW)) {
    if (row !== undefined && asset !== undefined) chunkRows.set(row, asset);
  }
  const seen = new Set<string>();
  const references: ClientReference[] = [];
  for (const match of flight.matchAll(CLIENT_REFERENCE)) {
    const [, id, chunkList, name] = match;
    if (id === undefined || name === undefined || seen.has(id)) continue;
    seen.add(id);
    const chunks: string[] = [];
    for (const [, entry] of (chunkList ?? "").matchAll(REFERENCE_ENTRY)) {
      const inline = INLINE_CHUNK.exec(entry ?? "")?.[1];
      if (inline !== undefined) {
        chunks.push(inline);
        continue;
      }
      const row = ROW_REFERENCE.exec(entry ?? "")?.[1];
      if (row === undefined) continue;
      const asset = chunkRows.get(row);
      if (asset === undefined) {
        throw new Error(
          `client reference ${id} names flight row $${row}, and no chunk row ${row}:"/_next/static/….js" is in the document`,
        );
      }
      chunks.push(asset);
    }
    references.push({ id, name, chunks });
  }
  return references;
}

/**
 * The prerendered document of a URL. `/` is `index.html`; `/en` is `en.html` — Next writes the
 * route path with no leading slash, and a nested route would be `en/about.html`.
 */
export function documentPathFor(dist: string, url: string): string {
  const route = url.replace(/^\/+/, "").replace(/\/+$/, "");
  return join(dist, "server/app", `${route === "" ? "index" : route}.html`);
}

/**
 * The app-router entry key of a URL, e.g. `/dev/components` -> `/(dev)/dev/components/page` and `/de` -> `/[locale]/page`.
 *
 * Read from `.next/app-path-routes-manifest.json`, which maps every entry directory under
 * `.next/server/app/` to the route it serves. Matching is exact first, then segment by segment so
 * a `[param]` or `[...param]` segment matches — the manifest is the only place that mapping
 * exists, and a route group like `(dev)` means the directory name cannot be derived from the
 * URL.
 */
export function routeEntryFor(dist: string, url: string): string | null {
  const manifestPath = join(dist, "app-path-routes-manifest.json");
  let manifest: Record<string, string>;
  try {
    manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as Record<
      string,
      string
    >;
  } catch {
    throw new Error(
      `no ${manifestPath} — run \`pnpm build\` first (without it a lazy chunk would go uncounted, which is what /review 26 caught)`,
    );
  }
  const wanted = url.replace(/\/+$/, "").split("/").filter(Boolean);
  // Literal routes before dynamic ones, and fewer dynamic segments before more: `/banner` is
  // served by `/banner/page`, not by `/[locale]/page`, exactly as the router resolves it.
  const candidates = Object.entries(manifest).sort(
    ([, a], [, b]) =>
      (a.match(/\[/g)?.length ?? 0) - (b.match(/\[/g)?.length ?? 0),
  );
  for (const [entry, route] of candidates) {
    const segments = route.split("/").filter(Boolean);
    if (segments.some((segment) => segment.startsWith("[..."))) {
      const fixed = segments.slice(0, -1);
      if (
        wanted.length >= fixed.length &&
        fixed.every((segment, index) => matchSegment(segment, wanted[index]))
      ) {
        return entry;
      }
      continue;
    }
    if (segments.length !== wanted.length) continue;
    if (
      segments.every((segment, index) => matchSegment(segment, wanted[index]))
    )
      return entry;
  }
  return null;
}

function matchSegment(segment: string, actual: string | undefined): boolean {
  if (actual === undefined) return false;
  return segment.startsWith("[") ? true : segment === actual;
}

/**
 * A lazy chunk a browser fetches **only on input**, never on a page load, found by a string
 * literal its module carries (TASK-376). A loader stub that names such a chunk is not a page-load
 * edge, so `lazyCandidatesFor()` leaves the chunk out, and nothing it names is followed either:
 *
 *  - the interaction islands of the deferred set (spec 004 §14 A-founder-2026-10-15b clause 1),
 *    by the `marker` each entry already declares for `tests/e2e/deferred-chunks.spec.ts`;
 *  - the consent settings panel (§5.3, "the default path pays for the banner only"), imported the
 *    first time the sheet's "Settings" is pressed, by the `data-fo-consent-panel` it renders.
 *
 * Two islands join them where the build's data mounts no loader for them: the consent island
 * while nothing needs consent, and the language popup on a page with nothing to offer
 * (`onInputChunkMarkers()`).
 *
 * A lazy chunk missing from this list is charged to every page whose chunks name it: an over-count,
 * which `tests/e2e/client-js-budget.spec.ts` reports as "charged by budget:client-js and not
 * fetched by the browser", never a silent under-count.
 */
export const ON_INPUT_CHUNK_MARKERS: readonly string[] = [
  ...DEFERRED_ISLANDS.filter((island) => island.trigger === "interaction").map(
    (island) => island.marker,
  ),
  "data-fo-consent-panel",
  // Spec 023 (TASK-492): the GA4 chunk loads only after an analytics grant, never on a page load
  // and never in a Lighthouse run; it is measured on its own by `analyticsChunk()`.
  "fo:analytics:deferred",
];

/** The deferred GA4 chunk's `performance.mark` literal (`src/modules/analytics/client/deferred.ts`). */
export const ANALYTICS_CHUNK_MARKER = "fo:analytics:deferred";

/** The attribute the first-load GA4 loader reads; its presence means the loader was built. */
export const ANALYTICS_LOADER_MARKER = "data-fo-ga4";

/** Spec 023 AC-5: the deferred analytics chunk, at most this many Brotli bytes. */
export const ANALYTICS_CHUNK_BUDGET_BYTES = 4096;

export interface AnalyticsChunk {
  /** The chunk files one `import()` of the deferred module requests, in the loader's order. */
  readonly assets: readonly string[];
  readonly brotliBytes: number;
  /** Measured URLs whose document or hydration set names one of `assets` (must be empty). */
  readonly initialOn: readonly string[];
}

/**
 * The deferred GA4 chunk (spec 023 AC-5, T-05), named by its build output: the loader stub whose
 * chunk list holds a file carrying `ANALYTICS_CHUNK_MARKER`. Throws when no such file exists
 * (spec 004 clause 9: an existence check before any size is believed) in a build whose first-load
 * loader names `data-fo-ga4`; `null` for a build with no loader at all. Its Brotli size is the sum
 * of the list's files; `initialOn` lists the measured URLs that would fetch any of them on load.
 */
export function analyticsChunk(
  dist: string,
  pages: readonly PageMeasurement[],
): AnalyticsChunk | null {
  const chunks = join(dist, "static/chunks");
  const files = readdirSync(chunks, { recursive: true, encoding: "utf8" });
  // The first-load loader (`client/loader.ts`) names `data-fo-ga4`; a build without it (a test
  // fixture) has no GA4 client to measure. A build with it must have the chunk it imports.
  const hasLoader = files.some(
    (file) =>
      file.endsWith(".js") &&
      readFileSync(join(chunks, file), "utf8").includes(
        ANALYTICS_LOADER_MARKER,
      ),
  );
  if (!hasLoader) return null;
  let assets: string[] | undefined;
  for (const file of files) {
    if (!file.endsWith(".js") || assets !== undefined) continue;
    const source = readFileSync(join(chunks, file), "utf8");
    for (const [, list] of source.matchAll(LAZY_LOADER)) {
      const named = [...(list ?? "").matchAll(LAZY_LOADER_CHUNK)].flatMap(
        ([, asset]) => (asset === undefined ? [] : [asset]),
      );
      const marked = named.some((asset) => {
        try {
          return readFileSync(join(dist, asset), "utf8").includes(
            ANALYTICS_CHUNK_MARKER,
          );
        } catch {
          return false;
        }
      });
      if (marked) {
        assets = named;
        break;
      }
    }
  }
  if (assets === undefined) {
    throw new Error(
      `no chunk in ${chunks} carries \`${ANALYTICS_CHUNK_MARKER}\`: the deferred GA4 chunk was not built, or its marker moved (spec 023 AC-5)`,
    );
  }
  const found = assets;
  const brotliBytes = found.reduce(
    (total, asset) =>
      total +
      measureAsset(dist, { asset, noModule: false, kind: "lazy" }).brotliBytes,
    0,
  );
  const initialOn = pages
    .filter((page) => page.assets.some((asset) => found.includes(asset.asset)))
    .map((page) => page.url);
  return { assets: found, brotliBytes, initialOn };
}

/**
 * The consent island's chunk, by the `performance.mark` literal it alone carries (TASK-279).
 * Whether it is on-input depends on the build's data, not on the code: while nothing needs consent
 * (`consentPrompt(consentSources(env))` false; spec 004 §14 A-founder-2026-10-19d clause 2) the
 * loader mounts nothing and only a press on "Cookie settings" fetches the island; once a source is
 * active the sheet asks on first view and its chunk is a page-load chunk again.
 */
export const CONSENT_ISLAND_MARKER = "fo:consent:island";

/**
 * The language popup's chunk, by its deferred-set marker. A paint-triggered island, so a page load
 * fetches it wherever its loader mounts; since TASK-280 the popup's server half mounts the loader
 * only where `languageOffer(pageLocale)` is non-empty (spec 003 §14 A-founder-2026-10-19d clause
 * 1), so on a page with nothing to offer no input and no paint ever fetches it.
 */
export const LANGUAGE_POPUP_MARKER: string =
  DEFERRED_ISLANDS.find((island) => island.id === "language-popup")?.marker ??
  "missing:language-popup";

/**
 * The saved-offer note's chunk, by its deferred-set marker. A paint-triggered island whose loader
 * requests the chunk only while `fo_ref_n=1` is set (spec 050 §5.4; TASK-566), so a cookieless
 * page load, Lighthouse's and the e2e's, never fetches it.
 */
export const SAVED_OFFER_NOTE_MARKER: string =
  DEFERRED_ISLANDS.find((island) => island.id === "saved-offer-note")?.marker ??
  "missing:saved-offer-note";

/**
 * The chunk markers a page load never fetches: `ON_INPUT_CHUNK_MARKERS`, plus
 *
 *  - the saved-offer note's, which waits for a cookie no measured load carries (TASK-566);
 *  - the consent island's while nothing needs consent, read from the same environment the build
 *    saw (`consentSources()`, the reader the locale layout uses), so a consent-active build is
 *    charged the island (TASK-279);
 *  - the language popup's on a page whose locale has nothing to offer (`languageOffer()`, the rule
 *    `LanguagePopup` renders by), so a registry that shows a second language charges the popup to
 *    exactly the pages that mount it (TASK-280). Without a `pageLocale` the popup is left charged.
 *
 * Both are the readers the page itself uses, so the budget and the page cannot disagree.
 */
export function onInputChunkMarkers(
  env: EnvSource = process.env,
  pageLocale?: string,
): readonly string[] {
  return [
    ...ON_INPUT_CHUNK_MARKERS,
    SAVED_OFFER_NOTE_MARKER,
    ...(consentPrompt(consentSources(env)) ? [] : [CONSENT_ISLAND_MARKER]),
    ...(pageLocale !== undefined && languageOffer(pageLocale).length === 0
      ? [LANGUAGE_POPUP_MARKER]
      : []),
  ];
}

/**
 * The listing sort island (TASK-289), by its deferred-set marker and the loader that mounts it. A
 * paint-triggered island, so a page load fetches it wherever `SortLoader` mounts: the country
 * listings' toolbar. Its loader stub shares the layout's loader chunk, so without this rule every
 * other page would be charged a chunk no page load of it fetches (the over-count
 * `tests/e2e/client-js-budget.spec.ts` reports as "charged … and not fetched").
 */
const LISTING_SORT = DEFERRED_ISLANDS.find(
  (island) => island.id === "listing-sort",
);
export const LISTING_SORT_MARKER: string =
  LISTING_SORT?.marker ?? "missing:listing-sort";
const LISTING_SORT_LOADER: string = LISTING_SORT?.mounts ?? "SortLoader";

/**
 * The markers of paint islands this document does not mount, read from its own client
 * references: today the listing sort island on every page without a `SortLoader` reference.
 */
export function unmountedIslandMarkers(
  references: readonly ClientReference[],
): readonly string[] {
  return references.some((reference) => reference.name === LISTING_SORT_LOADER)
    ? []
    : [LISTING_SORT_MARKER];
}

/** The locale segment of a URL (`/en-gb/poland/flowers` → `en-gb`), or `undefined` for `/`. */
export function pageLocaleOf(url: string): string | undefined {
  const segment = url.split("/")[1];
  return segment === undefined || segment === "" ? undefined : segment;
}

/**
 * Turbopack's loader stub for a dynamic import, `next/dynamic` and `React.lazy` alike: the chunk
 * paths it requests, verbatim, before `.map(t => e.l(t))`
 * (`e.v(t=>Promise.all(["static/chunks/1eg8….js"].map(t=>e.l(t))).then(()=>t(231253)))`).
 */
const LAZY_LOADER = /Promise\.all\(\[((?:"static\/[^"]+?\.js",?)+)\]\.map\(/g;
const LAZY_LOADER_CHUNK = /"(static\/[^"]+?\.js)"/g;

/** Every chunk path the loader stubs in `source` request. */
export function lazyChunksNamedIn(source: string): string[] {
  return [...source.matchAll(LAZY_LOADER)].flatMap(([, list]) =>
    [...(list ?? "").matchAll(LAZY_LOADER_CHUNK)].flatMap(([, asset]) =>
      asset === undefined ? [] : [asset],
    ),
  );
}

/**
 * The lazy chunks a URL **may** fetch on a page load: every chunk a loader stub anywhere in the
 * build's `static/chunks` names, except the chunks `onInputChunkMarkers()` names for this URL's
 * locale. A candidate list, not a bill — `reachableAssets()` keeps the ones this URL's mounted
 * chunks actually lead to.
 *
 * Until TASK-376 this list was the route's `react-loadable-manifest.json`, which only `next/dynamic`
 * writes. Every loader now uses `React.lazy` (`next/dynamic`'s runtime was ~1.3 KB Brotli of every
 * page), so the list is read from the edge the runtime itself follows. The convention it replaces
 * ("`next/dynamic` is page-load, `React.lazy` is on input") is now the explicit marker list.
 *
 * A URL with no entry in the routes manifest throws, and so does a build with no chunk directory:
 * "this URL has no lazy chunks" and "this script cannot tell" must not be the same answer (that
 * equivalence is the `/review 26` bug).
 */
export function lazyCandidatesFor(
  dist: string,
  url: string,
  env: EnvSource = process.env,
): ScriptTag[] {
  assertRouteEntry(dist, url);
  return lazyCandidatesIn(dist, onInputChunkMarkers(env, pageLocaleOf(url)));
}

function assertRouteEntry(dist: string, url: string): void {
  if (routeEntryFor(dist, url) === null) {
    throw new Error(
      `no app-router entry for ${url} in ${join(dist, "app-path-routes-manifest.json")}`,
    );
  }
}

/** The build-level half of `lazyCandidatesFor()`: read once per marker set per `measurePages()` call. */
function lazyCandidatesIn(
  dist: string,
  markers: readonly string[],
): ScriptTag[] {
  const chunks = join(dist, "static/chunks");
  let files: string[];
  try {
    files = readdirSync(chunks, { recursive: true, encoding: "utf8" });
  } catch {
    throw new Error(
      `no ${chunks} — run \`pnpm build\` first (without it a lazy chunk would go uncounted, which is what /review 26 caught)`,
    );
  }
  const named = new Set<string>();
  for (const file of files) {
    if (!file.endsWith(".js")) continue;
    for (const asset of lazyChunksNamedIn(
      readFileSync(join(chunks, file), "utf8"),
    )) {
      named.add(asset);
    }
  }
  const tags: ScriptTag[] = [];
  for (const asset of [...named].sort()) {
    let source: string;
    try {
      source = readFileSync(join(dist, asset), "utf8");
    } catch {
      // Named but not emitted: no browser can fetch it, so no page is charged for it.
      continue;
    }
    if (markers.some((marker) => source.includes(marker))) {
      continue;
    }
    tags.push({ asset, noModule: false, kind: "lazy" });
  }
  return tags;
}

/**
 * The candidates a browser actually reaches, starting from the chunks it has already loaded
 * (TASK-085; `/review 36`'s finding).
 *
 * Turbopack writes a lazily requested chunk's path verbatim into the chunk that requests it
 * (`Promise.all(["static/chunks/2-kq9….js"].map(t => e.l(t)))`), so "will this be fetched" is a
 * string search along the same edge the runtime follows — repeated until nothing new appears,
 * because a lazy chunk may request another. Restricted to the route's loadable candidates rather
 * than to every emitted chunk name: the candidate list is what Next wrote for this graph, and an
 * unrestricted search would count a chunk merely *named* in a manifest blob.
 *
 * A document that mounts no island shares the app's loadable manifest with `[locale]`, but
 * nothing it loads mentions the island chunks, so it is charged none of them (the `/review 36`
 * case was the `/` document spec 003 §14 A16 later deleted).
 */
export function reachableAssets(
  dist: string,
  loaded: readonly string[],
  candidates: readonly ScriptTag[],
): ScriptTag[] {
  const sources = new Map<string, string>();
  const read = (asset: string): string => {
    let source = sources.get(asset);
    if (source === undefined) {
      try {
        source = readFileSync(join(dist, asset), "utf8");
      } catch {
        // A chunk named in a manifest but absent from the output cannot be fetched either.
        source = "";
      }
      sources.set(asset, source);
    }
    return source;
  };
  const reached = new Set(loaded);
  const found: ScriptTag[] = [];
  let growing = true;
  while (growing) {
    growing = false;
    for (const candidate of candidates) {
      if (reached.has(candidate.asset)) continue;
      if ([...reached].some((asset) => read(asset).includes(candidate.asset))) {
        reached.add(candidate.asset);
        found.push(candidate);
        growing = true;
      }
    }
  }
  return found;
}

function measureAsset(dist: string, tag: ScriptTag): MeasuredAsset {
  const buffer = readFileSync(join(dist, tag.asset));
  return {
    ...tag,
    rawBytes: buffer.length,
    gzipBytes: gzipSync(buffer, { level: 9 }).length,
    brotliBytes: brotliCompressSync(buffer, {
      params: { [constants.BROTLI_PARAM_QUALITY]: 11 },
    }).length,
  };
}

/**
 * The document to measure a URL from: its own prerendered HTML, or — for a **dynamically
 * rendered** route — a prerendered URL served by the same route entry (spec 008 §5.4, §13 Q2;
 * TASK-114).
 *
 * The listing routes read `?page=`/`?sort=`, so Next renders them per request and writes no
 * `.next/server/app/**.html` for them; the country shop root and the corridor page nevertheless
 * share one route file (spec 008 §14 A5), and a route entry's script set is a property of the
 * entry. The substitution is therefore exact rather than approximate — and it is **checked
 * against a browser** rather than trusted: `tests/e2e/client-js-budget.spec.ts` records every
 * script response Chromium makes for the served shop root and asserts the two sets are equal in
 * both directions, which is what would fail the day an island made the two documents differ.
 * Measured on the TASK-114 build: the served `/en/poland/flowers` lists the same nine chunks as
 * the prerendered `/en/send-flowers-to/poland` and `/en`.
 *
 * A URL with neither its own document nor a prerendered sibling throws with both facts in the
 * message: "the page was not prerendered" and "the page ships no JavaScript" must never be
 * reported as the same 0 KB.
 */
function documentSourceFor(
  dist: string,
  url: string,
): { html: string; measuredFrom?: string } {
  const own = documentPathFor(dist, url);
  try {
    return { html: readFileSync(own, "utf8") };
  } catch {
    // Fall through to the same entry's prerendered sibling.
  }

  const entry = routeEntryFor(dist, url);
  const sibling =
    entry === null ? undefined : prerenderedSiblingFor(dist, url, entry);
  if (sibling !== undefined) {
    return {
      html: readFileSync(documentPathFor(dist, sibling), "utf8"),
      measuredFrom: sibling,
    };
  }

  throw new Error(
    `no prerendered document for ${url} at ${own}, and no prerendered URL of its route entry (${entry ?? "unknown"}) to measure it from — run \`pnpm build\` first`,
  );
}

/**
 * A prerendered URL of the same route entry whose document exists on disk, preferring one in the
 * **same locale** so the substituted document is one a reader of the report recognises (a
 * pseudo-locale document would measure the same chunks and read as a mistake).
 */
function prerenderedSiblingFor(
  dist: string,
  url: string,
  entry: string,
): string | undefined {
  let routes: Record<string, unknown>;
  try {
    routes =
      (
        JSON.parse(
          readFileSync(join(dist, "prerender-manifest.json"), "utf8"),
        ) as { routes?: Record<string, unknown> }
      ).routes ?? {};
  } catch {
    return undefined;
  }
  const locale = url.split("/")[1] ?? "";
  const candidates = Object.keys(routes)
    .sort()
    .filter(
      (candidate) =>
        candidate !== url &&
        routeEntryFor(dist, candidate) === entry &&
        existsSync(documentPathFor(dist, candidate)),
    );
  return (
    candidates.find((candidate) => candidate.split("/")[1] === locale) ??
    candidates[0]
  );
}

/**
 * Measure each URL against the build output in `dist`. A missing document throws with the URL in
 * the message: "the page was not prerendered" and "the page ships no JavaScript" must never be
 * reported as the same 0 KB.
 */
export function measurePages(
  dist: string,
  urls: readonly string[],
): PageMeasurement[] {
  const candidatesBy = new Map<string, ScriptTag[]>();
  return urls.map((url) => {
    // A product address is rewritten to the product route (`src/lib/product-rewrites.ts`), so its
    // document and its route entry live under that path; the row keeps the address a visitor asks.
    const served = productRoutePathFor(url) ?? url;
    const source = documentSourceFor(dist, served);
    const html = source.html;
    const documentTags = parseScriptTags(html);
    const documented = new Set(documentTags.map((tag) => tag.asset));
    const references = parseClientReferences(html);
    // A chunk the document already lists is fetched once, so it is counted once — as a document
    // script, which is the honest label for it. What is left is fetched during hydration: the
    // chunks of the Client Components this document mounts, then the lazy chunks those
    // go on to request.
    const referenced = new Set<string>();
    for (const reference of references) {
      for (const chunk of reference.chunks) {
        if (!documented.has(chunk)) referenced.add(chunk);
      }
    }
    const hydrationTags: ScriptTag[] = [...referenced].map((asset) => ({
      asset,
      noModule: false,
      kind: "lazy",
    }));
    // The closure starts from the chunks of the **mounted** client references, not from every
    // script the document lists. That distinction is the `/review 36` over-count: `/`'s HTML does
    // list the banner loader's 1 434 B chunk (Turbopack puts an entry's client modules in the
    // entry's script set), and that chunk names the island chunks — but a document that never mounts
    // the loader (the then `/`, since deleted), so the dynamic import never runs and the browser fetches none of them. A
    // lazy chunk is requested by the component that mounts, so the mounted set is the
    // honest seed.
    const loaded = references.flatMap((reference) => [...reference.chunks]);
    // Every URL must have a route entry ("cannot tell" is not "none"); the candidate list is read
    // once per marker set per call (the popup's marker depends on the page's locale, TASK-280).
    assertRouteEntry(dist, served);
    const markers = [
      ...onInputChunkMarkers(process.env, pageLocaleOf(url)),
      ...unmountedIslandMarkers(references),
    ];
    const key = markers.join("\n");
    let candidates = candidatesBy.get(key);
    if (candidates === undefined) {
      candidates = lazyCandidatesIn(dist, markers);
      candidatesBy.set(key, candidates);
    }
    const lazyTags = reachableAssets(
      dist,
      loaded,
      candidates.filter(
        (tag) => !documented.has(tag.asset) && !referenced.has(tag.asset),
      ),
    );
    const assets = [...documentTags, ...hydrationTags, ...lazyTags]
      .map((tag) => measureAsset(dist, tag))
      .sort((a, b) => b.gzipBytes - a.gzipBytes);
    const fetched = assets.filter((asset) => !asset.noModule);
    const fetchedBrotliBytes = fetched.reduce(
      (total, asset) => total + asset.brotliBytes,
      0,
    );
    return {
      url,
      ...(source.measuredFrom === undefined
        ? {}
        : { measuredFrom: source.measuredFrom }),
      assets,
      references,
      fetchedGzipBytes: fetched.reduce(
        (total, asset) => total + asset.gzipBytes,
        0,
      ),
      fetchedBrotliBytes,
      documentBrotliBytes: fetched
        .filter((asset) => asset.kind === "document")
        .reduce((total, asset) => total + asset.brotliBytes, 0),
      lazyBrotliBytes: fetched
        .filter((asset) => asset.kind === "lazy")
        .reduce((total, asset) => total + asset.brotliBytes, 0),
      budgetBytes: budgetFor(url),
      withinBudget: withinBudgetFor(url, fetchedBrotliBytes),
    };
  });
}

/**
 * Modules that must not appear in any public route's client bundle (spec 004 AC-25, §13 Q8/Q13).
 *
 * Detected by a marker string in the emitted chunk rather than by walking an import graph: what
 * matters is whether the bytes shipped, and a minifier that renames every identifier still leaves
 * these behind — zod's error class name is in its own source as a string, and the Sentry SDK
 * carries its package path. A marker that a future release renames shows up as this check going
 * quiet, which `tests/unit/client-js-budget.test.ts` guards by asserting that the patterns match a
 * chunk that *does* contain the module.
 */
export const FORBIDDEN_CLIENT_MODULES: readonly {
  readonly label: string;
  readonly pattern: RegExp;
}[] = [
  // `$ZodError` is zod v4's exported error class; `_zod` prefixes its internal namespace.
  { label: "zod", pattern: /\$ZodError|_zod\./ },
  // The browser SDK is off public routes in Phase 0 and returns scoped to checkout in spec 013.
  { label: "@sentry/", pattern: /@sentry\/|SentryError/ },
];

export interface ForbiddenModuleHit {
  readonly url: string;
  readonly asset: string;
  readonly label: string;
}

/**
 * Every forbidden module found in the scripts a modern browser fetches for these URLs — the lazy
 * chunks included, which is where zod actually was when `/review 26` looked.
 * `noModule` assets are skipped for the same reason they are not counted: nobody downloads them.
 */
export function forbiddenModuleHits(
  dist: string,
  pages: readonly PageMeasurement[],
): ForbiddenModuleHit[] {
  const hits: ForbiddenModuleHit[] = [];
  for (const page of pages) {
    for (const asset of page.assets) {
      if (asset.noModule) continue;
      const source = readFileSync(join(dist, asset.asset), "utf8");
      for (const { label, pattern } of FORBIDDEN_CLIENT_MODULES) {
        if (pattern.test(source)) {
          hits.push({ url: page.url, asset: asset.asset, label });
        }
      }
    }
  }
  return hits;
}

/**
 * Namespaces whose copy no client chunk may contain (spec 004 §14 A1 addendum; TASK-085).
 *
 * The cliff this closes was measured twice. `src/modules/i18n/error-document.ts` imported all of
 * `messages/en.json` for four strings, and Turbopack tree-shakes a JSON import only below a size
 * threshold: once the catalogue crossed it, the **whole** file shipped in the chunk Next attaches
 * to the root error boundary — i.e. to every document, `/` included — so `home.*`, `catalog.*` and
 * `media.*` were in the initial script set of pages that never render them (4 751 B Brotli), and
 * every copy task paid 0 B or ~3.4 KB depending on which side of the threshold the file happened
 * to land that day (TASK-052, TASK-073). `src/modules/i18n/messages.ts` is the same trap with four
 * catalogues behind it.
 *
 * Bytes alone would not have caught it: 4.6 KB is inside the noise of a framework upgrade. So the
 * assertion is about *content*, and it is taken from the catalogue at run time rather than
 * hard-coded, so a copy edit cannot make it quietly vacuous.
 *
 * `finder` left the list with TASK-177: the v1 finder and its island are gone, and what remains
 * of the namespace is two short labels the server-rendered sentence picker reads ("Country",
 * "Continue"), none of them long enough to be a credible probe. `home.*` still covers the picker.
 */
export const CLIENT_FORBIDDEN_NAMESPACES = [
  "home",
  "catalog",
  "media",
] as const;

/** The shortest usable probe length: long enough that a coincidental match is not credible. */
const PROBE_MIN_LENGTH = 24;

export interface CatalogueProbe {
  readonly namespace: string;
  readonly key: string;
  readonly value: string;
}

/**
 * One probe per forbidden namespace: its longest leaf value, with the flattened key it came from.
 * Read from the shipped `en` catalogue through `loadMessages()`, so the probe is a string that
 * really is in the bundle when the namespace leaks — and `tests/unit/client-js-budget.test.ts`
 * asserts a probe exists for every namespace, so a renamed namespace fails the test rather than
 * silencing the check.
 */
export function catalogueProbes(): CatalogueProbe[] {
  const catalogue = loadMessages("en", CLIENT_FORBIDDEN_NAMESPACES);
  const probes: CatalogueProbe[] = [];
  for (const namespace of CLIENT_FORBIDDEN_NAMESPACES) {
    let best: CatalogueProbe | undefined;
    const walk = (node: unknown, path: readonly string[]): void => {
      if (typeof node === "string") {
        if (
          node.length >= PROBE_MIN_LENGTH &&
          node.length > (best?.value.length ?? 0)
        ) {
          best = { namespace, key: path.join("."), value: node };
        }
        return;
      }
      if (typeof node !== "object" || node === null) return;
      for (const [key, value] of Object.entries(node)) {
        walk(value, [...path, key]);
      }
    };
    walk(catalogue[namespace], [namespace]);
    if (best !== undefined) probes.push(best);
  }
  return probes;
}

export interface CatalogueLeak {
  readonly url: string;
  readonly asset: string;
  readonly namespace: string;
  readonly key: string;
}

/**
 * Every server-only catalogue value found in a script one of these URLs fetches. `noModule`
 * assets are skipped for the same reason they are not counted: nobody downloads them.
 */
export function catalogueLeaks(
  dist: string,
  pages: readonly PageMeasurement[],
): CatalogueLeak[] {
  const probes = catalogueProbes();
  const leaks: CatalogueLeak[] = [];
  for (const page of pages) {
    for (const asset of page.assets) {
      if (asset.noModule) continue;
      const source = readFileSync(join(dist, asset.asset), "utf8");
      for (const probe of probes) {
        if (source.includes(probe.value)) {
          leaks.push({
            url: page.url,
            asset: asset.asset,
            namespace: probe.namespace,
            key: probe.key,
          });
        }
      }
    }
  }
  return leaks;
}

/**
 * The locale rows' path segments no client chunk may carry (spec 003 §14 A-founder-2026-10-19f,
 * clause 5, AC-52 (c); TASK-182). The two client paths that need a locale read the import-free
 * mirror `src/config/locales-client.data.ts`; if either imports `src/config/locales.data.ts` again,
 * the whole row array, path segments included, rides in the root error chunk and the popup
 * island's chunk on every document. The probes are the `de` and `pl` `pathSegments` values of 8
 * or more characters that are not also an `en` value, read from `locales.data.ts` at run time, so
 * a renamed segment cannot make the check quietly vacuous; `segmentLeaks()` throws on an empty set.
 */
const SEGMENT_PROBE_LOCALES = ["de", "pl"] as const;
const SEGMENT_PROBE_MIN_LENGTH = 8;

export interface SegmentProbe {
  readonly locale: string;
  readonly key: string;
  readonly value: string;
}

export function segmentProbes(
  rows: readonly {
    readonly code: string;
    readonly pathSegments: Readonly<Record<string, string>>;
  }[] = LAUNCH_LOCALE_DATA,
): SegmentProbe[] {
  const english = new Set(
    rows
      .filter((row) => row.code === "en")
      .flatMap((row) => Object.values(row.pathSegments)),
  );
  const probes: SegmentProbe[] = [];
  for (const row of rows) {
    if (!(SEGMENT_PROBE_LOCALES as readonly string[]).includes(row.code))
      continue;
    for (const [key, value] of Object.entries(row.pathSegments)) {
      if (value.length >= SEGMENT_PROBE_MIN_LENGTH && !english.has(value)) {
        probes.push({ locale: row.code, key, value });
      }
    }
  }
  return probes;
}

export interface SegmentLeak {
  readonly url: string;
  readonly asset: string;
  readonly locale: string;
  readonly key: string;
  readonly value: string;
}

/**
 * Every locale-row path segment found, as a quoted string literal, in a script one of these URLs
 * fetches. Throws when the probe set is empty: a check with nothing to look for passes everything.
 */
export function segmentLeaks(
  dist: string,
  pages: readonly PageMeasurement[],
  probes: readonly SegmentProbe[] = segmentProbes(),
): SegmentLeak[] {
  if (probes.length === 0) {
    throw new Error(
      "no locale path-segment probe: `de` and `pl` have no segment of 8 or more characters unlike `en`'s, so the AC-52 chunk scan would pass anything",
    );
  }
  const leaks: SegmentLeak[] = [];
  for (const page of pages) {
    for (const asset of page.assets) {
      if (asset.noModule) continue;
      const source = readFileSync(join(dist, asset.asset), "utf8");
      for (const probe of probes) {
        if (
          source.includes(`"${probe.value}"`) ||
          source.includes(`'${probe.value}'`) ||
          source.includes(`\`${probe.value}\``)
        ) {
          leaks.push({ url: page.url, asset: asset.asset, ...probe });
        }
      }
    }
  }
  return leaks;
}

/**
 * Strings only the product island's chunk holds (spec 009 §14 A-founder-2026-10-18a, AC-37, T-41;
 * TASK-228): the selectors the island (`CardMessageField`, `DateAndTierEnhancer`) queries, which a
 * minifier keeps as written.
 * `tests/unit/product-script-budget.test.ts` pins them equal to the island's exported constants,
 * so a renamed selector turns that test red instead of turning this check quiet.
 */
export const PRODUCT_ISLAND_MARKERS = [
  "[data-fo-card-text]",
  "[data-fo-tier-slot]",
] as const;

/**
 * A measured URL on the wrong side of AC-37: a page that is not the product page fetching a chunk
 * with the island in it (`product: false`, with the chunk), or a product page fetching none
 * (`product: true`), which is also what a stale marker looks like.
 */
export interface ProductIslandHit {
  readonly url: string;
  readonly product: boolean;
  readonly marker: string;
  readonly asset?: string;
}

/** AC-37 over the build output: only a product address fetches the product island. */
export function productIslandHits(
  dist: string,
  pages: readonly PageMeasurement[],
): ProductIslandHit[] {
  const hits: ProductIslandHit[] = [];
  for (const page of pages) {
    const product = productRoutePathFor(page.url) !== null;
    const found = new Map<string, string>();
    for (const asset of page.assets) {
      if (asset.noModule) continue;
      const source = readFileSync(join(dist, asset.asset), "utf8");
      for (const marker of PRODUCT_ISLAND_MARKERS) {
        if (!found.has(marker) && source.includes(marker)) {
          found.set(marker, asset.asset);
        }
      }
    }
    for (const marker of PRODUCT_ISLAND_MARKERS) {
      const asset = found.get(marker);
      if (product && asset === undefined) {
        hits.push({ url: page.url, product, marker });
      } else if (!product && asset !== undefined) {
        hits.push({ url: page.url, product, marker, asset });
      }
    }
  }
  return hits;
}

/** One of A21 clause 3's font budgets, measured. */
export interface FontBudgetLine {
  readonly label: string;
  readonly bytes: number;
  readonly budgetBytes: number;
}

export interface FontTransfer {
  /** en/en-gb/de page, pl page, Caveat on the product page, preloaded bytes — in that order. */
  readonly lines: readonly FontBudgetLine[];
  /** Number of files preloaded on every page. */
  readonly preloadCount: number;
  readonly withinBudget: boolean;
  readonly faces: readonly { readonly file: string; readonly bytes: number }[];
}

/**
 * Font transfer per page (spec 004 §14 A21 clause 3, which supersedes AC-4's and AC-25's 45 KB;
 * TASK-056, TASK-175).
 *
 * Read from `src/modules/ui/fonts/subset.json`, the manifest `pnpm fonts:build` writes and
 * `tests/unit/fonts.test.ts` pins byte-for-byte against the committed `.woff2` files. Each face is
 * a Latin and a Latin-Ext `unicode-range` file, so what a page transfers depends on its text: an
 * `en`, `en-gb` or `de` page loads the Latin files of the four page faces and, where it names a
 * Polish place or date (the home does), their Latin-Ext files — so its line is charged the worst
 * case against ≤90 KB; a `pl` page the same against ≤120 KB; the product page adds Caveat (≤30 KB);
 * the preloaded
 * files are ≤50 KB in at most two files. WOFF2 is Brotli inside, so file bytes are transfer bytes.
 */
export function fontTransfer(root: string): FontTransfer {
  const manifest = readManifest(root);
  const preloaded = manifest.faces.filter((face) =>
    (PRELOADED_FILES as readonly string[]).includes(face.file),
  );
  const lines: FontBudgetLine[] = [
    {
      // Worst case, not the Latin files alone: an `en` page names Poland's cities and dates in
      // Polish (Wrocław, Dzień Kobiet), so its text can reach every Latin-Ext file too, and an
      // italic phrase with a digit reaches the Latin italic beside the heading phrase's file.
      label: "en/en-gb/de page",
      bytes: pageFontBytes(manifest, ["latin", "latin-ext", EM_SUBSET]),
      budgetBytes: FONT_BUDGETS.latinPageBytes,
    },
    {
      label: "pl page",
      bytes: pageFontBytes(manifest, ["latin", "latin-ext", EM_SUBSET]),
      budgetBytes: FONT_BUDGETS.latinExtPageBytes,
    },
    {
      label: "Caveat (product page only)",
      bytes: handFontBytes(manifest, ["latin", "latin-ext"]),
      budgetBytes: FONT_BUDGETS.handBytes,
    },
    {
      label: "preloaded",
      bytes: preloaded.reduce((sum, face) => sum + face.bytes, 0),
      budgetBytes: FONT_BUDGETS.preloadBytes,
    },
  ];
  return {
    lines,
    preloadCount: preloaded.length,
    withinBudget:
      lines.every((line) => line.bytes <= line.budgetBytes) &&
      preloaded.length === PRELOADED_FILES.length &&
      preloaded.length <= MAX_PRELOADS,
    faces: manifest.faces.map((face) => ({
      file: face.file,
      bytes: face.bytes,
    })),
  };
}

/** The page-face transfer of one measured URL (the worst case; the same figure for every locale). */
export function fontBytesFor(url: string, fonts: FontTransfer): number {
  const [latin, latinExt] = fonts.lines;
  return (
    (url === "/pl" || url.startsWith("/pl/") ? latinExt : latin)?.bytes ?? 0
  );
}

/** The breaches the font clause adds to the gate's list, one per line over budget. */
export function fontBreaches(fonts: FontTransfer): string[] {
  return [
    ...fonts.lines
      .filter((line) => line.bytes > line.budgetBytes)
      .map(
        (line) =>
          `font transfer for the ${line.label} is ${kb(line.bytes)}, over the ${kb(line.budgetBytes)} budget of spec 004 §14 A21 clause 3`,
      ),
    ...(fonts.preloadCount > MAX_PRELOADS
      ? [
          `${String(fonts.preloadCount)} font files are preloaded, over the ${String(MAX_PRELOADS)} spec 004 §14 A21 clause 3 allows`,
        ]
      : []),
  ];
}

export interface BundleBaseline {
  readonly budgetBytes: number;
  readonly regressionAllowanceBytes: number;
  /** Route -> Brotli script transfer, the number the budget is compared against. */
  readonly routes: Readonly<Record<string, number>>;
}

export interface Regression {
  readonly url: string;
  readonly baselineBytes: number;
  readonly measuredBytes: number;
  readonly deltaBytes: number;
}

/**
 * The committed baseline, or `null` when there is none yet (the first run writes one with
 * `--update-baseline`). Parsed defensively rather than trusted: a baseline with a route missing
 * is a route with no guard, and that must be visible rather than silently permissive.
 */
export function readBaseline(root: string): BundleBaseline | null {
  try {
    const parsed = JSON.parse(
      readFileSync(join(root, BASELINE_FILE), "utf8"),
    ) as Partial<BundleBaseline>;
    if (typeof parsed.routes !== "object" || parsed.routes === null)
      return null;
    return {
      budgetBytes: parsed.budgetBytes ?? CLIENT_JS_BUDGET_BYTES,
      regressionAllowanceBytes:
        parsed.regressionAllowanceBytes ?? REGRESSION_ALLOWANCE_BYTES,
      routes: parsed.routes,
    };
  } catch {
    return null;
  }
}

/** Routes that grew more than the allowance, and routes the baseline does not cover. */
export function regressions(
  baseline: BundleBaseline | null,
  pages: readonly PageMeasurement[],
): { readonly grown: Regression[]; readonly unknown: string[] } {
  if (baseline === null) {
    return { grown: [], unknown: pages.map((page) => page.url) };
  }
  const grown: Regression[] = [];
  const unknown: string[] = [];
  for (const page of pages) {
    const baselineBytes = baseline.routes[page.url];
    if (baselineBytes === undefined) {
      unknown.push(page.url);
      continue;
    }
    const deltaBytes = page.fetchedBrotliBytes - baselineBytes;
    if (deltaBytes > baseline.regressionAllowanceBytes) {
      grown.push({
        url: page.url,
        baselineBytes,
        measuredBytes: page.fetchedBrotliBytes,
        deltaBytes,
      });
    }
  }
  return { grown, unknown };
}

/** `--update-baseline`: rewrite the committed table from this build, in Prettier's shape. */
export function writeBaseline(
  root: string,
  pages: readonly PageMeasurement[],
): string {
  const routes: Record<string, number> = {};
  for (const page of pages) routes[page.url] = page.fetchedBrotliBytes;
  const file = {
    "//": [
      "Committed bundle baseline (spec 004 §11, AC-25; TASK-056).",
      "Brotli script transfer per public route, as `pnpm budget:client-js` measures it from the",
      "build output. The absolute budget is `budgetBytes`; a route that grows more than",
      "`regressionAllowanceBytes` against the number here fails the gate even while it is inside",
      "the budget, because the budget's remaining headroom is the framework's, not ours.",
      "Regenerate deliberately with `pnpm budget:client-js --update-baseline` and say in the PR",
      "which import moved the number.",
    ],
    budgetBytes: CLIENT_JS_BUDGET_BYTES,
    regressionAllowanceBytes: REGRESSION_ALLOWANCE_BYTES,
    routes,
  };
  const path = join(root, BASELINE_FILE);
  writeFileSync(path, `${JSON.stringify(file, null, 2)}\n`);
  return path;
}

export interface MessagesPayloadSize {
  readonly locale: string;
  readonly rawBytes: number;
  readonly bytes: number;
  readonly withinBudget: boolean;
}

/**
 * The gzipped size of the `localeDocument` namespace subset, per launch locale — spec 003 §6 /
 * AC-27's 4 KB budget.
 *
 * Until TASK-085 this was literally what `NextIntlClientProvider` serialised into every localised
 * document. There is no provider now (spec 004 §14 A1 addendum) and no client payload at all, so
 * what this measures is the **upper bound**: the copy a locale document's own boundaries resolve,
 * i.e. what a payload would cost if one were ever reintroduced. The claim that today's payload is
 * zero is not made here, where it would be a comment; it is `catalogueLeaks()` above and
 * `tests/unit/client-message-graph.test.ts`, which read the built chunks and the import graph.
 * No build output is needed for this one — the subset is a pure function of the catalogues.
 */
export function messagesPayloadSizes(): MessagesPayloadSize[] {
  return launchLocales.map((locale) => {
    const payload = JSON.stringify(
      loadMessages(locale, namespacesFor("localeDocument")),
    );
    const bytes = gzipSync(Buffer.from(payload, "utf8")).length;
    return {
      locale,
      rawBytes: Buffer.byteLength(payload, "utf8"),
      bytes,
      withinBudget: bytes <= MESSAGES_PAYLOAD_BUDGET_BYTES,
    };
  });
}

const kb = (bytes: number): string => `${(bytes / 1024).toFixed(1)} KB`;

export function formatMarkdownTable(
  pages: readonly PageMeasurement[],
  fonts: FontTransfer,
  baseline: BundleBaseline | null,
): string {
  const lines = [
    "| Route | first-load JS (br) | + lazy (br) | total (br) | total (gz) | vs baseline | fonts | budget |",
    "|---|---|---|---|---|---|---|---|",
  ];
  for (const page of pages) {
    const baselineBytes = baseline?.routes[page.url];
    const delta =
      baselineBytes === undefined
        ? "no baseline"
        : `${page.fetchedBrotliBytes - baselineBytes >= 0 ? "+" : "−"}${kb(
            Math.abs(page.fetchedBrotliBytes - baselineBytes),
          )}`;
    // A dynamically rendered route has no document of its own; say whose was read rather than
    // letting the row read as a measurement of a file that does not exist (TASK-114).
    const measured =
      page.measuredFrom === undefined
        ? ""
        : ` (dynamic; measured from \`${page.measuredFrom}\`)`;
    lines.push(
      `| \`${page.url}\`${measured} | ${kb(page.documentBrotliBytes)} | ${kb(page.lazyBrotliBytes)} | ${kb(
        page.fetchedBrotliBytes,
      )} | ${kb(page.fetchedGzipBytes)} | ${delta} | ${kb(fontBytesFor(page.url, fonts))} | ${
        page.withinBudget
          ? `within ${String(page.budgetBytes / 1024)} KB br`
          : `**over ${String(page.budgetBytes / 1024)} KB br**`
      } |`,
    );
  }
  lines.push("");
  lines.push(
    `Fonts: ${fonts.lines
      .map(
        (line) =>
          `${line.label} ${kb(line.bytes)}, budget ${kb(line.budgetBytes)}`,
      )
      .join(" · ")} (${String(fonts.preloadCount)} files preloaded) — ${
      fonts.withinBudget ? "within" : "**over**"
    }. Regression allowance ${kb(
      baseline?.regressionAllowanceBytes ?? REGRESSION_ALLOWANCE_BYTES,
    )} br against \`${BASELINE_FILE}\`.`,
  );
  return lines.join("\n");
}

/** The per-chunk breakdown, so a growth is attributable to the import that caused it. */
export function formatChunkList(pages: readonly PageMeasurement[]): string {
  const lines: string[] = [];
  for (const page of pages) {
    lines.push(`${page.url}`);
    // The Client Components the document mounts, named. This is the line that shows a provider or
    // an island appearing on a URL that should not have one (TASK-085).
    lines.push(
      `  client references: ${
        page.references.length === 0
          ? "none"
          : page.references
              .map((reference) => reference.name)
              .sort()
              .join(", ")
      }`,
    );
    for (const asset of page.assets) {
      lines.push(
        `  ${kb(asset.gzipBytes).padStart(9)} gz  ${kb(asset.brotliBytes).padStart(9)} br  ${
          asset.noModule
            ? "[noModule, not fetched] "
            : asset.kind === "lazy"
              ? "[lazy, fetched after hydration] "
              : ""
        }${asset.asset}`,
      );
    }
  }
  return lines.join("\n");
}

export function formatMessagesTable(
  sizes: readonly MessagesPayloadSize[],
): string {
  const lines = [
    "| locale | client message payload (gz) | budget 4 KB gz |",
    "|---|---|---|",
  ];
  for (const size of sizes) {
    lines.push(
      `| \`${size.locale}\` | ${kb(size.bytes)} | ${size.withinBudget ? "within" : "**over**"} |`,
    );
  }
  return lines.join("\n");
}

function argValues(argv: readonly string[], flag: string): string[] {
  const values: string[] = [];
  for (const [index, arg] of argv.entries()) {
    if (arg !== flag) continue;
    const value = argv[index + 1];
    if (value !== undefined && value !== "") values.push(value);
  }
  return values;
}

interface Writer {
  write: (chunk: string) => unknown;
}

export function main(
  argv: readonly string[],
  out: Writer = process.stdout,
  err: Writer = process.stderr,
): number {
  try {
    const dist = resolve(
      process.cwd(),
      argValues(argv, "--dist")[0] ?? DEFAULT_DIST,
    );
    const urls = argValues(argv, "--url");
    const root = process.cwd();
    const pages = measurePages(dist, urls.length > 0 ? urls : DEFAULT_URLS);
    const messages = messagesPayloadSizes();
    const forbidden = forbiddenModuleHits(dist, pages);
    const leaks = catalogueLeaks(dist, pages);
    const analytics = analyticsChunk(dist, pages);
    const segments = segmentLeaks(dist, pages);
    const islandHits = productIslandHits(dist, pages);
    const fonts = fontTransfer(root);

    if (argv.includes("--update-baseline")) {
      const path = writeBaseline(root, pages);
      out.write(
        `${formatMarkdownTable(pages, fonts, readBaseline(root))}\n\nclient-js-budget: wrote ${path}\n`,
      );
      return 0;
    }
    const baseline = readBaseline(root);
    const { grown, unknown } = regressions(baseline, pages);

    const breaches = [
      ...pages
        .filter((page) => !page.withinBudget)
        .map((page) =>
          page.budgetBytes === CLIENT_JS_BUDGET_BYTES
            ? `${page.url} ships ${kb(page.fetchedBrotliBytes)} of Brotli-encoded JavaScript, over the 128 KB budget of plan/01 §7 as restated by spec 004 §13 Q13 and corrected by §14 A1`
            : `${page.url} ships ${kb(page.fetchedBrotliBytes)} of Brotli-encoded JavaScript, over the product page's ${kb(page.budgetBytes)} budget of spec 004 §14 A-founder-2026-10-18a`,
        ),
      ...messages
        .filter((size) => !size.withinBudget)
        .map(
          (size) =>
            `the client message payload for ${size.locale} is ${kb(size.bytes)} gzipped, over the 4 KB budget of spec 003 §6`,
        ),
      ...forbidden.map(
        (hit) =>
          `${hit.url} ships \`${hit.label}\` in its client bundle (${hit.asset}), which spec 004 AC-25 forbids on a public route`,
      ),
      ...leaks.map(
        (leak) =>
          `${leak.url} ships the \`${leak.namespace}.*\` catalogue in a fetched chunk (${leak.asset}, e.g. \`${leak.key}\`) — no client may read a message catalogue since spec 004 §14 A1's addendum`,
      ),
      ...segments.map(
        (leak) =>
          `${leak.url} ships the locale rows in a fetched chunk (${leak.asset} holds the ${leak.locale} \`${leak.key}\` segment \`${leak.value}\`): the client paths read \`src/config/locales-client.data.ts\`, never \`locales.data.ts\` (spec 003 §14 A-founder-2026-10-19f, AC-52)`,
      ),
      ...islandHits.map((hit) =>
        hit.product
          ? `${hit.url} fetches no chunk with the product island's \`${hit.marker}\`: the product page must still load its island (spec 009 AC-37), or the marker in PRODUCT_ISLAND_MARKERS no longer matches the island`
          : `${hit.url} fetches the product island (${hit.asset} holds \`${hit.marker}\`), which spec 009 AC-37 keeps off every page but the product page`,
      ),
      ...fontBreaches(fonts),
      ...(analytics !== null &&
      analytics.brotliBytes > ANALYTICS_CHUNK_BUDGET_BYTES
        ? [
            `the deferred GA4 chunk (${analytics.assets.join(", ")}) is ${String(analytics.brotliBytes)} B Brotli, over spec 023 AC-5's ${String(ANALYTICS_CHUNK_BUDGET_BYTES)} B`,
          ]
        : []),
      ...(analytics?.initialOn ?? []).map(
        (url) =>
          `${url} fetches the deferred GA4 chunk on load, which spec 023 AC-5 keeps out of every initial chunk set`,
      ),
      ...grown.map(
        (regression) =>
          `${regression.url} grew ${kb(regression.deltaBytes)} against \`${BASELINE_FILE}\` (${kb(
            regression.baselineBytes,
          )} -> ${kb(regression.measuredBytes)}), over the ${kb(REGRESSION_ALLOWANCE_BYTES)} allowance of spec 004 AC-25 — name the import in the PR and re-run with \`--update-baseline\``,
      ),
      ...unknown.map(
        (url) =>
          `${url} has no row in \`${BASELINE_FILE}\`, so nothing guards it against a regression — re-run with \`--update-baseline\``,
      ),
    ];

    out.write(
      [
        formatMarkdownTable(pages, fonts, baseline),
        "",
        formatMessagesTable(messages),
        "",
        formatChunkList(pages),
        "",
        analytics === null
          ? "client-js-budget: no GA4 loader in this build, so no deferred GA4 chunk to measure"
          : `client-js-budget: deferred GA4 chunk ${analytics.assets.join(", ")}: ${String(analytics.brotliBytes)} B Brotli (budget ${String(ANALYTICS_CHUNK_BUDGET_BYTES)} B), in no measured URL's initial set: ${analytics.initialOn.length === 0 ? "yes" : "no"}`,
        "",
        forbidden.length === 0
          ? `client-js-budget: no measured URL ships ${FORBIDDEN_CLIENT_MODULES.map((module) => module.label).join(" or ")}`
          : "",
        leaks.length === 0
          ? `client-js-budget: no fetched chunk contains ${CLIENT_FORBIDDEN_NAMESPACES.map((namespace) => `${namespace}.*`).join(", ")} catalogue copy`
          : "",
        segments.length === 0
          ? `client-js-budget: no fetched chunk contains a de or pl locale path segment (${String(segmentProbes().length)} probes, AC-52)`
          : "",
        "",
        breaches.length === 0
          ? "client-js-budget: every measured URL is within budget"
          : breaches.map((breach) => `client-js-budget: ${breach}`).join("\n"),
        "",
      ].join("\n"),
    );
    return breaches.length === 0 ? 0 : 1;
  } catch (error) {
    err.write(`client-js-budget: ${(error as Error).message}\n`);
    return 1;
  }
}

if (
  process.argv[1] !== undefined &&
  resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))
) {
  process.exitCode = main(process.argv.slice(2));
}
