/**
 * @purpose `parseImportFile(bytes, declared)`: the upload's format by signature, its limits, header and per-cell row errors (012b AC-41)
 * @spec 012b
 *
 * Spec 012b §14.3 (TASK-319). The format is read from the bytes: a zip signature is an `.xlsx`,
 * an OLE2 signature an old `.xls`, anything else a CSV; a file whose name says one and whose bytes
 * say the other is refused, as are `.xls`, `.xlsm` and `.ods` by name. Then the limits (2 MB,
 * 1,000 data rows, 200 SKUs) and the header (ids of `IMPORT_COLUMNS`, case-insensitive, any
 * order; an unknown, duplicated or missing required column refuses the file). A refused file
 * yields no row at all. Each cell is then normalised against its column: a formula cell, a number
 * cell in a money column, an error cell, a cell over 2,000 characters, text that starts like a
 * formula (`copy.formula_lead`) and text outside the column's schema are row errors naming the
 * column. No value is evaluated, nothing is fetched, nothing is logged.
 */
import { createHash } from "node:crypto";

import { z } from "zod";

import { CATALOGUE_IMPORT_LIMITS } from "@/config/catalogue-import";

import { startsWithFormulaLead } from "../validate/catalogue";

import { readCsv } from "./csv";
import {
  type ImportColumn,
  ImportRowSchema,
  importColumn,
  IMPORT_COLUMNS,
} from "./columns";
import { type SheetCell, readXlsx } from "./xlsx";

/** What the uploader's file name says it is; the bytes decide what it is. */
export type DeclaredFormat = "csv" | "xlsx" | "xls" | "xlsm" | "ods" | "other";

/** A file-level refusal: no row is read and nothing is stored. */
export type FileRefusalCode =
  | "format_xls"
  | "format_macro"
  | "format_ods"
  | "format_mismatch"
  | "format_unknown"
  | "too_large"
  | "too_many_rows"
  | "too_many_skus"
  | "unsafe"
  | "not_utf8"
  | "unreadable"
  | "no_products_sheet"
  | "empty"
  | "column_unknown"
  | "column_duplicate"
  | "column_missing";

export const FileRefusalSchema = z
  .object({
    code: z.enum([
      "format_xls",
      "format_macro",
      "format_ods",
      "format_mismatch",
      "format_unknown",
      "too_large",
      "too_many_rows",
      "too_many_skus",
      "unsafe",
      "not_utf8",
      "unreadable",
      "no_products_sheet",
      "empty",
      "column_unknown",
      "column_duplicate",
      "column_missing",
    ]),
    /** A count (rows, SKUs) or a 1-based column position: never a cell's text. */
    count: z.number().int().nonnegative().optional(),
    /** One of `IMPORT_COLUMNS`' ids: never the uploader's own header text. */
    column: z.string().optional(),
  })
  .strict();
export type FileRefusal = z.infer<typeof FileRefusalSchema>;

/** The import-only rule ids a cell can break (the shared ones come from `validate/`). */
export const CELL_RULES = [
  "import.formula_cell",
  "price.number_cell",
  "import.cell_format",
  "import.cell_too_long",
  "copy.formula_lead",
] as const;
export type CellRule = (typeof CELL_RULES)[number];

export const CellIssueSchema = z
  .object({ column: z.string(), rule: z.enum(CELL_RULES) })
  .strict();
export type CellIssue = z.infer<typeof CellIssueSchema>;

export const ParsedRowSchema = z
  .object({
    /** The spreadsheet's own row number (header = 1). */
    line: z.number().int().positive(),
    cells: ImportRowSchema,
    issues: z.array(CellIssueSchema),
  })
  .strict();
export type ParsedRow = z.infer<typeof ParsedRowSchema>;

/** What `catalogue_import.payload` holds: normalised cell text per row, never the file or its name. */
export const ParsedImportSchema = z
  .object({
    format: z.enum(["csv", "xlsx"]),
    rows: z.array(ParsedRowSchema).max(CATALOGUE_IMPORT_LIMITS.maxRows),
  })
  .strict();
export type ParsedImport = z.infer<typeof ParsedImportSchema>;

export type ParseResult =
  | {
      readonly ok: true;
      readonly parsed: ParsedImport;
      readonly fileSha256: string;
      readonly byteSize: number;
    }
  | { readonly ok: false; readonly refusal: FileRefusal };

const ZIP = [0x50, 0x4b, 0x03, 0x04] as const;
const OLE2 = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1] as const;

function startsWith(bytes: Uint8Array, signature: readonly number[]): boolean {
  return signature.every((byte, index) => bytes[index] === byte);
}

/** The declared format of a file name's extension. The name itself is never kept. */
export function declaredFormat(fileName: string): DeclaredFormat {
  const extension = /\.([a-z]{2,5})$/iu.exec(fileName)?.[1]?.toLowerCase();
  switch (extension) {
    case "csv":
    case "xlsx":
    case "xls":
    case "xlsm":
    case "ods":
      return extension;
    default:
      return "other";
  }
}

type Grid = readonly {
  readonly line: number;
  readonly cells: readonly (SheetCell | undefined)[];
}[];

function isRefusal<T>(value: T | FileRefusal): value is FileRefusal {
  return !Array.isArray(value);
}

function refused(
  code: FileRefusalCode,
  extra: Omit<FileRefusal, "code"> = {},
): ParseResult {
  return { ok: false, refusal: { code, ...extra } };
}

function trimSpaces(text: string): string {
  return text.replace(/^ +| +$/gu, "");
}

function isBlank(cell: SheetCell | undefined): boolean {
  return (
    cell === undefined || (cell.kind === "text" && trimSpaces(cell.text) === "")
  );
}

/** One cell as its column's normalised text, or the row error it is. */
export function normaliseCell(
  column: ImportColumn,
  cell: SheetCell | undefined,
  limits = CATALOGUE_IMPORT_LIMITS,
): { readonly value?: string; readonly rule?: CellRule } {
  if (cell === undefined) return {};
  switch (cell.kind) {
    case "formula":
      return { rule: "import.formula_cell" };
    case "error":
      return { rule: "import.cell_format" };
    case "bool":
      return column.kind === "yesno"
        ? { value: cell.value ? "yes" : "no" }
        : { rule: "import.cell_format" };
    case "number":
      if (column.kind === "money") return { rule: "price.number_cell" };
      if (column.kind === "integer") {
        return /^\d{1,4}$/u.test(cell.raw)
          ? { value: cell.raw }
          : { rule: "import.cell_format" };
      }
      return checkText(column, cell.raw, limits);
    case "text":
      return checkText(column, cell.text, limits);
  }
}

function checkText(
  column: ImportColumn,
  text: string,
  limits: typeof CATALOGUE_IMPORT_LIMITS,
): { readonly value?: string; readonly rule?: CellRule } {
  const trimmed = trimSpaces(text);
  if (trimmed === "") return {};
  if ([...trimmed].length > limits.maxCellChars)
    return { rule: "import.cell_too_long" };
  if (startsWithFormulaLead(trimmed)) return { rule: "copy.formula_lead" };
  const value =
    column.kind === "country" || column.kind === "currency"
      ? trimmed.toUpperCase()
      : trimmed;
  return column.schema.safeParse(value).success
    ? { value }
    : { rule: "import.cell_format" };
}

function gridOf(
  bytes: Uint8Array,
  declared: DeclaredFormat,
): Grid | FileRefusal {
  if (declared === "xls" || startsWith(bytes, OLE2))
    return { code: "format_xls" };
  if (declared === "xlsm") return { code: "format_macro" };
  if (declared === "ods") return { code: "format_ods" };
  if (declared === "other") return { code: "format_unknown" };
  if (startsWith(bytes, ZIP)) {
    if (declared !== "xlsx") return { code: "format_mismatch" };
    const sheet = readXlsx(bytes);
    return sheet.ok ? sheet.rows : { code: sheet.reason };
  }
  if (declared !== "csv") return { code: "format_mismatch" };
  const csv = readCsv(bytes);
  if (!csv.ok) return { code: csv.reason };
  return csv.rows.map((row, index) => ({
    line: index + 1,
    cells: row.map((text): SheetCell => ({ kind: "text", text })),
  }));
}

/** Header cell ids by position, or the refusal the header is. */
function headerOf(
  grid: Grid,
  headerIndex: number,
): (ImportColumn | undefined)[] | FileRefusal {
  const header = grid[headerIndex]?.cells ?? [];
  const columns: (ImportColumn | undefined)[] = [];
  const seen = new Set<string>();
  for (const [position, cell] of header.entries()) {
    if (isBlank(cell)) {
      const used = grid
        .slice(headerIndex + 1)
        .some((row) => !isBlank(row.cells[position]));
      if (used) return { code: "column_unknown", count: position + 1 };
      columns.push(undefined);
      continue;
    }
    const id = cell?.kind === "text" ? trimSpaces(cell.text).toLowerCase() : "";
    const column = importColumn(id);
    if (column === undefined)
      return { code: "column_unknown", count: position + 1 };
    if (seen.has(column.id))
      return { code: "column_duplicate", column: column.id };
    seen.add(column.id);
    columns.push(column);
  }
  const missing = IMPORT_COLUMNS.find(
    (item) => item.requiredInHeader && !seen.has(item.id),
  );
  return missing === undefined
    ? columns
    : { code: "column_missing", column: missing.id };
}

/** Reads an uploaded file into normalised rows, or refuses it whole. */
export function parseImportFile(
  bytes: Uint8Array,
  declared: DeclaredFormat,
  limits = CATALOGUE_IMPORT_LIMITS,
): ParseResult {
  if (bytes.byteLength > limits.maxBytes) return refused("too_large");
  if (bytes.byteLength === 0) return refused("empty");
  const grid = gridOf(bytes, declared);
  if (isRefusal(grid)) return { ok: false, refusal: grid };
  const headerIndex = grid.findIndex((row) =>
    row.cells.some((cell) => !isBlank(cell)),
  );
  if (headerIndex === -1) return refused("empty");
  const header = headerOf(grid, headerIndex);
  if (isRefusal(header)) return { ok: false, refusal: header };
  const data = grid
    .slice(headerIndex + 1)
    .filter((row) => row.cells.some((cell) => !isBlank(cell)));
  if (data.length === 0) return refused("empty");
  if (data.length > limits.maxRows)
    return refused("too_many_rows", { count: data.length });
  const rows: ParsedRow[] = data.map((row) => {
    const cells: Record<string, string> = {};
    const issues: CellIssue[] = [];
    header.forEach((column, position) => {
      if (column === undefined) return;
      const normal = normaliseCell(column, row.cells[position], limits);
      if (normal.rule !== undefined)
        issues.push({ column: column.id, rule: normal.rule });
      if (normal.value !== undefined) cells[column.id] = normal.value;
    });
    return { line: row.line, cells, issues };
  });
  const skus = new Set(
    rows.flatMap((row) =>
      row.cells["sku"] === undefined ? [] : [row.cells["sku"]],
    ),
  );
  if (skus.size > limits.maxSkus)
    return refused("too_many_skus", { count: skus.size });
  const format = startsWith(bytes, ZIP) ? "xlsx" : "csv";
  return {
    ok: true,
    parsed: { format, rows },
    fileSha256: createHash("sha256").update(bytes).digest("hex"),
    byteSize: bytes.byteLength,
  };
}
