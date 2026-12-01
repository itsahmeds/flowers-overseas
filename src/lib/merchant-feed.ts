/**
 * The Google Merchant feed's reads outside the catalogue (spec 046 §5.2, §11, AC-3, AC-5, AC-15;
 * TASK-453): the country's `merchant.google_feed` flag, whether a buyer there can really pay
 * (checkout's own one decision, `currentCheckoutMode()`, is `live`), and the legal names and
 * codes of every non-demo florist. `catalog/merchantFeed.ts` takes them as data, so the route and
 * the admin preview read them once, here, the same way.
 *
 * "Can really pay" is checkout's `live` mode: the country's checkout open and the demo guard off
 * (spec 046 predicate term 3), plus legal readiness and a registered live payment step, without
 * which a buyer cannot pay either. Only checkout's mode file reads its flags (spec 010 AC-1).
 */
import { ne } from "drizzle-orm";

import { isCountryIso2 } from "@/config/countries";
import { isLocaleCode } from "@/config/locales";
import {
  type GoogleFeedBuild,
  type GoogleFeedOptions,
  buildGoogleFeed,
  eligibleFeedKeys,
  previewGoogleFeed,
} from "@/modules/catalog";
import { currentCheckoutMode } from "@/modules/checkout";
import { type DeploymentDescriptor, GoogleFeedKeySchema } from "@/modules/seo";

import { fulfillmentPartner } from "../../db/schema/partners";
import { withSystemContext } from "./db";
import { isEnabled } from "./flags";
import { logger } from "./logger";

/** The feed response's headers (AC-1): XML, never indexed itself, an hour at the edge. */
export const GOOGLE_FEED_HEADERS = {
  "content-type": "application/xml; charset=utf-8",
  "x-robots-tag": "noindex",
  "cache-control": "public, s-maxage=3600",
} as const;

/** The flag a missing `feature_flag` row reads as: off, so no listing reaches Google by accident. */
async function feedFlagOn(iso2: string): Promise<boolean> {
  try {
    return await isEnabled("merchant.google_feed", {
      kind: "country",
      ref: iso2,
    });
  } catch (error) {
    if (error instanceof Error && error.name === "FlagNotSeededError") {
      return false;
    }
    throw error;
  }
}

/** Legal names and codes of every non-demo florist (AC-15). */
async function floristTerms(): Promise<readonly string[]> {
  const rows = await withSystemContext("merchant.feed", (db) =>
    db
      .select({
        code: fulfillmentPartner.code,
        legalName: fulfillmentPartner.legalName,
      })
      .from(fulfillmentPartner)
      .where(ne(fulfillmentPartner.status, "demo")),
  );
  return rows.flatMap((row) => [row.legalName, row.code]);
}

/**
 * Everything `buildGoogleFeed()` and `previewGoogleFeed()` take, read for one eligible feed key;
 * `undefined`, with nothing read, for a malformed or ineligible one.
 */
export async function googleFeedOptions(
  feedKey: string,
  deployment: DeploymentDescriptor,
): Promise<GoogleFeedOptions | undefined> {
  const parsed = GoogleFeedKeySchema.safeParse(feedKey);
  if (!parsed.success || !(await eligibleFeedKeys()).includes(feedKey)) {
    return undefined;
  }
  const { iso2, locale } = parsed.data;
  if (!isCountryIso2(iso2) || !isLocaleCode(locale)) return undefined;
  const [feedOn, mode, terms] = await Promise.all([
    feedFlagOn(iso2),
    currentCheckoutMode({ countryIso: iso2, locale }),
    floristTerms(),
  ]);
  return {
    deployment,
    flags: { feedOn, checkoutReal: mode === "live" },
    floristTerms: terms,
  };
}

/** The `merchant.feed.built` line (§11): key, counts per reason, duration. No URL, no copy. */
function logBuilt(build: GoogleFeedBuild, startedAt: number): void {
  const excluded: Record<string, number> = {};
  for (const exclusion of build.exclusions) {
    excluded[exclusion.reason] = (excluded[exclusion.reason] ?? 0) + 1;
  }
  logger.info(
    {
      feed_key: build.feedKey,
      items: build.items.length,
      excluded,
      closed_by: build.closedBy,
      duration_ms: Date.now() - startedAt,
      preview: build.preview,
    },
    "merchant.feed.built",
  );
}

/** The public feed of `feedKey`, or `undefined` for a malformed or ineligible key (404). */
export async function servedGoogleFeed(
  feedKey: string,
  deployment: DeploymentDescriptor,
): Promise<GoogleFeedBuild | undefined> {
  const startedAt = Date.now();
  const options = await googleFeedOptions(feedKey, deployment);
  if (options === undefined) return undefined;
  const build = await buildGoogleFeed(feedKey, options);
  if (build !== undefined) logBuilt(build, startedAt);
  return build;
}

/** One feed as `/admin/feeds` shows it: what Google receives now, and the labelled preview. */
export interface AdminGoogleFeed {
  readonly served: GoogleFeedBuild;
  readonly preview: GoogleFeedBuild;
}

/**
 * The served feed and the preview of `feedKey` from one read of its options (spec 046 §5.3,
 * TASK-455), or `undefined` for a malformed or ineligible key (the page's 404). The served build
 * skips every product while a whole-feed gate is closed, so it costs a product loop only when the
 * feed is really live.
 */
export async function adminGoogleFeed(
  feedKey: string,
  deployment: DeploymentDescriptor,
): Promise<AdminGoogleFeed | undefined> {
  const startedAt = Date.now();
  const options = await googleFeedOptions(feedKey, deployment);
  if (options === undefined) return undefined;
  const [served, preview] = await Promise.all([
    buildGoogleFeed(feedKey, options),
    previewGoogleFeed(feedKey, options),
  ]);
  if (served === undefined || preview === undefined) return undefined;
  logBuilt(preview, startedAt);
  return { served, preview };
}
