/**
 * @purpose The template and florist export files: header row = `IMPORT_COLUMNS`, formula-escaped cells, CSV or XLSX bytes (012b AC-40)
 * @spec 012b
 *
 * Spec 012b §14.2 (TASK-319). The header row is `IMPORT_COLUMN_IDS` in order, for both formats,
 * so it cannot drift from what the parser reads. Every exported cell whose first character is
 * `=`, `+`, `-`, `@`, a tab or a carriage return is prefixed with `'` (defence in depth: the
 * `copy.formula_lead` rule keeps such values out of the catalogue in the first place). The XLSX
 * money columns carry the text format `@`; closed columns get an in-cell list from `lists`.
 */
import { IMPORT_COLUMNS, type ImportRow } from "./columns";
import { writeCsv } from "./csv";
import { writeXlsx } from "./xlsx";

const EXPORT_LEAD = /^[=+\-@\t\r]/u;

/** A cell as exported: `'` before a leading formula character. */
export function escapeExportCell(value: string): string {
  return EXPORT_LEAD.test(value) ? `'${value}` : value;
}

export type ImportFileFormat = "csv" | "xlsx";

export interface ImportFileInput {
  readonly format: ImportFileFormat;
  /** Data rows keyed by column id (blank for a template). */
  readonly rows: readonly ImportRow[];
  /** The `instructions` sheet's lines (XLSX only), from `messages/admin/en.json`. */
  readonly instructions: readonly (readonly string[])[];
}

/** The file's bytes: CSV (UTF-8 with a BOM) or XLSX. */
export function buildImportFile(input: ImportFileInput): Uint8Array {
  const rows = input.rows.map((row) =>
    IMPORT_COLUMNS.map((column) => escapeExportCell(row[column.id] ?? "")),
  );
  if (input.format === "csv") {
    return new TextEncoder().encode(
      writeCsv([IMPORT_COLUMNS.map((column) => column.id), ...rows]),
    );
  }
  return writeXlsx({
    columns: IMPORT_COLUMNS.map((column) => ({
      id: column.id,
      text: column.kind === "money",
      ...(column.values === undefined ? {} : { values: column.values }),
    })),
    rows,
    instructions: input.instructions,
  });
}
