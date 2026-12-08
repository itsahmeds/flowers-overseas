/**
 * The catalogue reads site search composes its source from (spec 045 §5.2 "`SearchSource`",
 * "`src/modules/catalog`"; TASK-401).
 *
 * Small public functions, so `src/modules/search/source.ts` reads the catalogue through this
 * module's barrel only (plan/01 §5) and never re-reads the dataset or the copy corpus itself:
 *
 *  - `entityCopy()` is what a locale says about a product, category or occasion: the name the page
 *    shows and the authored description, through the same inheritance the listing and product
 *    pages use (`copyRow()`), so a search document and the card it renders cannot disagree;
 *  - `hasCardPhoto()` is spec 043 §2 F's "approved primary photograph" test, the same lookup the
 *    card renders from (`photoFor()`), so search's photo step and the listing's photo-first order
 *    read one answer.
 *
 * The margin band per product (`rankBandsFor()`) lives in `rank-bands.ts`, which the country
 * listings read too (TASK-406).
 *
 * None of them takes a buyer, an IP or a geo parameter (spec 005 AC-18), and none returns money.
 * `pnpm check:no-db` covers this file.
 */
import type { LocaleCode } from "@/config/locales";
import { getMediaManifest } from "@/modules/ui";

import { copyRow } from "./copy";
import { photoFor } from "./listing";
import type { SlugKind } from "./types";

export interface EntityCopy {
  readonly name: string;
  readonly description: string;
}

/** What `locale` says about one product, category or occasion, or `undefined` when nothing. */
export function entityCopy(
  kind: SlugKind,
  key: string,
  locale: LocaleCode,
): EntityCopy | undefined {
  const row = copyRow(kind, key, locale);
  return row === undefined
    ? undefined
    : { name: row.name, description: row.descriptionMd };
}

/** True when the product's card renders an approved photograph in `locale` (spec 043 §2 F). */
export function hasCardPhoto(sku: string, locale: LocaleCode): boolean {
  return photoFor(sku, locale, getMediaManifest()).photo.kind === "asset";
}
