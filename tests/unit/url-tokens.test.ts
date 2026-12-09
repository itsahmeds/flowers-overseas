/**
 * Tokens never leave in a URL (spec 018 §8, §11; AC-14; T-14; TASK-339).
 *
 *  - `scrubUrlTokens` replaces the tracking link's path token and a signed link's `?t=` value with
 *    `:token`, and leaves the lookup page and other queries alone.
 *  - **GA4:** the consent bootstrap, run as the browser runs it (a `vm` context with a
 *    `location`, `document.currentScript` and the `data-fo-ga4` attribute), queues `config` with
 *    `page_location` scrubbed, for a token in the path and in `?t=`.
 *  - **Sentry:** `beforeSend` removes the token from `request.url`, drops the query string, and
 *    scrubs every breadcrumb URL (a navigation's `from`/`to`, a fetch's `url`) and the
 *    transaction name.
 */
import { readdirSync } from "node:fs";
import { resolve } from "node:path";
import { runInNewContext } from "node:vm";

import { describe, expect, it } from "vitest";

import {
  CONSENT_BOOTSTRAP_SCRIPT,
  GA4_ID_ATTRIBUTE,
} from "../../src/lib/consent-bootstrap.ts";
import { PRIVATE_ROUTES } from "../../src/config/analytics.ts";
import { launchLocales } from "../../src/config/locales.ts";
import { beforeSend } from "../../src/lib/sentry.ts";
import {
  TOKEN_PATH_ROUTES,
  redactPath,
  scrubUrlTokens,
} from "../../src/lib/url-tokens.ts";
import {
  isPrivateLocation,
  sanitisePageLocation,
} from "../../src/modules/analytics/location.ts";

const TOKEN =
  "eyJwIjoiQWJDZEVmR2hJaktsTW5PcFFyU3RVdiIsInYiOjF9.Zm9vYmFyYmF6cXV4";
const INVOICE_TOKEN = "eyJpIjoxfQ.cXV4cXV4cXV4";
const TRACK = `https://flowersoverseas.com/en-gb/track/${TOKEN}`;
const INVOICE = `https://flowersoverseas.com/en-gb/account/invoices/9f1c?t=${INVOICE_TOKEN}&download=1`;

describe("scrubUrlTokens", () => {
  it.each([
    [TRACK, "https://flowersoverseas.com/en-gb/track/:token"],
    [`${TRACK}/photo`, "https://flowersoverseas.com/en-gb/track/:token/photo"],
    [
      `/pl/track/${TOKEN}/calendar.ics?x=1#top`,
      "/pl/track/:token/calendar.ics?x=1#top",
    ],
    [
      INVOICE,
      "https://flowersoverseas.com/en-gb/account/invoices/9f1c?t=:token&download=1",
    ],
    [`/en/x?a=1&t=${INVOICE_TOKEN}`, "/en/x?a=1&t=:token"],
  ])("scrubs %s", (input, expected) => {
    expect(scrubUrlTokens(input)).toBe(expected);
  });

  it.each([
    "https://flowersoverseas.com/en-gb/track",
    "https://flowersoverseas.com/en-gb/track?sent=1",
    "/en-gb/send-flowers-to/poland?to=1&utm=t",
  ])("leaves %s alone", (input) => {
    expect(scrubUrlTokens(input)).toBe(input);
  });
});

/** Runs the bootstrap as a page at `href` with a measurement id; returns what it queued. */
function bootstrapAt(href: string): unknown[][] {
  const window: { dataLayer?: unknown[] } = {};
  const context = {
    window,
    location: { href },
    document: {
      currentScript: {
        getAttribute: (name: string) =>
          name === GA4_ID_ATTRIBUTE ? "G-TESTID1234" : null,
      },
    },
    Date,
  };
  runInNewContext(CONSENT_BOOTSTRAP_SCRIPT, context);
  return (window.dataLayer ?? []).map((entry) =>
    Array.from(entry as ArrayLike<unknown>),
  );
}

describe("GA4 page_location (AC-14)", () => {
  // Since spec 023 (TASK-492) the bootstrap queues no `config` before a grant; the deferred
  // loader sends `sanitisePageLocation()` of the address, which absorbed the token rewrite
  // (`src/modules/analytics/location.ts`; TASK-522).
  it.each([
    [TRACK, "https://flowersoverseas.com/en-gb/track/:token"],
    [`${TRACK}/photo`, "https://flowersoverseas.com/en-gb/track/:token/photo"],
    // Spec 023 AC-7 (TASK-492): the invoice id is a private segment, and only `step` and the
    // `utm_*` keys survive in the query, so `t=` and `sent=` never leave the browser.
    [INVOICE, "https://flowersoverseas.com/en-gb/account/invoices/:invoice"],
    [
      "https://flowersoverseas.com/en-gb/track?sent=1",
      "https://flowersoverseas.com/en-gb/track",
    ],
  ])("sends %s as page_location %s", (href, expected) => {
    expect(sanitisePageLocation(href)).toBe(expected);
    expect(sanitisePageLocation(href)).not.toContain(TOKEN);
    expect(sanitisePageLocation(href)).not.toContain(INVOICE_TOKEN);
  });

  it("queues no config, and so no address, before a grant", () => {
    expect(bootstrapAt(TRACK).filter((entry) => entry[0] === "config")).toEqual(
      [],
    );
    expect(JSON.stringify(bootstrapAt(TRACK))).not.toContain(TOKEN);
  });
});

describe("Sentry beforeSend (AC-14)", () => {
  it("removes the token from the URL, the query string, the breadcrumbs and the transaction", () => {
    const event = beforeSend({
      request: {
        url: `${TRACK}?t=${INVOICE_TOKEN}`,
        query_string: `t=${INVOICE_TOKEN}`,
        method: "GET",
      },
      transaction: `GET /en-gb/track/${TOKEN}`,
      breadcrumbs: [
        {
          category: "navigation",
          data: { from: "/en-gb", to: `/en-gb/track/${TOKEN}` },
        },
        {
          category: "fetch",
          data: { url: `${TRACK}/photo`, method: "GET" },
        },
        { category: "fetch", data: { url: INVOICE } },
      ],
    });
    const serialised = JSON.stringify(event);
    expect(serialised).not.toContain(TOKEN);
    expect(serialised).not.toContain(INVOICE_TOKEN);
    expect(event.request?.url).toBe(
      "https://flowersoverseas.com/en-gb/track/:token?t=:token",
    );
    expect(event.request).not.toHaveProperty("query_string");
    expect(event["transaction"]).toBe("GET /en-gb/track/:token");
    expect(
      (event.breadcrumbs as { data: Record<string, string> }[])[0]?.data["to"],
    ).toBe("/en-gb/track/:token");
  });
});

/**
 * Every bearer link in a path (spec 018 §5 "Analytics and logs" L292, AC-32, C.10; spec 050 AC-42;
 * TASK-589, findings SEC-1 and SEC-2): the proxy's logged path, Sentry's URLs and GA4's
 * `page_location` carry the route's placeholder, never the token.
 */
const SECRET = "Zx9yW8vU7tS6rQ5pO4nM3lK2jI1hG0fE_-AbCd";
const CODE = "K7M2Q9XD";

/** Each token route as a path with `SECRET`/`CODE`, and the one path the scrubber must give back. */
const TOKEN_PATHS: readonly (readonly [string, string])[] =
  launchLocales.flatMap((locale) => [
    [`/${locale}/track/${SECRET}`, `/${locale}/track/:token`],
    [`/${locale}/track/${SECRET}/photo`, `/${locale}/track/:token/photo`],
    [`/${locale}/plan/${SECRET}`, `/${locale}/plan/:token`],
    [`/${locale}/review/${SECRET}`, `/${locale}/review/:token`],
    [`/${locale}/review/${SECRET}/stop`, `/${locale}/review/:token/stop`],
    [`/${locale}/basket/restore/${SECRET}`, `/${locale}/basket/restore/:token`],
    [
      `/${locale}/basket/unsubscribe/${SECRET}`,
      `/${locale}/basket/unsubscribe/:token`,
    ],
    [`/${locale}/invite/${CODE}`, `/${locale}/invite/[redacted]`],
    [`/${locale}/r/${CODE}`, `/${locale}/r/:code`],
  ]);

describe("every path token, in every launch locale (TASK-589)", () => {
  it("covers at least the four launch locales", () => {
    expect(launchLocales.length).toBeGreaterThanOrEqual(4);
  });

  it.each([
    ...TOKEN_PATHS,
    [
      `/api/basket-reminders/unsubscribe/${SECRET}`,
      "/api/basket-reminders/unsubscribe/:token",
    ] as const,
  ])("redactPath(%s) is %s", (input, expected) => {
    expect(redactPath(input)).toBe(expected);
    expect(scrubUrlTokens(`https://flowersoverseas.com${input}`)).toBe(
      `https://flowersoverseas.com${expected}`,
    );
  });

  it.each([
    [`/en/review/${SECRET}/`, "/en/review/:token/"],
    [`/en/plan/${SECRET}?x=1#top`, "/en/plan/:token?x=1#top"],
    // Percent-encoded: a slash, a letter of the route, and a double-encoded slash.
    [`/en/review%2F${SECRET}`, "/en/review/:token"],
    [`/en/%72eview/${SECRET}`, "/en/review/:token"],
    [`/en/plan%252F${SECRET}`, "/en/plan/:token"],
    // Upper case, as a mangled email client may send it.
    [`/en/TRACK/${SECRET}`, "/en/TRACK/:token"],
    // A route inside another path is still a token route.
    [
      `/en/track/${SECRET}/x/review/${SECRET}`,
      "/en/track/:token/x/review/:token",
    ],
  ])("redactPath(%s) is %s", (input, expected) => {
    expect(redactPath(input)).toBe(expected);
  });

  it("leaves the plan page's own literal children alone", () => {
    expect(redactPath("/en/plan/cancel")).toBe("/en/plan/cancel");
    expect(redactPath("/en/plan/cancel/done")).toBe("/en/plan/cancel/done");
  });

  it.each([
    "/en/reviews",
    `/en/reviews/${SECRET}`,
    `/en/tracking/${SECRET}`,
    `/en/xtrack/${SECRET}`,
    `/en/planner/${SECRET}`,
    "/en/basket",
    "/en/basket/restore",
    "/en/track",
    "/en/track/",
    "/pl/kwiaty-%C5%82%C3%B3d%C5%BA",
    "/en/a%ZZb",
  ])("leaves %s, which only looks like a token route, as it was", (input) => {
    expect(redactPath(input)).toBe(input);
  });

  it("scrubs a path token and a query token in one URL", () => {
    expect(
      scrubUrlTokens(
        `https://flowersoverseas.com/en/review/${SECRET}?t=${SECRET}&x=1`,
      ),
    ).toBe("https://flowersoverseas.com/en/review/:token?t=:token&x=1");
  });

  it("scrubs a token on a very long path in linear time", () => {
    const long = `/en/${"a/".repeat(50_000)}review/${SECRET}/${"b".repeat(100_000)}`;
    const started = performance.now();
    const out = redactPath(long);
    expect(performance.now() - started).toBeLessThan(500);
    expect(out).not.toContain(SECRET);
    expect(out.endsWith("/review/:token/" + "b".repeat(100_000))).toBe(true);
  });

  it("names every [token] and [code] route folder under the locale and the API", () => {
    const app = resolve(import.meta.dirname, "../../src/app");
    const routes = new Set(
      (readdirSync(app, { recursive: true }) as string[])
        .map((path) => path.split(/[\\/]/u))
        .filter((parts) => /^\[(token|code)\]$/u.test(parts.at(-1) ?? ""))
        .filter((parts) => parts[0] !== "admin")
        .map((parts) =>
          parts
            .filter(
              (part) =>
                part !== "[locale]" &&
                !part.startsWith("(") &&
                !part.startsWith("@"),
            )
            .map((part) => part.replace(/^\[(\w+)\]$/u, ":$1"))
            .join("/"),
        ),
    );
    const listed = TOKEN_PATH_ROUTES.map((route) => route.segments.join("/"));
    expect(routes.size).toBeGreaterThanOrEqual(6);
    for (const route of routes) expect(listed).toContain(route);
  });
});

describe("GA4 page_location for review and plan links (TASK-589, SEC-2)", () => {
  it("keeps every bearer link route private", () => {
    const privateRoutes = PRIVATE_ROUTES.map((route) => route.join("/"));
    for (const route of TOKEN_PATH_ROUTES) {
      expect(privateRoutes).toContain(route.segments.join("/"));
    }
  });

  it.each([
    [
      `https://flowersoverseas.com/en/review/${SECRET}`,
      "https://flowersoverseas.com/en/review/:token",
    ],
    [
      `https://flowersoverseas.com/de/review/${SECRET}/stop`,
      "https://flowersoverseas.com/de/review/:token/stop",
    ],
    [
      `https://flowersoverseas.com/pl/plan/${SECRET}?utm_source=email`,
      "https://flowersoverseas.com/pl/plan/:token?utm_source=email",
    ],
  ])("sends %s as %s, and as a private page", (href, expected) => {
    expect(sanitisePageLocation(href)).toBe(expected);
    expect(isPrivateLocation(href)).toBe(true);
  });
});

describe("Sentry beforeSend for every path token (TASK-589, SEC-2)", () => {
  it.each([
    [`/en/review/${SECRET}`, "/en/review/:token"],
    [`/en/plan/${SECRET}`, "/en/plan/:token"],
    [`/en/basket/restore/${SECRET}`, "/en/basket/restore/:token"],
    [
      `/api/basket-reminders/unsubscribe/${SECRET}`,
      "/api/basket-reminders/unsubscribe/:token",
    ],
  ])("sends %s as %s", (path, expected) => {
    const event = beforeSend({
      request: { url: `https://flowersoverseas.com${path}`, method: "GET" },
      transaction: `GET ${path}`,
      breadcrumbs: [
        { category: "navigation", data: { from: "/en", to: path } },
      ],
    });
    expect(event.request?.url).toBe(`https://flowersoverseas.com${expected}`);
    expect(event["transaction"]).toBe(`GET ${expected}`);
    expect(JSON.stringify(event)).not.toContain(SECRET);
  });
});
