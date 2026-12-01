/**
 * @purpose The `.xlsx` reader (the `products` sheet only, cells typed, formulas never evaluated) and the template writer (012b AC-40, AC-41)
 * @spec 012b
 *
 * Spec 012b §14.2, §14.3 (TASK-319). Reading: the zip goes through `readZip` (inflate counted),
 * every XML part is refused on a DTD or an entity declaration, an `.xlsm` or a VBA part and an
 * `.ods` are refused, and only the sheet the workbook names `products` is read. A cell comes back
 * with its kind: text (shared or inline string), number (its raw digits, never converted), yes/no,
 * a formula (refused per row by the parser even with a cached value) or an error. External links,
 * pivot caches and every other part are counted and never opened.
 *
 * Writing: a workbook with the `products` sheet (money columns in the text format `@`, closed
 * columns with an in-cell list from the `lists` sheet), an `instructions` sheet and a `lists`
 * sheet, every cell an inline string, zipped by fflate. No formula is written anywhere.
 */
import { strToU8, zipSync } from "fflate";

import { readZip } from "./zip";
import {
  XmlRefused,
  type XmlElement,
  childrenNamed,
  escapeXml,
  firstChild,
  hasDeclaration,
  parseXml,
  textOf,
} from "./xml";

export type SheetCell =
  | { readonly kind: "text"; readonly text: string }
  | { readonly kind: "number"; readonly raw: string }
  | { readonly kind: "bool"; readonly value: boolean }
  | { readonly kind: "formula" }
  | { readonly kind: "error" };

export type SheetRefusal =
  "unsafe" | "unreadable" | "format_macro" | "format_ods" | "no_products_sheet";

export type SheetRead =
  | {
      readonly ok: true;
      /** Sheet rows by their 1-based row number, each a sparse list of cells by column index. */
      readonly rows: readonly {
        readonly line: number;
        readonly cells: readonly (SheetCell | undefined)[];
      }[];
    }
  | { readonly ok: false; readonly reason: SheetRefusal };

export const PRODUCTS_SHEET = "products";

const decoder = (): TextDecoder => new TextDecoder("utf-8", { fatal: true });

function keepPart(name: string): boolean {
  return (
    name === "mimetype" ||
    name.endsWith(".xml") ||
    name.endsWith(".rels") ||
    name.endsWith(".vml")
  );
}

/** OOXML's escape for characters XML cannot carry (`_x000D_` is a carriage return). */
function decodeOoxmlEscapes(text: string): string {
  return text.replace(/_x([0-9A-Fa-f]{4})_/gu, (_whole, hex: string) =>
    String.fromCharCode(Number.parseInt(hex, 16)),
  );
}

function columnIndex(reference: string): number | undefined {
  const letters = /^([A-Z]{1,3})\d+$/u.exec(reference)?.[1];
  if (letters === undefined) return undefined;
  let index = 0;
  for (const letter of letters)
    index = index * 26 + (letter.charCodeAt(0) - 64);
  return index - 1;
}

function sheetPath(
  workbook: XmlElement,
  rels: XmlElement | undefined,
): string | undefined {
  const sheets = firstChild(workbook, "sheets");
  if (sheets === undefined || rels === undefined) return undefined;
  const sheet = childrenNamed(sheets, "sheet").find(
    (item) =>
      (item.attrs["name"] ?? "").trim().toLowerCase() === PRODUCTS_SHEET,
  );
  const id = sheet?.attrs["r:id"];
  if (id === undefined) return undefined;
  const target = childrenNamed(rels, "Relationship").find(
    (item) => item.attrs["Id"] === id,
  )?.attrs["Target"];
  if (target === undefined) return undefined;
  return target.startsWith("/") ? target.slice(1) : `xl/${target}`;
}

function cellOf(
  element: XmlElement,
  shared: readonly string[],
): SheetCell | undefined {
  if (firstChild(element, "f") !== undefined) return { kind: "formula" };
  const type = element.attrs["t"] ?? "n";
  const value = firstChild(element, "v");
  const raw = value === undefined ? undefined : textOf(value);
  switch (type) {
    case "s": {
      if (raw === undefined || !/^\d+$/u.test(raw))
        throw new XmlRefused("unreadable");
      const text = shared[Number.parseInt(raw, 10)];
      if (text === undefined) throw new XmlRefused("unreadable");
      return { kind: "text", text };
    }
    case "inlineStr": {
      const inline = firstChild(element, "is");
      return inline === undefined
        ? undefined
        : { kind: "text", text: decodeOoxmlEscapes(textOf(inline, ["rPh"])) };
    }
    case "str":
      return raw === undefined
        ? undefined
        : { kind: "text", text: decodeOoxmlEscapes(raw) };
    case "b":
      return raw === undefined
        ? undefined
        : { kind: "bool", value: raw === "1" };
    case "e":
      return { kind: "error" };
    default:
      return raw === undefined ? undefined : { kind: "number", raw };
  }
}

function parsePart(
  parts: ReadonlyMap<string, Uint8Array>,
  name: string,
): XmlElement | undefined {
  const bytes = parts.get(name);
  return bytes === undefined ? undefined : parseXml(decoder().decode(bytes));
}

/** Reads the `products` sheet of an `.xlsx`; refuses anything unsafe or unexpected. */
export function readXlsx(bytes: Uint8Array): SheetRead {
  const zip = readZip(bytes, keepPart);
  if (!zip.ok) return zip;
  try {
    const mimetype = zip.parts.get("mimetype");
    if (
      mimetype !== undefined &&
      decoder().decode(mimetype).includes("opendocument")
    ) {
      return { ok: false, reason: "format_ods" };
    }
    if (
      zip.names.some((name) => name.toLowerCase().endsWith("vbaproject.bin"))
    ) {
      return { ok: false, reason: "format_macro" };
    }
    for (const [name, part] of zip.parts) {
      if (name === "mimetype") continue;
      if (hasDeclaration(decoder().decode(part)))
        return { ok: false, reason: "unsafe" };
    }
    const types = parsePart(zip.parts, "[Content_Types].xml");
    if (types === undefined) return { ok: false, reason: "unreadable" };
    const contentTypes = [
      ...childrenNamed(types, "Override"),
      ...childrenNamed(types, "Default"),
    ].map((item) => item.attrs["ContentType"] ?? "");
    if (contentTypes.some((type) => /macroEnabled|vbaProject/iu.test(type))) {
      return { ok: false, reason: "format_macro" };
    }
    const workbook = parsePart(zip.parts, "xl/workbook.xml");
    if (workbook === undefined) return { ok: false, reason: "unreadable" };
    const path = sheetPath(
      workbook,
      parsePart(zip.parts, "xl/_rels/workbook.xml.rels"),
    );
    const sheet = path === undefined ? undefined : parsePart(zip.parts, path);
    if (sheet === undefined) return { ok: false, reason: "no_products_sheet" };
    const sst = parsePart(zip.parts, "xl/sharedStrings.xml");
    const shared =
      sst === undefined
        ? []
        : childrenNamed(sst, "si").map((item) =>
            decodeOoxmlEscapes(textOf(item, ["rPh"])),
          );
    const data = firstChild(sheet, "sheetData");
    const rows: { line: number; cells: (SheetCell | undefined)[] }[] = [];
    let line = 0;
    for (const row of data === undefined ? [] : childrenNamed(data, "row")) {
      const declared = Number.parseInt(row.attrs["r"] ?? "", 10);
      line =
        Number.isSafeInteger(declared) && declared > line ? declared : line + 1;
      const cells: (SheetCell | undefined)[] = [];
      let next = 0;
      for (const element of childrenNamed(row, "c")) {
        const index = columnIndex(element.attrs["r"] ?? "") ?? next;
        if (index > 16_383) throw new XmlRefused("unreadable");
        cells[index] = cellOf(element, shared);
        next = index + 1;
      }
      rows.push({ line, cells });
    }
    return { ok: true, rows };
  } catch (error) {
    if (error instanceof XmlRefused) return { ok: false, reason: error.reason };
    if (error instanceof TypeError) return { ok: false, reason: "unreadable" };
    throw error;
  }
}

/* -------------------------------------------------------------------------- */
/* writing                                                                    */
/* -------------------------------------------------------------------------- */

export interface WorkbookColumn {
  readonly id: string;
  /** Money columns: the text number format `@`, so `229,00` stays as typed. */
  readonly text: boolean;
  /** Closed values: an in-cell list from the `lists` sheet. */
  readonly values?: readonly string[];
}

export interface WorkbookInput {
  readonly columns: readonly WorkbookColumn[];
  /** Data rows, cell text in column order (already formula-escaped by the caller). */
  readonly rows: readonly (readonly string[])[];
  /** The `instructions` sheet: one row per line, cells as text. */
  readonly instructions: readonly (readonly string[])[];
}

function columnLetters(index: number): string {
  let out = "";
  let rest = index + 1;
  while (rest > 0) {
    const digit = (rest - 1) % 26;
    out = String.fromCharCode(65 + digit) + out;
    rest = Math.floor((rest - 1) / 26);
  }
  return out;
}

function cellXml(ref: string, value: string, style: number): string {
  const s = style === 0 ? "" : ` s="${String(style)}"`;
  return value === ""
    ? style === 0
      ? ""
      : `<c r="${ref}"${s}/>`
    : `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`;
}

function sheetXml(
  rows: readonly (readonly string[])[],
  styles: readonly number[] = [],
  extra = "",
  cols = "",
): string {
  const body = rows
    .map((row, r) => {
      const cells = row
        .map((value, c) =>
          cellXml(`${columnLetters(c)}${String(r + 1)}`, value, styles[c] ?? 0),
        )
        .join("");
      return `<row r="${String(r + 1)}">${cells}</row>`;
    })
    .join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${cols}<sheetData>${body}</sheetData>${extra}</worksheet>`;
}

const LIST_ROWS = 1_000;
/** The A1 notation's absolute-reference mark (`lists!$A$2`), not a currency. */
const ABSOLUTE = "\u0024";

function absolute(letter: string, row: string): string {
  return `${ABSOLUTE}${letter}${ABSOLUTE}${row}`;
}
const MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const REL =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const SHEET_TYPE =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml";

/** The workbook: `products`, `instructions` and `lists`, as `.xlsx` bytes. */
export function writeXlsx(input: WorkbookInput): Uint8Array {
  const listed = input.columns.filter((item) => item.values !== undefined);
  const listRows: string[][] = [listed.map((item) => item.id)];
  const longest = Math.max(
    0,
    ...listed.map((item) => item.values?.length ?? 0),
  );
  for (let r = 0; r < longest; r += 1) {
    listRows.push(listed.map((item) => item.values?.[r] ?? ""));
  }
  const styles = input.columns.map((item) => (item.text ? 1 : 0));
  const cols = input.columns
    .map((item, c) =>
      item.text
        ? `<col min="${String(c + 1)}" max="${String(c + 1)}" width="14" style="1" customWidth="1"/>`
        : "",
    )
    .join("");
  const validations = listed
    .map((item, l) => {
      const c = input.columns.indexOf(item);
      const letter = columnLetters(c);
      const listLetter = columnLetters(l);
      const last = String((item.values?.length ?? 0) + 1);
      return `<dataValidation type="list" allowBlank="1" showErrorMessage="1" sqref="${letter}2:${letter}${String(LIST_ROWS + 1)}"><formula1>lists!${absolute(listLetter, "2")}:${absolute(listLetter, last)}</formula1></dataValidation>`;
    })
    .join("");
  const extra =
    validations === ""
      ? ""
      : `<dataValidations count="${String(listed.length)}">${validations}</dataValidations>`;
  const products = sheetXml(
    [input.columns.map((item) => item.id), ...input.rows],
    styles,
    extra,
    cols === "" ? "" : `<cols>${cols}</cols>`,
  );
  const files: Record<string, Uint8Array> = {
    "[Content_Types].xml": strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${SHEET_TYPE}"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="${SHEET_TYPE}"/><Override PartName="/xl/worksheets/sheet3.xml" ContentType="${SHEET_TYPE}"/></Types>`,
    ),
    "_rels/.rels": strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    ),
    "xl/workbook.xml": strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="${MAIN}" xmlns:r="${REL}"><sheets><sheet name="products" sheetId="1" r:id="rId1"/><sheet name="instructions" sheetId="2" r:id="rId2"/><sheet name="lists" sheetId="3" r:id="rId3"/></sheets></workbook>`,
    ),
    "xl/_rels/workbook.xml.rels": strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${REL}/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="${REL}/worksheet" Target="worksheets/sheet3.xml"/><Relationship Id="rId4" Type="${REL}/styles" Target="styles.xml"/></Relationships>`,
    ),
    "xl/styles.xml": strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<styleSheet xmlns="${MAIN}"><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs></styleSheet>`,
    ),
    "xl/worksheets/sheet1.xml": strToU8(products),
    "xl/worksheets/sheet2.xml": strToU8(sheetXml(input.instructions)),
    "xl/worksheets/sheet3.xml": strToU8(sheetXml(listRows)),
  };
  return zipSync(files, { level: 6 });
}

/** The format `@` style index money cells carry in `writeXlsx`'s `styles.xml` (numFmtId 49). */
export const TEXT_FORMAT_ID = 49;
