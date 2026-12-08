/**
 * @purpose `matchImportPhoto`: one dropped photo file matched to the `primary_photo` cell of an applied upload by file name (012b AC-48)
 * @spec 012b
 *
 * Spec 012b §14.8 (TASK-320). Pure over the held payload: a file name matches a `primary_photo`
 * cell when both are equal after Unicode NFC and lower-casing. A name no row carries is
 * `unmatched`; a name carried by rows of two or more SKUs is `ambiguous` (the photo is added in
 * each editor instead). A match carries the SKU, the row's florist and its `primary_alt_{l}` cells.
 * No URL is ever read: the cell is a file name, never fetched.
 */
import { type LocaleCode, launchLocales } from "@/config/locales";

import { type ParsedImport } from "./parse";

export type PhotoMatch =
  | {
      readonly kind: "matched";
      readonly sku: string;
      readonly florist: string | null;
      readonly alts: Readonly<Partial<Record<LocaleCode, string>>>;
    }
  | { readonly kind: "unmatched" }
  | { readonly kind: "ambiguous"; readonly skus: readonly string[] };

/** The comparison key of a file name: NFC, lower case, outer spaces trimmed. */
export function photoNameKey(name: string): string {
  return name.normalize("NFC").trim().toLowerCase();
}

/** The SKU, florist and alt text a dropped file's name points at, or why none. */
export function matchImportPhoto(
  parsed: ParsedImport,
  fileName: string,
): PhotoMatch {
  const key = photoNameKey(fileName);
  const rows = parsed.rows.filter((row) => {
    const cell = row.cells["primary_photo"];
    return (
      cell !== undefined &&
      row.cells["sku"] !== undefined &&
      photoNameKey(cell) === key
    );
  });
  const skus = [...new Set(rows.map((row) => row.cells["sku"] ?? ""))].sort();
  const [sku] = skus;
  if (sku === undefined || key === "") return { kind: "unmatched" };
  if (skus.length > 1) return { kind: "ambiguous", skus };
  const own = parsed.rows.filter((row) => row.cells["sku"] === sku);
  const first = (column: string): string | undefined =>
    own.find((row) => row.cells[column] !== undefined)?.cells[column];
  const alts: Partial<Record<LocaleCode, string>> = {};
  for (const locale of launchLocales) {
    const alt = first(`primary_alt_${locale}`);
    if (alt !== undefined) alts[locale] = alt;
  }
  return { kind: "matched", sku, florist: first("florist") ?? null, alts };
}

/** Every `primary_photo` cell of the upload, with the SKUs naming it (the photo step's list). */
export function importPhotoNames(
  parsed: ParsedImport,
): { readonly name: string; readonly skus: readonly string[] }[] {
  const byKey = new Map<string, { name: string; skus: Set<string> }>();
  for (const row of parsed.rows) {
    const cell = row.cells["primary_photo"];
    const sku = row.cells["sku"];
    if (cell === undefined || sku === undefined) continue;
    const entry = byKey.get(photoNameKey(cell)) ?? {
      name: cell,
      skus: new Set<string>(),
    };
    entry.skus.add(sku);
    byKey.set(photoNameKey(cell), entry);
  }
  return [...byKey.values()].map((entry) => ({
    name: entry.name,
    skus: [...entry.skus].sort(),
  }));
}
