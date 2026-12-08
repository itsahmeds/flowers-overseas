/**
 * What the two shop crawls share (`tests/e2e/shop-reachability.spec.ts`, spec 008 AC-21, and
 * `tests/e2e/pdp-reachability.spec.ts`, spec 009 AC-20): one GET that never follows a redirect,
 * one reading of a document's `<a href>`s, and one answer to "which paths would an unpublished
 * link id occupy".
 */
import type { APIRequestContext } from "@playwright/test";

import {
  SITE_LINKS,
  type SiteLink,
  isPublished,
} from "../../src/config/site-links.ts";
// By path and not through the barrel: `@/modules/i18n`'s index re-exports the suggestion banner's
// `next/dynamic` loader, which Playwright's ESM loader cannot resolve outside the Next build.
import { localePath } from "../../src/modules/i18n/routing.ts";

/** One row of `tests/fixtures/shop/listing-urls.json`. */
export interface ListingUrl {
  readonly pageType: string;
  readonly path: string;
}

/**
 * Every URL an **unpublished** link id would occupy, in one locale.
 *
 * A `route` target occupies one path. A `listing` **family** occupies every member of its page
 * type in the existence set, which is the whole reason a family is its own target kind: the
 * permission is over a set, so the prohibition has to be too. A `pending` target has no route
 * shape at all and therefore no path anything could link to.
 */
export function unpublishedPaths(
  locale: string,
  listingPages: readonly ListingUrl[],
): ReadonlySet<string> {
  const paths = new Set<string>();
  for (const link of SITE_LINKS as readonly SiteLink[]) {
    if (isPublished(link.id)) continue;
    if (link.target.kind === "route") {
      paths.add(localePath(locale, link.target.pageType));
      continue;
    }
    if (link.target.kind === "listing") {
      const pageType = link.target.pageType;
      for (const page of listingPages) {
        if (page.pageType === pageType) paths.add(page.path);
      }
    }
  }
  return paths;
}

/** The `<a href>`s of a served document, exactly as written. */
export function hrefsIn(html: string): readonly string[] {
  return [...html.matchAll(/<a\b[^>]*\shref="([^"]*)"/gu)].map(
    (match) => match[1] ?? "",
  );
}

export interface Fetched {
  readonly status: number;
  /** The document's HTML when it answered 200 as `text/html`, otherwise `""`. */
  readonly html: string;
}

/** One GET, never following a redirect: a 308 to a trailing slash is a failure, not a hop. */
export async function getPage(
  request: APIRequestContext,
  path: string,
): Promise<Fetched> {
  const response = await request.get(path, { maxRedirects: 0 });
  const status = response.status();
  const type = response.headers()["content-type"] ?? "";
  return {
    status,
    html:
      status === 200 && type.includes("text/html") ? await response.text() : "",
  };
}
