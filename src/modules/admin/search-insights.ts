/**
 * `/admin/search`'s reads: site search's anonymised counts over a window (spec 045 §2.10, §5.2
 * "admin row", §5.3 "Admin"; AC-25; TASK-408).
 *
 * For the last 7, 30 or 90 UTC days (today included), optionally one locale and one destination:
 * the total searches, those with no result and the withheld ones (`search_day_total`), the top 50
 * queries and the top 50 queries with no results (`search_query_daily`). A query is listed only
 * when its searches summed over the window reach `SEARCH_CONFIG.insights.minCount` (k = 3), the
 * `HAVING` below; ordered by searches, most first, then by the query. Read only, in one admin
 * transaction under `search.insights.view`; the page records its own `logAdminRead` row.
 */
import { and, asc, desc, eq, gte, lte, type SQL, sql } from "drizzle-orm";
import { z } from "zod";

import { searchDayTotal, searchQueryDaily } from "../../../db/schema/search";
import { isCountryIso2 } from "@/config/countries";
import { type LocaleCode, launchLocales } from "@/config/locales";
import { SEARCH_CONFIG } from "@/config/search";
import type { DbActor } from "@/lib/db";

import { type AdminRunner, adminRunner } from "./users";

/** The admin action the reads run under (and the page's permission). */
export const SEARCH_INSIGHTS_READ_ACTION = "search.insights.view";

/** The windows the page offers, in days; 30 when the URL names none or another. */
export const searchInsightWindows = [7, 30, 90] as const;
export type SearchInsightWindow = (typeof searchInsightWindows)[number];
export const DEFAULT_SEARCH_INSIGHT_WINDOW: SearchInsightWindow = 30;

/** Rows in each of the two query tables. */
export const SEARCH_INSIGHTS_TOP = 50;

const DAY_MS = 86_400_000;

function first(value: unknown): unknown {
  const one = Array.isArray(value) ? (value as unknown[])[0] : value;
  return one === "" ? undefined : one;
}

/**
 * The page's GET parameters (`days`, `locale`, `to`), each dropped to its default when it is not
 * one of the values offered: an admin URL is input like any other.
 */
export const SearchInsightsQuerySchema = z.object({
  days: z.preprocess(
    (value) => Number(first(value)),
    z
      .union([z.literal(7), z.literal(30), z.literal(90)])
      .catch(DEFAULT_SEARCH_INSIGHT_WINDOW),
  ),
  locale: z.preprocess(
    first,
    z
      .string()
      .refine((code): code is LocaleCode =>
        (launchLocales as readonly string[]).includes(code),
      )
      .optional()
      .catch(undefined),
  ),
  destination: z.preprocess((value) => {
    const one = first(value);
    return typeof one === "string" ? one.toUpperCase() : one;
  }, z.string().refine(isCountryIso2).optional().catch(undefined)),
});
export type SearchInsightsQuery = z.output<typeof SearchInsightsQuerySchema>;

/** The page's filters out of `searchParams` (`to` is the destination, as on the results page). */
export function parseSearchInsightsQuery(
  params: Readonly<Record<string, string | string[] | undefined>>,
): SearchInsightsQuery {
  return SearchInsightsQuerySchema.parse({
    days: params["days"],
    locale: params["locale"],
    destination: params["to"],
  });
}

/** The audit id of one view: `30d.all.all`, `7d.de.PL`. */
export function searchInsightsViewId(query: SearchInsightsQuery): string {
  return `${String(query.days)}d.${query.locale ?? "all"}.${query.destination ?? "all"}`;
}

/** The window's first and last UTC days, `YYYY-MM-DD`, today included. */
export function searchInsightsWindow(
  days: SearchInsightWindow,
  now: Date,
): { readonly from: string; readonly to: string } {
  const to = now.toISOString().slice(0, 10);
  const from = new Date(now.getTime() - (days - 1) * DAY_MS)
    .toISOString()
    .slice(0, 10);
  return { from, to };
}

const CountSchema = z.coerce.number().int().nonnegative();

export const SearchQueryCountSchema = z.strictObject({
  query: z.string(),
  searches: CountSchema,
});
export type SearchQueryCount = z.infer<typeof SearchQueryCountSchema>;

const TotalsSchema = z.strictObject({
  searches: CountSchema,
  noResults: CountSchema,
  withheld: CountSchema,
});

export interface SearchInsights {
  readonly query: SearchInsightsQuery;
  readonly from: string;
  readonly to: string;
  readonly totals: z.infer<typeof TotalsSchema>;
  readonly top: readonly SearchQueryCount[];
  readonly topNoResults: readonly SearchQueryCount[];
}

export interface SearchInsightsDeps {
  readonly run?: AdminRunner;
  readonly now?: () => Date;
}

function topQueries(where: SQL | undefined) {
  const total = sql<number>`sum(${searchQueryDaily.searches})::int`;
  return (db: Parameters<Parameters<AdminRunner>[1]>[0]) =>
    db
      .select({ query: searchQueryDaily.queryNorm, searches: total })
      .from(searchQueryDaily)
      .where(where)
      .groupBy(searchQueryDaily.queryNorm)
      .having(
        sql`sum(${searchQueryDaily.searches}) >= ${SEARCH_CONFIG.insights.minCount}`,
      )
      .orderBy(desc(total), asc(sql`${searchQueryDaily.queryNorm} COLLATE "C"`))
      .limit(SEARCH_INSIGHTS_TOP);
}

/** The page's three reads, in one admin transaction. */
export async function searchInsights(
  actor: DbActor,
  query: SearchInsightsQuery,
  deps: SearchInsightsDeps = {},
): Promise<SearchInsights> {
  const { from, to } = searchInsightsWindow(
    query.days,
    (deps.now ?? (() => new Date()))(),
  );
  const run = deps.run ?? adminRunner;
  const scoped = (table: typeof searchDayTotal | typeof searchQueryDaily) => [
    gte(table.day, from),
    lte(table.day, to),
    query.locale === undefined ? undefined : eq(table.localeCode, query.locale),
    query.destination === undefined
      ? undefined
      : eq(table.destinationIso2, query.destination),
  ];
  return run({ ...actor, action: SEARCH_INSIGHTS_READ_ACTION }, async (db) => {
    const [totals] = await db
      .select({
        searches: sql<number>`coalesce(sum(${searchDayTotal.searches}), 0)::int`,
        noResults: sql<number>`coalesce(sum(${searchDayTotal.noResultSearches}), 0)::int`,
        withheld: sql<number>`coalesce(sum(${searchDayTotal.withheldSearches}), 0)::int`,
      })
      .from(searchDayTotal)
      .where(and(...scoped(searchDayTotal)));
    const top = await topQueries(and(...scoped(searchQueryDaily)))(db);
    const topNoResults = await topQueries(
      and(...scoped(searchQueryDaily), eq(searchQueryDaily.outcome, "none")),
    )(db);
    return {
      query,
      from,
      to,
      totals: TotalsSchema.parse(
        totals ?? { searches: 0, noResults: 0, withheld: 0 },
      ),
      top: top.map((row) => SearchQueryCountSchema.parse(row)),
      topNoResults: topNoResults.map((row) =>
        SearchQueryCountSchema.parse(row),
      ),
    };
  });
}

/** The share of searches with no result, in basis points (integer arithmetic, half up). */
export function noResultShareBp(totals: {
  readonly searches: number;
  readonly noResults: number;
}): number {
  if (totals.searches === 0) return 0;
  return Math.floor(
    (totals.noResults * 20_000 + totals.searches) / (2 * totals.searches),
  );
}
