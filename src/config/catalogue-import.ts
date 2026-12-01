/**
 * @purpose The bulk upload's file limits: bytes, rows, SKUs, cell length, zip inflate and entries (012b AC-41)
 * @spec 012b
 *
 * Spec 012b §14.3 (TASK-319). The upload route refuses a body over `maxBytes` before it is read
 * to the end; the parser refuses more than `maxRows` data rows or `maxSkus` distinct SKUs; an
 * `.xlsx` is refused once `maxInflatedBytes` have actually been inflated (the sizes its zip
 * headers declare are never read) or once it shows more than `maxZipEntries` entries. A cell
 * longer than `maxCellChars` is a row error. `payloadHours` is how long the cell text is kept.
 */
export interface CatalogueImportLimits {
  readonly maxBytes: number;
  readonly maxRows: number;
  readonly maxSkus: number;
  readonly maxCellChars: number;
  readonly maxInflatedBytes: number;
  readonly maxZipEntries: number;
  readonly payloadHours: number;
  readonly previewPageSize: number;
}

export const CATALOGUE_IMPORT_LIMITS: CatalogueImportLimits = Object.freeze({
  maxBytes: 2 * 1024 * 1024,
  maxRows: 1_000,
  maxSkus: 200,
  maxCellChars: 2_000,
  maxInflatedBytes: 20 * 1024 * 1024,
  maxZipEntries: 100,
  payloadHours: 24,
  previewPageSize: 100,
});
