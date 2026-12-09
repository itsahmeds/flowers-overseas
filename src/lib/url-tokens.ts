/**
 * The token scrubber for URLs that leave the process (spec 018 §5 "Analytics and logs", §8, §11;
 * AC-14, AC-32, C.10; spec 050 AC-42; TASK-339, TASK-589).
 *
 * Two kinds of URL carry a credential: the bearer links whose token or code is a path segment
 * (`TOKEN_PATH_ROUTES`: tracking, plan, review, basket restore and unsubscribe, invite, referral),
 * and the signed links whose token rides in `?t=` (the invoice link, `account/invoices/{id}?t=…`).
 * No token may reach a log line, GA4's `page_location` or a Sentry event:
 *
 *  - `scrubUrlTokens(text)`, used by `beforeSend` (`./sentry.ts`) on `request.url`, the
 *    breadcrumbs and the transaction name;
 *  - `redactPath(path)`, the path the request logger writes (`src/proxy.ts`);
 *  - `PRIVATE_ROUTES` (`src/config/analytics.ts`), GA4's `page_location` rewrite, built from
 *    `TOKEN_PATH_ROUTES` so the three cannot drift.
 *
 * Plain Node and browser-safe: no Next, no React, no import, because GA4's location sanitiser runs
 * it in the browser.
 */

/**
 * One bearer link in a path: its literal segments, then the one parameter segment that carries
 * the token (`:token` or `:code`), matched case-insensitively wherever the literal segments start
 * a segment. `placeholder` replaces the token in logs and Sentry; `pages` are real pages that sit
 * where a token would (`/{locale}/plan/cancel`), left as they are.
 */
export interface TokenPathRoute {
  readonly segments: readonly [string, ...string[]];
  readonly placeholder: string;
  readonly pages: readonly string[];
}

/** What a token is replaced with. */
export const TOKEN_PLACEHOLDER = ":token";

/** What the Measurement Protocol secret and an invite code are replaced with. */
export const API_SECRET_PLACEHOLDER = "[redacted]";

/**
 * Every route whose path carries a bearer token or code (each `[token]` and `[code]` folder under
 * `src/app/[locale]` and `src/app/api`, pinned by `tests/unit/url-tokens.test.ts`), plus `/r/`,
 * GA4's referral path. The invite code reads `[redacted]` (spec 050 AC-42).
 */
export const TOKEN_PATH_ROUTES: readonly TokenPathRoute[] = [
  { segments: ["track", ":token"], placeholder: TOKEN_PLACEHOLDER, pages: [] },
  {
    segments: ["plan", ":token"],
    placeholder: TOKEN_PLACEHOLDER,
    pages: ["cancel"],
  },
  { segments: ["review", ":token"], placeholder: TOKEN_PLACEHOLDER, pages: [] },
  {
    segments: ["basket", "restore", ":token"],
    placeholder: TOKEN_PLACEHOLDER,
    pages: [],
  },
  {
    segments: ["basket", "unsubscribe", ":token"],
    placeholder: TOKEN_PLACEHOLDER,
    pages: [],
  },
  {
    segments: ["api", "basket-reminders", "unsubscribe", ":token"],
    placeholder: TOKEN_PLACEHOLDER,
    pages: [],
  },
  {
    segments: ["invite", ":code"],
    placeholder: API_SECRET_PLACEHOLDER,
    pages: [],
  },
  { segments: ["r", ":code"], placeholder: ":code", pages: [] },
];

/**
 * A route's pattern: `/` plus its literal segments, then the token up to the next `/`, `?`, `#`
 * or space. A real page in `pages` is left alone. One literal prefix and one character class, so
 * the match is linear in the text's length.
 */
function routePattern(route: TokenPathRoute): RegExp {
  const literals = route.segments.slice(0, -1).join("/");
  const pages = route.pages.map((page) => `${page}(?:[/?#\\s]|$)`).join("|");
  const notAPage = pages === "" ? "" : `(?!${pages})`;
  return new RegExp(`(/${literals}/)${notAPage}[^/?#\\s]+`, "giu");
}

const PATH_TOKEN_PATTERNS: readonly (readonly [RegExp, string])[] =
  TOKEN_PATH_ROUTES.map((route) => [routePattern(route), route.placeholder]);

/** `text` with the token of every `TOKEN_PATH_ROUTES` path replaced by the route's placeholder. */
export function scrubPathTokens(text: string): string {
  return PATH_TOKEN_PATTERNS.reduce(
    (out, [pattern, placeholder]) => out.replace(pattern, `$1${placeholder}`),
    text,
  );
}

/** At most this many rounds of percent-decoding (`%252F` is two). */
const DECODE_ROUNDS = 3;

/** `path` percent-decoded until it stops changing, or as it was when it is malformed. */
function decodedPath(path: string): string {
  let current = path;
  for (let round = 0; round < DECODE_ROUNDS; round++) {
    let next: string;
    try {
      next = decodeURIComponent(current);
    } catch {
      return current;
    }
    if (next === current) return current;
    current = next;
  }
  return current;
}

/**
 * The path the request logger may write (spec 018 C.10, TASK-589): `path` with every bearer token
 * replaced, also when the route is hidden behind percent-encoding (`/en/review%2F{token}`), in
 * which case the decoded, scrubbed path is logged. Any other path is returned unchanged.
 */
export function redactPath(path: string): string {
  const scrubbed = scrubPathTokens(path);
  if (scrubbed !== path) return scrubbed;
  const decoded = decodedPath(path);
  const scrubbedDecoded = scrubPathTokens(decoded);
  return scrubbedDecoded === decoded ? path : scrubbedDecoded;
}

/** `?t={token}` or `&t={token}`: the value of a `t` query parameter. */
export const QUERY_TOKEN = /([?&]t=)[^&#]*/g;

/**
 * `api_secret={secret}`: the GA4 Measurement Protocol secret in the collection URL (spec 023 §8
 * "Logs and PII", AC-28; TASK-491). Not used by the consent bootstrap.
 */
export const API_SECRET_PARAM = /((?:^|[?&])api_secret=)[^&#\s]*/g;

/**
 * `text` with every path token replaced by its route's placeholder (`scrubPathTokens`), every `t`
 * query value by `:token` and every `api_secret` query value by `[redacted]`.
 */
export function scrubUrlTokens(text: string): string {
  return scrubPathTokens(text)
    .replace(QUERY_TOKEN, `$1${TOKEN_PLACEHOLDER}`)
    .replace(API_SECRET_PARAM, `$1${API_SECRET_PLACEHOLDER}`);
}

/**
 * `?q={words}`, `&q={words}` or a bare `q={words}` at the start of a string (a span's `url.query`):
 * the value of a `q` query parameter, the site search's words (spec
 * 045 §2.8, AC-23; TASK-403). A buyer may type a name, an address or a phone number into it, so a
 * URL that leaves the process for Sentry carries `q=:q` instead (`scrubSearchTerms`, used by
 * `beforeSend` and `beforeBreadcrumb` in `./sentry.ts`). GA4's `page_location` drops a search
 * address's whole query string instead (`searchLocationPattern`, `./search-routes.ts`).
 */
export const QUERY_SEARCH_TERM = /((?:^|[?&])q=)[^&#]*/g;

/** What the search words are replaced with. */
export const SEARCH_TERM_PLACEHOLDER = ":q";

/** `text` with every `q` query value replaced by `:q`. */
export function scrubSearchTerms(text: string): string {
  return text.replace(QUERY_SEARCH_TERM, `$1${SEARCH_TERM_PLACEHOLDER}`);
}
