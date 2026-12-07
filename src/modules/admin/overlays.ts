/**
 * The locale and site-link switches' server half (spec 012b §2.9, AC-34, AC-35; TASK-304).
 *
 *  - `readSiteOverlay` / `refreshSiteOverlay` read the global rows of the `locale.*` and `link.*`
 *    keys (`SITE_OVERLAY_QUERY`) and install them (`src/config/site-overlays.ts`), so the locale
 *    registry's `shown` and `isPublished()` answer the admin's decision synchronously.
 *  - `primeSiteOverlay` does that once at boot (`instrumentation.ts`) wherever the deployment
 *    reads the database (`cmsSourceFor()`, the country registry's rule); elsewhere the files decide.
 *  - `linkTargetPaths` lists the URLs a link points at in every routable locale, and
 *    `linkTargetMissing` is the `/admin/flags` readiness of a `link.{id}` turned on: refused while
 *    none of them is a page now (`existsNow`: the database and the running manifest).
 *  - `siteOverlayTags` is what a switch purges: every document that prints the language switcher,
 *    hreflang or a chrome link and that `invalidate()` can name, and the sitemaps.
 */
import { sql } from "drizzle-orm";

import { COUNTRY_CODES, cmsSourceFor, isCountryIso2 } from "@/config/countries";
import {
  LINK_FLAG_PREFIX,
  LOCALE_FLAG_PREFIX,
  SITE_OVERLAY_QUERY,
  type SiteOverlay,
  installSiteOverlay,
  siteOverlayFromRows,
} from "@/config/site-overlays";
import { type SiteLink, isSiteLinkId, siteLink } from "@/config/site-links";
import { buildDatabaseConfigured } from "@/lib/build-login";
import {
  REVIEWS_CACHE_TAG,
  REVIEWS_INFO_CACHE_TAG,
  SITEMAP_CACHE_TAG,
  homeCacheTag,
  hubCacheTag,
} from "@/lib/cache";
import { type DbTransaction, withSystemContext } from "@/lib/db";
import {
  CacheEntitySchema,
  cacheTagsFor,
  existsNow,
  listProductPages,
  listingPages,
} from "@/modules/catalog";
import {
  blogIndexExists,
  blogIndexPath,
  infoPageExists,
  infoPagePath,
} from "@/modules/content";
import { listCorridorPages } from "@/modules/geo";
import { localePath, routableLocaleCodes } from "@/modules/i18n";
import { TRUST_CACHE_TAG } from "@/config/trust";

/** Whether `key` is a switch of one of the two families. */
export function isSiteOverlayKey(key: string): boolean {
  return key.startsWith(LOCALE_FLAG_PREFIX) || key.startsWith(LINK_FLAG_PREFIX);
}

/** The switch rows, read in the transaction `db` is bound to. */
export async function readSiteOverlay(db: DbTransaction): Promise<SiteOverlay> {
  const rows: unknown = await db.execute(sql.raw(SITE_OVERLAY_QUERY));
  return siteOverlayFromRows(rows as readonly unknown[]);
}

/** Read the switch rows and install them for this process. */
export async function refreshSiteOverlay(
  read: () => Promise<SiteOverlay> = () =>
    withSystemContext("flags.read", readSiteOverlay),
): Promise<SiteOverlay> {
  const overlay = await read();
  installSiteOverlay(overlay);
  return overlay;
}

/** Install the switches at boot where the deployment reads the database; true when it did. */
export async function primeSiteOverlay(
  environment: Readonly<Record<string, string | undefined>> = process.env,
  read?: () => Promise<SiteOverlay>,
): Promise<boolean> {
  const source = cmsSourceFor(
    environment["APP_ENV"] ?? "",
    buildDatabaseConfigured(environment),
  );
  if (source !== "database") return false;
  await refreshSiteOverlay(read);
  return true;
}

/** The URLs `link` points at, in every routable locale; none for a `pending` target. */
export async function linkTargetPaths(
  link: SiteLink,
): Promise<readonly string[]> {
  const locales = routableLocaleCodes();
  const target = link.target;
  switch (target.kind) {
    case "route":
      // The product link is permission to link into every product page, not one URL.
      if (target.pageType === "product") {
        return (await listProductPages()).map((page) => page.path);
      }
      return locales.map((locale) => localePath(locale, target.pageType));
    case "corridor":
      return listCorridorPages()
        .filter((page) => page.iso2 === target.iso2)
        .map((page) => localePath(page.locale, "destinations", page.slug));
    case "listing":
      return (await listingPages())
        .filter((page) => page.pageType === target.pageType)
        .map((page) => page.path);
    case "listingPage":
      return (await listingPages())
        .filter(
          (page) =>
            page.pageType === target.pageType &&
            page.entityKey === target.entityKey &&
            page.countryIso === target.countryIso,
        )
        .map((page) => page.path);
    case "infoPage":
      return locales
        .filter((locale) => infoPageExists(target.page, locale))
        .map((locale) => infoPagePath(target.page, locale));
    case "transactional":
      return locales.map((locale) => localePath(locale, "home", target.page));
    case "blogIndex": {
      const paths: string[] = [];
      for (const locale of locales) {
        if (await blogIndexExists(locale)) paths.push(blogIndexPath(locale));
      }
      return paths;
    }
    case "pending":
      return [];
  }
}

/** Whether some URL of `link` is a page now. */
export async function linkTargetExists(link: SiteLink): Promise<boolean> {
  for (const path of await linkTargetPaths(link)) {
    if (await existsNow(path)) return true;
  }
  return false;
}

/** The refusal reason `toggleFlag` gives a `link.{id}` turned on whose page does not exist. */
export const LINK_TARGET_MISSING = "link.target_missing";

/**
 * What is missing before switch `key` may turn on: for a link, its page (AC-35). A locale switch
 * needs nothing: its routes exist whatever `shown` says.
 */
export async function siteOverlayMissing(
  key: string,
  exists: (link: SiteLink) => Promise<boolean> = linkTargetExists,
): Promise<readonly string[]> {
  if (!key.startsWith(LINK_FLAG_PREFIX)) return [];
  const id = key.slice(LINK_FLAG_PREFIX.length);
  if (!isSiteLinkId(id)) return [LINK_TARGET_MISSING];
  return (await exists(siteLink(id))) ? [] : [LINK_TARGET_MISSING];
}

/**
 * The tags a switch purges (§5.4 has no row for it, so the widest set `invalidate()` resolves):
 * every routable locale's home and hub, every destination's `country:{iso2}` (its corridor pages,
 * its listings and product pages, the business page), the trust points, the reviews pages, and the
 * sitemaps. Other documents follow on their own revalidate.
 */
export function siteOverlayTags(): readonly string[] {
  const countries = COUNTRY_CODES.filter(isCountryIso2).flatMap((iso2) =>
    cacheTagsFor(
      CacheEntitySchema.parse({ kind: "country", countryIso: iso2 }),
    ),
  );
  return [
    ...new Set([
      ...routableLocaleCodes().flatMap((locale) => [
        homeCacheTag(locale),
        hubCacheTag(locale),
      ]),
      ...countries,
      TRUST_CACHE_TAG,
      REVIEWS_CACHE_TAG,
      REVIEWS_INFO_CACHE_TAG,
      SITEMAP_CACHE_TAG,
    ]),
  ];
}
