/**
 * Drizzle definitions for site search's anonymised insight counts (spec 045 §2.10, §5.1;
 * migration `0063_search_insights`; TASK-407).
 *
 *  - `searchQueryDaily`: per (day, locale, destination, normalised query, outcome) a count, for
 *    the queries `isStorableQuery` keeps (`src/modules/search/insights.ts`); the CHECK on
 *    `query_norm` is the database's copy of its shape;
 *  - `searchDayTotal`: per (day, locale, destination) the searches, those with no result and the
 *    withheld ones.
 *
 * Written by the flush in the system context, read by an admin session (`db/rls.ts`); no audit
 * trigger. No identifier and no time of day: `day` is the UTC date of the search.
 */
import { sql } from "drizzle-orm";
import {
  char,
  check,
  date,
  integer,
  pgTable,
  primaryKey,
  text,
} from "drizzle-orm/pg-core";

import { locale } from "./i18n.ts";

/** The outcome of a stored query: at least one result, or none. */
export const searchOutcomes = ["results", "none"] as const;

export const searchQueryDaily = pgTable(
  "search_query_daily",
  {
    day: date("day").notNull(),
    localeCode: text("locale_code")
      .notNull()
      .references(() => locale.code, { onDelete: "restrict" }),
    destinationIso2: char("destination_iso2", { length: 2 }).notNull(),
    queryNorm: text("query_norm").notNull(),
    outcome: text("outcome", { enum: searchOutcomes }).notNull(),
    searches: integer("searches").notNull(),
  },
  (table) => [
    primaryKey({
      name: "search_query_daily_pkey",
      columns: [
        table.day,
        table.localeCode,
        table.destinationIso2,
        table.queryNorm,
        table.outcome,
      ],
    }),
    check(
      "search_query_daily_destination_iso2_check",
      sql.raw(`destination_iso2 ~ '^[A-Z]{2}$'`),
    ),
    check(
      "search_query_daily_query_norm_check",
      sql.raw(
        `char_length(query_norm) BETWEEN 2 AND 40 AND query_norm ~ '^[a-z]+( [a-z]+){0,3}$'`,
      ),
    ),
    check(
      "search_query_daily_outcome_check",
      sql.raw(`outcome IN ('results', 'none')`),
    ),
    check("search_query_daily_searches_check", sql`${table.searches} >= 1`),
  ],
);

export const searchDayTotal = pgTable(
  "search_day_total",
  {
    day: date("day").notNull(),
    localeCode: text("locale_code")
      .notNull()
      .references(() => locale.code, { onDelete: "restrict" }),
    destinationIso2: char("destination_iso2", { length: 2 }).notNull(),
    searches: integer("searches").notNull(),
    noResultSearches: integer("no_result_searches").notNull(),
    withheldSearches: integer("withheld_searches").notNull(),
  },
  (table) => [
    primaryKey({
      name: "search_day_total_pkey",
      columns: [table.day, table.localeCode, table.destinationIso2],
    }),
    check(
      "search_day_total_destination_iso2_check",
      sql.raw(`destination_iso2 ~ '^[A-Z]{2}$'`),
    ),
    check("search_day_total_searches_check", sql`${table.searches} >= 0`),
    check(
      "search_day_total_no_result_searches_check",
      sql`${table.noResultSearches} BETWEEN 0 AND ${table.searches}`,
    ),
    check(
      "search_day_total_withheld_searches_check",
      sql`${table.withheldSearches} BETWEEN 0 AND ${table.searches}`,
    ),
  ],
);
