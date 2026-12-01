/**
 * @purpose The `.csv` reader (UTF-8 only, BOM optional, `,` or `;` from the header line, RFC 4180) and writer (012b AC-40, AC-41)
 * @spec 012b
 *
 * Spec 012b §14.3 (TASK-319). Bytes that are not valid UTF-8 are refused (a Windows-1250 export
 * from an old Excel is not guessed at); a BOM is dropped; the delimiter is whichever of `,` and
 * `;` the header line uses more often outside quotes, which covers a Polish Excel export; quoted
 * fields follow RFC 4180 (`""` is one quote, a quoted field may hold the delimiter and line
 * breaks); CRLF and LF both end a record. Every cell is text: a CSV has no number cells.
 */
export type CsvRead =
  | { readonly ok: true; readonly rows: readonly (readonly string[])[] }
  | { readonly ok: false; readonly reason: "not_utf8" | "unreadable" };

function decode(bytes: Uint8Array): string | undefined {
  try {
    // `ignoreBOM: false` (the default) drops a leading BOM.
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return undefined;
  }
}

/** The header line's delimiter: `;` when it outnumbers `,` outside quotes. */
export function headerDelimiter(text: string): "," | ";" {
  let commas = 0;
  let semicolons = 0;
  let quoted = false;
  for (const character of text) {
    if (character === '"') quoted = !quoted;
    else if (!quoted && (character === "\n" || character === "\r")) break;
    else if (!quoted && character === ",") commas += 1;
    else if (!quoted && character === ";") semicolons += 1;
  }
  return semicolons > commas ? ";" : ",";
}

/** Splits CSV text into records of fields (RFC 4180). */
export function splitCsv(
  text: string,
  delimiter: string,
): string[][] | undefined {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  let index = 0;
  while (index < text.length) {
    const character = text[index] ?? "";
    if (quoted) {
      if (character === '"') {
        if (text[index + 1] === '"') {
          field += '"';
          index += 2;
          continue;
        }
        quoted = false;
      } else {
        field += character;
      }
      index += 1;
      continue;
    }
    if (character === '"' && field === "") {
      quoted = true;
    } else if (character === delimiter) {
      row.push(field);
      field = "";
    } else if (
      character === "\n" ||
      (character === "\r" && text[index + 1] === "\n")
    ) {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
      if (character === "\r") index += 1;
    } else {
      field += character;
    }
    index += 1;
  }
  if (quoted) return undefined;
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

export function readCsv(bytes: Uint8Array): CsvRead {
  const text = decode(bytes);
  if (text === undefined) return { ok: false, reason: "not_utf8" };
  const rows = splitCsv(text, headerDelimiter(text));
  return rows === undefined
    ? { ok: false, reason: "unreadable" }
    : { ok: true, rows };
}

function quote(value: string): string {
  return /[",;\r\n]/u.test(value) ? `"${value.replace(/"/gu, '""')}"` : value;
}

/** CSV text (comma-delimited, CRLF, with a BOM so Excel opens it as UTF-8). */
export function writeCsv(rows: readonly (readonly string[])[]): string {
  return `﻿${rows.map((row) => row.map(quote).join(",")).join("\r\n")}\r\n`;
}
