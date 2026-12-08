/**
 * `merchant.feed.verify` (spec 046 §5.2 "`src/jobs`", §11; AC-21; TASK-454): once a day, from
 * 04:00 Europe/Amsterdam, every eligible Google feed whose `merchant.google_feed` flag is on is
 * built exactly as the public route serves it, and up to 50 of its items (a rotating sample beyond)
 * are fetched as a crawler would: the product page through the edge and the image on the media
 * origin. The page's status, canonical, JSON-LD offer and default total are compared with the item
 * (`itemMismatches`, `src/modules/seo/merchant/verify.ts`).
 *
 * One `merchant_feed_check` row per feed and local date, written in the job's own system
 * transactions: `running` when it starts, then `passed`, `failed` or `error`. A rerun on the same
 * date finds the finished row and checks nothing; one that finds a `running` row (a crash) takes it
 * over. A `failed` or `error` run raises `merchant.feed_check_failed`; a flagged feed that served
 * zero items on two consecutive runs in the indexing environment raises `merchant.feed_empty`.
 * Rows, log lines and alerts hold the feed key, item ids, counts and public values only.
 *
 * Nothing reads a database, the environment or the network at import.
 */
import { and, desc, eq, sql } from "drizzle-orm";

import { merchantFeedCheck } from "../../db/schema/ops";
import {
  FEED_EMPTY_RUNS_TO_WARN,
  FEED_VERIFY_SAMPLE_SIZE,
  FEED_VERIFY_TIME_ZONE,
  FEED_VERIFY_TIMEOUT_MS,
  FEED_VERIFY_USER_AGENT,
} from "../config/merchant-feed";
import { isLocaleCode } from "../config/locales";
import type { DbTransaction } from "../lib/db";
import { logger as defaultLogger, type Logger } from "../lib/logger";
import type { GoogleFeedBuild } from "../modules/catalog";
import type { AlertInput, AlertName } from "../modules/ops";
import {
  type FeedMismatch,
  type FetchedItem,
  feedCheckOutcome,
  GoogleFeedKeySchema,
  itemMismatches,
  verificationSample,
} from "../modules/seo";
import { TextBodySchema } from "@/lib/boundary";

/** The run's final state (`merchant_feed_check.status` but `running`). */
export type FeedRunStatus = "passed" | "failed" | "error";

/** What one feed's run recorded; `null` when the feed is not flagged or already ran that date. */
export interface FeedRun {
  readonly feedKey: string;
  readonly itemsInFeed: number;
  readonly itemsChecked: number;
  readonly mismatches: readonly FeedMismatch[];
  readonly status: FeedRunStatus;
  readonly errorCode: string | null;
}

export interface FeedVerifyDeps {
  /** Every eligible feed key (`eligibleFeedKeys()`). */
  readonly feedKeys: () => Promise<readonly string[]>;
  /** The feed exactly as the public route serves it (`servedGoogleFeed()`). */
  readonly build: (feedKey: string) => Promise<GoogleFeedBuild | undefined>;
  /** True on production on the canonical host, where an empty flagged feed is a fault. */
  readonly indexing: boolean;
  /** Runs `fn` in one transaction as `system` (`withSystemContext('merchant.feed.verify')`). */
  readonly system: <T>(fn: (db: DbTransaction) => Promise<T>) => Promise<T>;
  readonly fetch: typeof fetch;
  readonly alert: (name: AlertName, input: AlertInput) => Promise<unknown>;
  readonly log?: Logger;
}

/** One GET as a crawler makes it: no redirect followed, a short timeout; `null` when unanswered. */
async function get(
  url: string,
  fetchImpl: typeof fetch,
  withBody: boolean,
): Promise<{ status: number | null; body: string }> {
  try {
    const response = await fetchImpl(url, {
      method: "GET",
      headers: { "User-Agent": FEED_VERIFY_USER_AGENT },
      redirect: "manual",
      signal: AbortSignal.timeout(FEED_VERIFY_TIMEOUT_MS),
    });
    const read = withBody && response.status === 200;
    const body = read ? TextBodySchema.parse(await response.text()) : "";
    if (!read) await response.body?.cancel();
    return { status: response.status, body };
  } catch {
    return { status: null, body: "" };
  }
}

/** The item's page and image, fetched. */
async function fetchItem(
  item: GoogleFeedBuild["items"][number],
  fetchImpl: typeof fetch,
): Promise<FetchedItem> {
  const page = await get(item.link, fetchImpl, true);
  const image = await get(item.imageLink, fetchImpl, false);
  return {
    pageStatus: page.status,
    html: page.body,
    imageStatus: image.status,
  };
}

/** `started_at`'s local date in the check's zone, as SQL. */
const localStartDate = sql`(${merchantFeedCheck.startedAt} AT TIME ZONE ${FEED_VERIFY_TIME_ZONE})::date`;

/**
 * The run row of `feedKey` on `date`: a new `running` row, or the `running` row a crashed run
 * left; `undefined` when that date's run already finished.
 */
async function claimRun(
  db: DbTransaction,
  feedKey: string,
  date: string,
  itemsInFeed: number,
): Promise<string | undefined> {
  const [existing] = await db
    .select({ id: merchantFeedCheck.id, status: merchantFeedCheck.status })
    .from(merchantFeedCheck)
    .where(
      and(
        eq(merchantFeedCheck.feedKey, feedKey),
        sql`${localStartDate} = ${date}::date`,
      ),
    )
    .orderBy(desc(merchantFeedCheck.startedAt))
    .limit(1)
    .for("update");
  if (existing !== undefined) {
    return existing.status === "running" ? existing.id : undefined;
  }
  const [row] = await db
    .insert(merchantFeedCheck)
    .values({
      feedKey,
      itemsInFeed,
      itemsChecked: 0,
      mismatchCount: 0,
      status: "running",
    })
    .returning({ id: merchantFeedCheck.id });
  return row?.id;
}

/** True when the last `FEED_EMPTY_RUNS_TO_WARN` completed runs of `feedKey` all served no item. */
async function emptyRunsInARow(
  db: DbTransaction,
  feedKey: string,
): Promise<boolean> {
  const runs = await db
    .select({ itemsInFeed: merchantFeedCheck.itemsInFeed })
    .from(merchantFeedCheck)
    .where(
      and(
        eq(merchantFeedCheck.feedKey, feedKey),
        sql`${merchantFeedCheck.status} IN ('passed', 'failed')`,
      ),
    )
    .orderBy(desc(merchantFeedCheck.startedAt))
    .limit(FEED_EMPTY_RUNS_TO_WARN);
  return (
    runs.length === FEED_EMPTY_RUNS_TO_WARN &&
    runs.every((run) => run.itemsInFeed === 0)
  );
}

/** Builds and compares one feed; a throw while doing so is the run's `error`. */
async function checkItems(
  build: GoogleFeedBuild,
  date: string,
  fetchImpl: typeof fetch,
): Promise<Omit<FeedRun, "feedKey" | "itemsInFeed">> {
  const locale = GoogleFeedKeySchema.parse(build.feedKey).locale;
  if (!isLocaleCode(locale)) {
    return {
      itemsChecked: 0,
      mismatches: [],
      status: "error",
      errorCode: "unknown_locale",
    };
  }
  const sample = verificationSample(build.items, date, FEED_VERIFY_SAMPLE_SIZE);
  const mismatches: FeedMismatch[] = [];
  for (const item of sample) {
    mismatches.push(
      ...itemMismatches(item, locale, await fetchItem(item, fetchImpl)),
    );
  }
  return {
    itemsChecked: sample.length,
    mismatches,
    status: feedCheckOutcome(mismatches),
    errorCode: null,
  };
}

/** One feed's run on local date `date`; `null` when it is not flagged or already ran. */
export async function verifyFeed(
  feedKey: string,
  date: string,
  deps: FeedVerifyDeps,
): Promise<FeedRun | null> {
  let build: GoogleFeedBuild | undefined;
  let buildFailed = false;
  try {
    build = await deps.build(feedKey);
  } catch {
    buildFailed = true;
  }
  if (!buildFailed && (build === undefined || !build.gates.feedOn)) {
    return null;
  }
  const itemsInFeed = build?.items.length ?? 0;
  const runId = await deps.system((db) =>
    claimRun(db, feedKey, date, itemsInFeed),
  );
  if (runId === undefined) return null;

  let result: Omit<FeedRun, "feedKey" | "itemsInFeed">;
  if (build === undefined) {
    result = {
      itemsChecked: 0,
      mismatches: [],
      status: "error",
      errorCode: "feed_build_failed",
    };
  } else {
    try {
      result = await checkItems(build, date, deps.fetch);
    } catch {
      result = {
        itemsChecked: 0,
        mismatches: [],
        status: "error",
        errorCode: "check_failed",
      };
    }
  }
  const run: FeedRun = { feedKey, itemsInFeed, ...result };

  const empty = await deps.system(async (db) => {
    await db
      .update(merchantFeedCheck)
      .set({
        finishedAt: sql`now()`,
        itemsInFeed: run.itemsInFeed,
        itemsChecked: run.itemsChecked,
        mismatchCount: run.mismatches.length,
        mismatches: run.mismatches,
        status: run.status,
        errorCode: run.errorCode,
      })
      .where(eq(merchantFeedCheck.id, runId));
    return deps.indexing && run.status !== "error"
      ? emptyRunsInARow(db, feedKey)
      : false;
  });

  (deps.log ?? defaultLogger).info(
    {
      feed_key: feedKey,
      items_in_feed: run.itemsInFeed,
      items_checked: run.itemsChecked,
      mismatch_count: run.mismatches.length,
      status: run.status,
    },
    "merchant.feed.verified",
  );
  if (run.status !== "passed") {
    await deps.alert("merchant.feed_check_failed", {
      component: "site",
      subKey: feedKey,
      context: {
        count: run.mismatches.length,
        code: run.errorCode ?? run.status,
      },
    });
  }
  if (empty) {
    await deps.alert("merchant.feed_empty", {
      component: "site",
      subKey: feedKey,
      context: { count: FEED_EMPTY_RUNS_TO_WARN },
    });
  }
  return run;
}

/** Every eligible feed's run on `date`, one after the other. */
export async function verifyFeeds(
  date: string,
  deps: FeedVerifyDeps,
): Promise<readonly FeedRun[]> {
  const runs: FeedRun[] = [];
  for (const feedKey of await deps.feedKeys()) {
    const run = await verifyFeed(feedKey, date, deps);
    if (run !== null) runs.push(run);
  }
  return runs;
}

/** `merchant.feed.verify {date}` with its production dependencies, loaded at call time. */
export async function runMerchantFeedVerify(date: string): Promise<void> {
  const [
    { servedGoogleFeed },
    { eligibleFeedKeys },
    seo,
    { withSystemContext },
    { raiseAlert },
  ] = await Promise.all([
    import("../lib/merchant-feed"),
    import("../modules/catalog"),
    import("../modules/seo"),
    import("../lib/db"),
    import("../modules/ops"),
  ]);
  const deployment = seo.deploymentDescriptor(process.env);
  await verifyFeeds(date, {
    feedKeys: eligibleFeedKeys,
    build: (feedKey) => servedGoogleFeed(feedKey, deployment),
    indexing: seo.isIndexingEnvironment(deployment),
    system: (fn) => withSystemContext("merchant.feed.verify", fn),
    fetch,
    alert: raiseAlert,
  });
}
