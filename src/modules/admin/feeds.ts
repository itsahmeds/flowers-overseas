/**
 * @purpose The Google feeds pages' reads: every eligible feed's served and preview builds, its gates and its daily parity runs
 * @spec 046
 *
 * Spec 046 §5.3, AC-22 (artboards `admin-feeds-*` and `admin-feed-detail-*`; TASK-455). Read only:
 * the builds come from `adminGoogleFeed()` (`src/lib/merchant-feed.ts`), the same options the
 * public route reads, and the runs from `merchant_feed_check` under an admin context (the table's
 * admin `SELECT` policy). Each run row is parsed at this boundary, its `mismatches` included, so
 * the pages render only the shape §5.1 defines: product identifiers and public values.
 */
import { desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";

import { merchantFeedCheck } from "../../../db/schema/ops";
import { isCountryIso2 } from "@/config/countries";
import { isLocaleCode, type LocaleCode, localeConfig } from "@/config/locales";
import type { DbActor } from "@/lib/db";
import { type AdminGoogleFeed, adminGoogleFeed } from "@/lib/merchant-feed";
import { eligibleFeedKeys } from "@/modules/catalog";
import {
  type DeploymentDescriptor,
  FeedMismatchSchema,
  GoogleFeedKeySchema,
  isIndexingEnvironment,
} from "@/modules/seo";

import { type AdminRunner, adminRunner } from "./users";

/** The audit action of the two pages' reads. */
export const FEEDS_READ_ACTION = "feeds.view";

/** The detail page lists this many runs, newest first (§5.3). */
export const FEED_RUNS_SHOWN = 14;

export const feedRunStatuses = [
  "running",
  "passed",
  "failed",
  "error",
] as const;
export type FeedRunStatus = (typeof feedRunStatuses)[number];

/** One `merchant_feed_check` row as the pages read it. */
export const FeedRunSchema = z
  .object({
    id: z.uuid(),
    feedKey: z.string().min(1),
    startedAt: z.date(),
    finishedAt: z.date().nullable(),
    itemsInFeed: z.number().int().min(0),
    itemsChecked: z.number().int().min(0),
    mismatchCount: z.number().int().min(0),
    mismatches: z.array(FeedMismatchSchema),
    status: z.enum(feedRunStatuses),
    errorCode: z.string().nullable(),
  })
  .strict();
export type FeedRun = z.infer<typeof FeedRunSchema>;

/** A feed key's two halves, typed, with the currency every price in it carries (§2 item 1). */
export interface FeedIdentity {
  readonly feedKey: string;
  readonly iso2: string;
  readonly locale: LocaleCode;
  readonly currency: string;
}

/** The feed key as the pages show it; `undefined` for anything that is not a feed key. */
export function feedIdentity(feedKey: string): FeedIdentity | undefined {
  const parsed = GoogleFeedKeySchema.safeParse(feedKey);
  if (!parsed.success) return undefined;
  const { iso2, locale } = parsed.data;
  if (!isCountryIso2(iso2) || !isLocaleCode(locale)) return undefined;
  return {
    feedKey: parsed.data.key,
    iso2,
    locale,
    currency: localeConfig(locale).currencyDefault,
  };
}

/** What the "Last check" cell says: the newest run, or why there is none. */
export type LastCheck =
  | { readonly kind: "run"; readonly run: FeedRun }
  | { readonly kind: "notChecked" }
  | { readonly kind: "notCheckedYet" };

/**
 * The newest run when there is one; otherwise "not checked" while the flag is off (the job checks
 * flagged feeds only) and "not checked yet" once it is on.
 */
export function lastCheck(
  feedOn: boolean,
  run: FeedRun | undefined,
): LastCheck {
  if (run !== undefined) return { kind: "run", run };
  return feedOn ? { kind: "notCheckedYet" } : { kind: "notChecked" };
}

/** The SKU inside an item id `{SKU}.{ISO2}.{locale}` (§5.2 attribute mapping). */
export function skuOfItemId(itemId: string): string {
  return itemId.split(".").slice(0, -2).join(".");
}

export interface FeedSummary extends FeedIdentity {
  readonly feed: AdminGoogleFeed;
  readonly lastCheck: LastCheck;
}

export interface FeedsOverview {
  /** Gate 1 for every feed: production on the canonical host. */
  readonly indexing: boolean;
  readonly feeds: readonly FeedSummary[];
}

export interface FeedDetail extends FeedIdentity {
  readonly indexing: boolean;
  readonly feed: AdminGoogleFeed;
  readonly runs: readonly FeedRun[];
}

/** The reads the two pages make, injectable for the tests. */
export interface FeedsSources {
  readonly feedKeys: () => Promise<readonly string[]>;
  readonly feed: (
    feedKey: string,
    deployment: DeploymentDescriptor,
  ) => Promise<AdminGoogleFeed | undefined>;
  readonly run: AdminRunner;
}

const defaultSources: FeedsSources = {
  feedKeys: eligibleFeedKeys,
  feed: adminGoogleFeed,
  run: adminRunner,
};

const runColumns = {
  id: merchantFeedCheck.id,
  feedKey: merchantFeedCheck.feedKey,
  startedAt: merchantFeedCheck.startedAt,
  finishedAt: merchantFeedCheck.finishedAt,
  itemsInFeed: merchantFeedCheck.itemsInFeed,
  itemsChecked: merchantFeedCheck.itemsChecked,
  mismatchCount: merchantFeedCheck.mismatchCount,
  mismatches: merchantFeedCheck.mismatches,
  status: merchantFeedCheck.status,
  errorCode: merchantFeedCheck.errorCode,
};

/** Every eligible feed with its builds and its newest run (`/admin/feeds`). */
export async function feedsOverview(
  actor: DbActor,
  deployment: DeploymentDescriptor,
  sources: FeedsSources = defaultSources,
): Promise<FeedsOverview> {
  const identities = (await sources.feedKeys()).flatMap((key) => {
    const identity = feedIdentity(key);
    return identity === undefined ? [] : [identity];
  });
  const keys = identities.map((identity) => identity.feedKey);
  const [builds, latest] = await Promise.all([
    Promise.all(
      identities.map((identity) => sources.feed(identity.feedKey, deployment)),
    ),
    keys.length === 0
      ? Promise.resolve([])
      : sources.run({ ...actor, action: FEEDS_READ_ACTION }, (db) =>
          db
            .selectDistinctOn([merchantFeedCheck.feedKey], runColumns)
            .from(merchantFeedCheck)
            .where(inArray(merchantFeedCheck.feedKey, keys))
            .orderBy(
              merchantFeedCheck.feedKey,
              desc(merchantFeedCheck.startedAt),
            ),
        ),
  ]);
  const runs = new Map(
    latest.map((row) => {
      const run = FeedRunSchema.parse(row);
      return [run.feedKey, run] as const;
    }),
  );
  const feeds = identities.flatMap((identity, index) => {
    const feed = builds[index];
    if (feed === undefined) return [];
    return [
      {
        ...identity,
        feed,
        lastCheck: lastCheck(
          feed.preview.gates.feedOn,
          runs.get(identity.feedKey),
        ),
      },
    ];
  });
  return { indexing: isIndexingEnvironment(deployment), feeds };
}

/** One feed with its preview and its last 14 runs, or `undefined` for an ineligible key (404). */
export async function feedDetail(
  actor: DbActor,
  feedKey: string,
  deployment: DeploymentDescriptor,
  sources: FeedsSources = defaultSources,
): Promise<FeedDetail | undefined> {
  const identity = feedIdentity(feedKey);
  if (identity === undefined) return undefined;
  const feed = await sources.feed(identity.feedKey, deployment);
  if (feed === undefined) return undefined;
  const rows = await sources.run(
    { ...actor, action: FEEDS_READ_ACTION },
    (db) =>
      db
        .select(runColumns)
        .from(merchantFeedCheck)
        .where(eq(merchantFeedCheck.feedKey, identity.feedKey))
        .orderBy(desc(merchantFeedCheck.startedAt))
        .limit(FEED_RUNS_SHOWN),
  );
  return {
    ...identity,
    indexing: isIndexingEnvironment(deployment),
    feed,
    runs: rows.map((row) => FeedRunSchema.parse(row)),
  };
}
