/**
 * Search insights: what buyers search for and cannot find, kept as anonymised counts (spec 045
 * §2.8, §2.10, §11; AC-24; TASK-407).
 *
 * **What is kept.** Per (UTC day, locale, destination, normalised query, outcome) a count, and per
 * (UTC day, locale, destination) the searches, those with no result and those whose words were
 * withheld. A normalised query is kept only when `isStorableQuery` passes; every other search is
 * counted in the day's total as withheld and its words are dropped here, in memory. Nothing about
 * the visitor is ever seen by this file: no IP address, user agent, cookie, session, user id or
 * time of day.
 *
 * **Never in a search's way.** `count` is synchronous, touches only two in-memory maps and never
 * throws; the database is written by `flush`, every `insights.flushSeconds` (60) and at shutdown,
 * in one statement per table, by the writer the process installs (`src/lib/search-insights.ts`).
 * With no recorder installed (no database: development, tests) recording is a no-op. A failed flush
 * drops its minute of counts, as a crash would, and logs the error class only, never the words;
 * the third consecutive failure raises `alert=search.insights_flush_failed`. The query map holds at
 * most `INSIGHTS_MAX_PENDING_QUERIES` keys between two flushes; a new query beyond that is counted
 * as withheld, so memory stays bounded whatever the traffic.
 *
 * Pure apart from the injected clock, writer, log and alert; no database import (`pnpm
 * check:no-db` scans this directory).
 */
import { SEARCH_CONFIG } from "@/config/search";

import type { SearchResultView } from "./schemas";
import { normaliseForSearch } from "./text";

/** A stored query's outcome: at least one result of any group, or none. */
export const insightOutcomes = ["results", "none"] as const;
export type InsightOutcome = (typeof insightOutcomes)[number];

/** §2.10's limits on a stored query, after `normaliseForSearch`. */
export const STORABLE_QUERY = Object.freeze({
  minChars: 2,
  maxChars: 40,
  maxTokens: 4,
  maxTokenLetters: 20,
});

/** Letters and single spaces only, 1 to 4 tokens: the same shape as the database's CHECK. */
const STORABLE_SHAPE = /^[a-z]+(?: [a-z]+){0,3}$/u;

/** Distinct stored-query keys held between two flushes (memory bound). */
export const INSIGHTS_MAX_PENDING_QUERIES = 5000;

/** Consecutive failed flushes that raise the alert (§11). */
export const INSIGHTS_FLUSH_ALERT_AFTER = 3;

export const INSIGHTS_FLUSH_FAILED_ALERT = "search.insights_flush_failed";

/** The words the search index knows (its tokens and stems). */
export interface SearchVocabulary {
  has(term: string): boolean;
}

/**
 * §2.10: a normalised query is kept only when it has 2 to 40 characters, 1 to 4 tokens, letters
 * and spaces only (no digit at all), no token over 20 letters and, with 2 or more tokens, at least
 * one token the search vocabulary knows ("roses anna" is a query about roses; "anna kowalska" is
 * withheld).
 */
export function isStorableQuery(
  norm: string,
  vocabulary: SearchVocabulary,
): boolean {
  if (
    norm.length < STORABLE_QUERY.minChars ||
    norm.length > STORABLE_QUERY.maxChars ||
    !STORABLE_SHAPE.test(norm)
  ) {
    return false;
  }
  const tokens = norm.split(" ");
  if (tokens.length > STORABLE_QUERY.maxTokens) return false;
  if (tokens.some((token) => token.length > STORABLE_QUERY.maxTokenLetters)) {
    return false;
  }
  return tokens.length === 1 || tokens.some((token) => vocabulary.has(token));
}

/** One stored query's count. */
export interface QueryCountRow {
  /** The UTC date, `YYYY-MM-DD`. */
  readonly day: string;
  readonly locale: string;
  /** Upper-case ISO 3166-1 alpha-2. */
  readonly destination: string;
  readonly query: string;
  readonly outcome: InsightOutcome;
  searches: number;
}

/** One (day, locale, destination)'s totals. */
export interface DayTotalRow {
  readonly day: string;
  readonly locale: string;
  readonly destination: string;
  searches: number;
  noResults: number;
  withheld: number;
}

/** What one flush writes: one statement per table. */
export interface InsightsBatch {
  readonly queries: readonly QueryCountRow[];
  readonly totals: readonly DayTotalRow[];
}

/** One counted search: the words as the page searched them, and what it found. */
export interface CountedSearch {
  readonly locale: string;
  readonly destination: string;
  readonly query: string;
  readonly found: boolean;
  readonly vocabulary: SearchVocabulary;
}

interface InsightsLog {
  info(fields: Record<string, unknown>, msg?: string): void;
  error(fields: Record<string, unknown>, msg?: string): void;
}

export interface InsightsRecorderDeps {
  /** Writes one batch (the process's writer runs it in the system context). */
  readonly write: (batch: InsightsBatch) => Promise<void>;
  /** Milliseconds since the epoch. Default `Date.now`. */
  readonly now?: () => number;
  readonly log?: InsightsLog;
  /** Raises an alert by name; default the process's hook (`installInsightsAlert`). */
  readonly alert?: (name: string) => void;
  readonly maxPendingQueries?: number;
}

export interface InsightsRecorder {
  /** Counts one search in memory. Never throws, never waits. */
  count(search: CountedSearch): void;
  /** Writes what was counted since the last flush; resolves after the write, never rejects. */
  flush(): Promise<void>;
}

const SILENT: InsightsLog = { info: () => undefined, error: () => undefined };

function utcDay(epochMs: number): string {
  return new Date(epochMs).toISOString().slice(0, 10);
}

/** The error's class and, for a database error, its SQLSTATE: never its message or detail. */
export function errorClass(error: unknown): Record<string, string> {
  const name = error instanceof Error ? error.name : typeof error;
  const code =
    typeof error === "object" && error !== null && "code" in error
      ? (error as { code: unknown }).code
      : undefined;
  return typeof code === "string" && /^[0-9A-Z]{5}$/u.test(code)
    ? { error_class: name, sqlstate: code }
    : { error_class: name };
}

export function insightsRecorder(deps: InsightsRecorderDeps): InsightsRecorder {
  const now = deps.now ?? Date.now;
  const log = deps.log ?? SILENT;
  const maxPending = deps.maxPendingQueries ?? INSIGHTS_MAX_PENDING_QUERIES;
  let queries = new Map<string, QueryCountRow>();
  let totals = new Map<string, DayTotalRow>();
  let failures = 0;
  let chain: Promise<void> = Promise.resolve();

  function countOne(search: CountedSearch): void {
    const day = utcDay(now());
    const { locale, destination } = search;
    const outcome: InsightOutcome = search.found ? "results" : "none";
    const totalKey = `${day}|${locale}|${destination}`;
    const total = totals.get(totalKey) ?? {
      day,
      locale,
      destination,
      searches: 0,
      noResults: 0,
      withheld: 0,
    };
    totals.set(totalKey, total);
    total.searches += 1;
    if (!search.found) total.noResults += 1;

    const query = normaliseForSearch(search.query);
    const queryKey = `${totalKey}|${query}|${outcome}`;
    const known = queries.get(queryKey);
    if (known !== undefined) {
      known.searches += 1;
    } else if (
      queries.size < maxPending &&
      isStorableQuery(query, search.vocabulary)
    ) {
      queries.set(queryKey, {
        day,
        locale,
        destination,
        query,
        outcome,
        searches: 1,
      });
    } else {
      total.withheld += 1;
    }
  }

  async function flushOnce(): Promise<void> {
    const batch: InsightsBatch = {
      queries: [...queries.values()],
      totals: [...totals.values()],
    };
    queries = new Map();
    totals = new Map();
    if (batch.totals.length === 0) return;
    const started = now();
    try {
      await deps.write(batch);
      failures = 0;
      log.info(
        {
          event: "search.insights_flush",
          rows: batch.queries.length,
          totals: batch.totals.length,
          withheld: batch.totals.reduce((sum, row) => sum + row.withheld, 0),
          duration_ms: now() - started,
        },
        "search insights flush",
      );
    } catch (error) {
      failures += 1;
      log.error(
        {
          event: "search.insights_flush_failed",
          ...errorClass(error),
          failures,
        },
        "search insights flush failed",
      );
      if (failures === INSIGHTS_FLUSH_ALERT_AFTER) {
        (deps.alert ?? raiseInsightsAlert)(INSIGHTS_FLUSH_FAILED_ALERT);
      }
    }
  }

  return {
    count(search) {
      try {
        countOne(search);
      } catch (error) {
        log.error(
          { event: "search.insights_count_failed", ...errorClass(error) },
          "search insights count failed",
        );
      }
    },
    flush() {
      chain = chain.then(flushOnce);
      return chain;
    },
  };
}

/**
 * Whether a results page found anything: a bouquet, or a link of any group (§14
 * A-founder-2026-11-08a item 1: "no results" means every group is empty).
 */
export function foundAnything(view: SearchResultView): boolean {
  return (
    view.count > 0 ||
    Object.values(view.groups).some((group) => group.length > 0)
  );
}

/**
 * Counts one results page (§2.10): page 1 only, a search with words and a destination only (the
 * tables key on the destination; a country-less search is not counted), never a suggestion.
 */
export function recordSearch(
  recorder: InsightsRecorder | undefined,
  locale: string,
  view: SearchResultView,
  vocabulary: SearchVocabulary | undefined,
): void {
  if (
    recorder === undefined ||
    view.page !== 1 ||
    view.destination === null ||
    view.query.trim() === ""
  ) {
    return;
  }
  recorder.count({
    locale,
    destination: view.destination.toUpperCase(),
    // The words without the country they named: the destination is its own column (§2.4 item 1).
    query: view.queryWithoutDestination,
    found: foundAnything(view),
    vocabulary: vocabulary ?? EMPTY_VOCABULARY,
  });
}

const EMPTY_VOCABULARY: SearchVocabulary = { has: () => false };

const REGISTRY = Symbol.for("fo.search.insights");
const ALERT_HOOK = Symbol.for("fo.search.insights.alert");

type RecorderHolder = {
  [REGISTRY]?: InsightsRecorder;
  [ALERT_HOOK]?: (name: string) => void;
};

/** The process's recorder, shared by the boot hook and the page through `globalThis`. */
export function searchInsightsRecorder(): InsightsRecorder | undefined {
  return (globalThis as RecorderHolder)[REGISTRY];
}

/** Installs (or, with `undefined`, removes) the process's recorder. */
export function installSearchInsights(
  recorder: InsightsRecorder | undefined,
): void {
  const holder = globalThis as RecorderHolder;
  if (recorder === undefined) delete holder[REGISTRY];
  else holder[REGISTRY] = recorder;
}

/**
 * Installs the process's alert raiser for the flush (the results page installs `raiseLegacyAlert`
 * when it loads). Through `globalThis` because the boot hook that owns the flush cannot import the
 * ops module: its bundle would carry the notification pipeline's fonts. A flush only fails after
 * a search has been counted, which loaded the page, so the hook is in place by then.
 */
export function installInsightsAlert(raise: (name: string) => void): void {
  (globalThis as RecorderHolder)[ALERT_HOOK] = raise;
}

function raiseInsightsAlert(name: string): void {
  (globalThis as RecorderHolder)[ALERT_HOOK]?.(name);
}

/** The flush period (§2.10), from the configuration. */
export const INSIGHTS_FLUSH_MS = SEARCH_CONFIG.insights.flushSeconds * 1000;
