/**
 * Offset paging for the admin lists (spec 012 §2.3, §2.5; spec 012b §2.7, §5.3; spec 022a AC-16;
 * TASK-596): the one helper every list that can outgrow a screen uses, so none stops silently at
 * a fixed `LIMIT`.
 *
 *  - `parsePage(value)`: `?page=` as a whole page number from 1; anything else is page 1. The URL
 *    carries the page number and nothing else (no cursor, no row value), so it can hold no
 *    personal data;
 *  - `pager(requested, size, count)`: the page clamped to the pages that exist, its `limit` and
 *    `offset`, and the 1-based positions of its first and last row, which the list prints as
 *    "{first} to {last} of {total}". A read counts its matching rows first, then reads one page;
 *  - `pageHref(base, filters, page)`: the list's URL with its filters kept and the page replaced.
 *
 * Pure: no database, no React, no translation. Lives in `lib` because the reads it serves sit in
 * three modules (`admin`, `partners`, `reviews`) that must not import one another's internals.
 */
import { z } from "zod";

/** The highest page a URL may ask for; a larger number reads as this one before clamping. */
export const MAX_PAGE = 10_000;

/** `?page=` as a whole page number from 1; a missing, empty, signed, decimal or list value is 1. */
export function parsePage(value: unknown): number {
  const one: unknown = Array.isArray(value) ? (value as unknown[])[0] : value;
  if (typeof one === "number" && Number.isInteger(one) && one >= 1) {
    return Math.min(one, MAX_PAGE);
  }
  if (typeof one !== "string" || !/^[1-9][0-9]{0,5}$/u.test(one)) return 1;
  return Math.min(Number(one), MAX_PAGE);
}

/**
 * `parsePage` as a schema field, for a list filter parsed straight from `searchParams`. Optional
 * before the transform, so an absent `page` is page 1 rather than a failed object.
 */
export const PageParamSchema = z.unknown().optional().transform(parsePage);

/** One page of a list: where it starts, how many rows it reads, and what the list prints. */
export interface Pager {
  /** The page shown, from 1, never past the last page. */
  readonly page: number;
  /** How many pages the rows fill; 1 when there are none. */
  readonly pages: number;
  /** Rows per page. */
  readonly size: number;
  /** How many rows match the list's filters. */
  readonly count: number;
  /** The 1-based position of the page's first row; 0 when there are none. */
  readonly first: number;
  /** The 1-based position of the page's last row; 0 when there are none. */
  readonly last: number;
  /** The read's `LIMIT`. */
  readonly limit: number;
  /** The read's `OFFSET`. */
  readonly offset: number;
}

/** Page `requested` of `count` rows at `size` a page, clamped to the pages that exist. */
export function pager(requested: number, size: number, count: number): Pager {
  const rows = Math.max(0, Math.trunc(count));
  const pages = Math.max(1, Math.ceil(rows / size));
  const page = Math.min(Math.max(1, Math.trunc(requested)), pages);
  const offset = (page - 1) * size;
  return {
    page,
    pages,
    size,
    count: rows,
    first: rows === 0 ? 0 : offset + 1,
    last: Math.min(offset + size, rows),
    limit: size,
    offset,
  };
}

/**
 * `base` with every filter that has a value and `page` when it is past the first: the list's link
 * to another page of the same view.
 */
export function pageHref(
  base: string,
  filters: Readonly<Record<string, string | undefined>>,
  page: number,
): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined && value !== "") query.append(key, value);
  }
  if (page > 1) query.set("page", String(page));
  const search = query.toString();
  return search === "" ? base : `${base}?${search}`;
}
