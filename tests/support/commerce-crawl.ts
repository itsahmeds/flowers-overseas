/**
 * What the commerce crawl gates read in a served document (spec 004 §14 A-founder-2026-10-24a
 * items 2 and 3, "SEO"; AC-74, AC-75, AC-76, AC-87, AC-91; T-80, T-81, T-82, T-93, T-97;
 * TASK-397), shared by `tests/unit/commerce-crawl-gates.test.tsx`, which renders the country-less
 * pages from the real view models, and `tests/e2e/commerce-crawl-gates.spec.ts`, which reads the
 * same markup from the built site.
 *
 * Plain string readers over HTML and the registries only (locales and currencies): Playwright's
 * ESM loader cannot import `modules/catalog`, so nothing here does. No country is named: the
 * currencies and the chooser segments come from the registries.
 */
import { CURRENCY_CODES } from "../../src/config/currencies.ts";
import { type LocaleCode, localeConfig } from "../../src/config/locales.ts";

/** The locales the commerce structure's country-less pages are asserted in (AC-75). */
export const COMMERCE_LOCALES = [
  "en",
  "en-gb",
] as const satisfies readonly LocaleCode[];

/** The currency symbols `Intl` prints for every registry currency in the launch locales. */
function currencySymbols(): readonly string[] {
  const symbols = new Set<string>();
  for (const locale of ["en", "en-GB", "de", "pl"]) {
    for (const currency of CURRENCY_CODES) {
      for (const display of ["symbol", "narrowSymbol"] as const) {
        const part = new Intl.NumberFormat(locale, {
          style: "currency",
          currency,
          currencyDisplay: display,
        })
          .formatToParts(1)
          .find((p) => p.type === "currency")?.value;
        // A bare code is the ISO case below; only real symbols go in this list.
        if (part !== undefined && part !== currency) symbols.add(part);
      }
    }
  }
  return [...symbols];
}

function escapeRegExp(value: string): string {
  return value.replaceAll(/[.*+?^${}()|[\]\\]/gu, "\\$&");
}

/**
 * Money in any shape the site can print it (AC-75): a currency sign of a registry currency (`€`,
 * `£`, `$`) anywhere, a lettered symbol (`zł`, `kr`) or a registry ISO code beside digits. Built
 * from the registry, so a new currency is covered with no edit here. A lettered symbol alone is a
 * word ("L" is a leu), so only its amount form counts.
 */
export const MONEY: RegExp = (() => {
  const symbols = [...currencySymbols()].sort((a, b) => b.length - a.length);
  const signs = symbols.filter((symbol) => !/^\p{L}+$/u.test(symbol));
  const lettered = [
    ...symbols.filter((symbol) => /^\p{L}+$/u.test(symbol)),
    ...CURRENCY_CODES,
  ]
    .map(escapeRegExp)
    .join("|");
  return new RegExp(
    `(?:${signs.map(escapeRegExp).join("|")})|(?<!\\p{L})(?:${lettered})\\s?\\d|\\d\\s?(?:${lettered})(?!\\p{L})`,
    "u",
  );
})();

const ENTITIES: Readonly<Record<string, string>> = {
  "&amp;": "&",
  "&quot;": '"',
  "&#x27;": "'",
  "&#39;": "'",
  "&lt;": "<",
  "&gt;": ">",
  "&nbsp;": " ",
};

export function decode(html: string): string {
  return html.replaceAll(
    /&(?:amp|quot|#x27|#39|lt|gt|nbsp);/gu,
    (entity) => ENTITIES[entity] ?? entity,
  );
}

/** The visible text: scripts, styles and tags removed, entities decoded, spaces collapsed. */
export function textOf(html: string): string {
  return decode(
    html
      .replaceAll(/<script\b[\s\S]*?<\/script>/gu, " ")
      .replaceAll(/<style\b[\s\S]*?<\/style>/gu, " ")
      .replaceAll(/<[^>]+>/gu, " "),
  )
    .replaceAll(/\s+/gu, " ")
    .trim();
}

/** The element that opens at `start`, up to its own close tag (nesting of the same tag counted). */
export function elementAt(html: string, start: number, tag: string): string {
  const pattern = new RegExp(`<${tag}\\b|</${tag}>`, "gu");
  pattern.lastIndex = start;
  let depth = 0;
  for (const match of html.matchAll(pattern)) {
    if ((match.index ?? 0) < start) continue;
    depth += match[0].startsWith("</") ? -1 : 1;
    if (depth === 0) {
      return html.slice(start, (match.index ?? 0) + match[0].length);
    }
  }
  return html.slice(start);
}

/** The first element of `tag` whose opening tag matches `attribute`, or `""`. */
export function firstElement(
  html: string,
  tag: string,
  attribute = "",
): string {
  const open = new RegExp(`<${tag}\\b[^>]*${attribute}[^>]*>`, "u").exec(html);
  return open === null ? "" : elementAt(html, open.index, tag);
}

/** The served document's header (the banner) and `<main>`, the two regions AC-75 scans. */
export function headerAndMain(html: string): {
  readonly header: string;
  readonly main: string;
} {
  return {
    header: firstElement(html, "header", 'role="banner"'),
    main: firstElement(html, "main"),
  };
}

function attribute(tag: string, name: string): string | undefined {
  const match = new RegExp(`\\s${name}="([^"]*)"`, "u").exec(tag);
  return match === null ? undefined : decode(match[1] ?? "");
}

export interface Anchor {
  readonly href: string;
  readonly rel: readonly string[];
  /** The anchor's text with its `aria-label`, for "a link that names its country". */
  readonly text: string;
}

/** Every `<a href>` with its `rel` words and its text. */
export function anchorsIn(html: string): readonly Anchor[] {
  return [...html.matchAll(/<a\b[^>]*>/gu)].flatMap((match) => {
    const open = match[0];
    const href = attribute(open, "href");
    if (href === undefined) return [];
    const body = elementAt(html, match.index ?? 0, "a");
    const label = attribute(open, "aria-label") ?? "";
    return [
      {
        href,
        rel: (attribute(open, "rel") ?? "").split(/\s+/u).filter(Boolean),
        text: `${label} ${textOf(body)}`.trim(),
      },
    ];
  });
}

export interface Form {
  readonly action: string;
  readonly method: string;
  /** The names of its inputs, selects and buttons that submit a value. */
  readonly fields: readonly string[];
  readonly html: string;
}

/** Every `<form>` with its action, method and field names. */
export function formsIn(html: string): readonly Form[] {
  return [...html.matchAll(/<form\b[^>]*>/gu)].map((match) => {
    const body = elementAt(html, match.index ?? 0, "form");
    return {
      action: attribute(match[0], "action") ?? "",
      method: (attribute(match[0], "method") ?? "get").toLowerCase(),
      fields: [
        ...body.matchAll(/<(?:input|select|button|textarea)\b[^>]*>/gu),
      ].flatMap((field) => {
        const name = attribute(field[0], "name");
        return name === undefined ? [] : [name];
      }),
      html: body,
    };
  });
}

/** Every `formaction` on a button or input: a control that posts elsewhere than its form. */
export function formActionsIn(html: string): readonly string[] {
  return [...html.matchAll(/\sformaction="([^"]*)"/gu)].map((m) =>
    decode(m[1] ?? ""),
  );
}

/**
 * The chooser path's segments after `/{locale}/{chooseSegment}` (the `next`, or the path form's
 * `{iso2}/{next}`), or `undefined` when `href` is not a chooser path of this locale.
 */
export function chooserRest(
  locale: LocaleCode,
  href: string,
): readonly string[] | undefined {
  const prefix = `/${locale}/${localeConfig(locale).chooseSegment}`;
  if (
    href !== prefix &&
    !href.startsWith(`${prefix}/`) &&
    !href.startsWith(`${prefix}?`)
  ) {
    return undefined;
  }
  const path = href.slice(prefix.length).split(/[?#]/u)[0] ?? "";
  return path.split("/").filter(Boolean);
}

/** The JSON-LD blocks of a document, parsed. */
export function jsonLdIn(html: string): readonly unknown[] {
  return [
    ...html.matchAll(
      /<script\b[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gu,
    ),
  ].map((match) => JSON.parse(match[1] ?? "null") as unknown);
}

/** Structured-data keys that carry an amount (`Offer`, `AggregateOffer`, a price spec). */
const AMOUNT_KEYS = new Set([
  "offers",
  "price",
  "lowPrice",
  "highPrice",
  "priceCurrency",
  "priceSpecification",
]);

/** Every amount-bearing key or money-shaped string in a JSON-LD value, as `path: value`. */
export function amountsIn(value: unknown, path = "$"): readonly string[] {
  if (typeof value === "string") {
    return MONEY.test(value) ? [`${path}: ${value}`] : [];
  }
  if (Array.isArray(value)) {
    return value.flatMap((item, index) => amountsIn(item, `${path}[${index}]`));
  }
  if (typeof value === "object" && value !== null) {
    return Object.entries(value).flatMap(([key, inner]) =>
      AMOUNT_KEYS.has(key)
        ? [`${path}.${key}`]
        : amountsIn(inner, `${path}.${key}`),
    );
  }
  return [];
}

/** `<meta>` contents (name, property) and the `<title>`: AC-75's "no amount in meta or OG". */
export function headTexts(html: string): readonly string[] {
  const metas = [...html.matchAll(/<meta\b[^>]*>/gu)].flatMap((m) => {
    const content = attribute(m[0], "content");
    return content === undefined ? [] : [content];
  });
  const title = /<title>([\s\S]*?)<\/title>/u.exec(html)?.[1];
  return title === undefined ? metas : [...metas, decode(title)];
}

/** How many times `needle` occurs in `haystack`. */
export function occurrences(haystack: string, needle: string): number {
  return needle === "" ? 0 : haystack.split(needle).length - 1;
}
